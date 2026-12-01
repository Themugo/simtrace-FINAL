/**
 * Narrow persistence port for the device-enrollment domain.
 *
 * Services depend on `DocCollection<T>` rather than on Mongoose directly so the full
 * enrollment/security logic can be exercised in environments without a MongoDB server
 * (the in-memory collection enforces the same unique indexes and atomic conditional
 * updates, and validates every write against the production Mongoose schema).
 *
 * Supported filter operators (deliberately small): equality (dotted paths), `null`
 * (missing-or-null), $in, $nin, $ne, $gt, $gte, $lt, $lte, $exists, $or.
 * Supported update operators: $set, $unset, $push, $inc.
 */
import type mongoose from "mongoose";

export type Filter = Record<string, unknown>;
export interface Update {
  $set?: Record<string, unknown>;
  $unset?: Record<string, true | 1 | "">;
  $push?: Record<string, unknown>;
  $inc?: Record<string, number>;
}
/** `select` opts into fields hidden by the schema (e.g. "+wrappedSecret"); the in-memory store returns every field. */
export interface FindOptions { sort?: Record<string, 1 | -1>; limit?: number; select?: string }

export class DuplicateKeyError extends Error {
  readonly code = 11000;
  constructor(readonly collection: string, readonly index: string) {
    super(`Duplicate key on ${collection}.${index}`);
  }
}

export interface DocCollection<T extends { _id: any }> {
  readonly name: string;
  insertOne(doc: T): Promise<T>;
  findOne(filter: Filter, options?: FindOptions): Promise<T | null>;
  find(filter: Filter, options?: FindOptions): Promise<T[]>;
  /** Atomic conditional update. Returns the updated document, or null when no document matched. */
  findOneAndUpdate(filter: Filter, update: Update): Promise<T | null>;
  updateMany(filter: Filter, update: Update): Promise<number>;
  countDocuments(filter: Filter): Promise<number>;
  /** Deletes every matching document. Returns the number deleted. Used only by explicit retention jobs. */
  deleteMany(filter: Filter): Promise<number>;
}

// ── Matching ────────────────────────────────────────────────────────────────

function getPath(doc: unknown, path: string): unknown {
  let current: any = doc;
  for (const key of path.split(".")) {
    if (current == null) return undefined;
    if (Array.isArray(current)) {
      // Array traversal: collect values (Mongo semantics: match if any element matches;
      // a path that resolves to no element values does not exist).
      const values = current.map((item) => (item == null ? undefined : item[key])).filter((value) => value !== undefined);
      return values.length ? values : undefined;
    }
    current = current[key];
  }
  return current;
}

function comparable(value: unknown): unknown {
  return value instanceof Date ? value.getTime() : value;
}

function equals(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) return comparable(a) === comparable(b);
  if (a && typeof a === "object" && typeof (a as any).toHexString === "function") return String(a) === String(b);
  return a === b;
}

function matchesValue(actual: unknown, condition: unknown): boolean {
  const candidates = Array.isArray(actual) ? [actual, ...actual] : [actual];
  if (condition && typeof condition === "object" && !(condition instanceof Date) && !Array.isArray(condition)) {
    const ops = condition as Record<string, unknown>;
    const opKeys = Object.keys(ops);
    if (opKeys.length > 0 && opKeys.every((key) => key.startsWith("$"))) {
      return opKeys.every((op) => {
        const operand = ops[op];
        switch (op) {
          case "$exists": return (actual !== undefined) === Boolean(operand);
          case "$ne": return !candidates.some((candidate) => equals(candidate ?? null, operand ?? null));
          case "$in": return (operand as unknown[]).some((value) => candidates.some((candidate) => equals(candidate ?? null, value ?? null)));
          case "$nin": return !(operand as unknown[]).some((value) => candidates.some((candidate) => equals(candidate ?? null, value ?? null)));
          case "$gt": return candidates.some((candidate) => candidate != null && (comparable(candidate) as any) > (comparable(operand) as any));
          case "$gte": return candidates.some((candidate) => candidate != null && (comparable(candidate) as any) >= (comparable(operand) as any));
          case "$lt": return candidates.some((candidate) => candidate != null && (comparable(candidate) as any) < (comparable(operand) as any));
          case "$lte": return candidates.some((candidate) => candidate != null && (comparable(candidate) as any) <= (comparable(operand) as any));
          default: throw new Error(`Unsupported filter operator ${op}`);
        }
      });
    }
  }
  if (condition === null) return candidates.some((candidate) => candidate === null || candidate === undefined);
  return candidates.some((candidate) => equals(candidate, condition));
}

export function matches(doc: unknown, filter: Filter): boolean {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === "$or") return (condition as Filter[]).some((sub) => matches(doc, sub));
    return matchesValue(getPath(doc, key), condition);
  });
}

function setPath(doc: any, path: string, value: unknown): void {
  const keys = path.split(".");
  let current = doc;
  for (const key of keys.slice(0, -1)) {
    if (current[key] == null || typeof current[key] !== "object") current[key] = {};
    current = current[key];
  }
  current[keys[keys.length - 1]] = value;
}

function unsetPath(doc: any, path: string): void {
  const keys = path.split(".");
  let current = doc;
  for (const key of keys.slice(0, -1)) {
    if (current[key] == null) return;
    current = current[key];
  }
  delete current[keys[keys.length - 1]];
}

export function applyUpdate<T>(doc: T, update: Update): T {
  const next: any = structuredClone(doc);
  for (const [path, value] of Object.entries(update.$set ?? {})) setPath(next, path, structuredClone(value));
  for (const path of Object.keys(update.$unset ?? {})) unsetPath(next, path);
  for (const [path, amount] of Object.entries(update.$inc ?? {})) setPath(next, path, Number(getPath(next, path) ?? 0) + amount);
  for (const [path, value] of Object.entries(update.$push ?? {})) {
    const existing = getPath(next, path);
    const list = Array.isArray(existing) ? existing : [];
    setPath(next, path, [...list, structuredClone(value)]);
  }
  return next;
}

function sortDocs<T>(docs: T[], sort?: Record<string, 1 | -1>): T[] {
  if (!sort) return docs;
  const entries = Object.entries(sort);
  return [...docs].sort((a, b) => {
    for (const [path, direction] of entries) {
      const av = comparable(getPath(a, path)) as any;
      const bv = comparable(getPath(b, path)) as any;
      if (av === bv) continue;
      if (av === undefined || av === null) return -direction;
      if (bv === undefined || bv === null) return direction;
      return av < bv ? -direction : direction;
    }
    return 0;
  });
}

// ── In-memory implementation (tests, local tooling) ─────────────────────────

export interface UniqueIndex { name: string; fields: string[]; partialFilter?: Filter }

export class MemoryCollection<T extends { _id: any }> implements DocCollection<T> {
  private readonly docs = new Map<string, T>();
  private key(doc: { _id: unknown }): string { return String(doc._id); }
  constructor(
    readonly name: string,
    private readonly uniqueIndexes: UniqueIndex[] = [],
    private readonly schemaModel?: mongoose.Model<any>,
  ) {}

  private validate(doc: T): void {
    if (!this.schemaModel) return;
    const error = new this.schemaModel(doc).validateSync();
    if (error) throw new Error(`Schema validation failed for ${this.name}: ${error.message}`);
  }

  /** Index keys for a document. Array values expand to one key per element (multikey semantics). */
  private indexKeys(doc: T, index: UniqueIndex): string[] {
    const parts = index.fields.map((field) => {
      const value = getPath(doc, field);
      const values = Array.isArray(value) ? value : [value];
      return values.map((item) => JSON.stringify(comparable(item) ?? null));
    });
    return parts.reduce<string[]>((acc, values) => acc.flatMap((prefix) => values.map((value) => `${prefix}|${value}`)), [""]);
  }

  private assertUnique(candidate: T): void {
    for (const index of this.uniqueIndexes) {
      if (index.partialFilter && !matches(candidate, index.partialFilter)) continue;
      const keys = new Set(this.indexKeys(candidate, index));
      for (const existing of this.docs.values()) {
        if (this.key(existing) === this.key(candidate)) continue;
        if (index.partialFilter && !matches(existing, index.partialFilter)) continue;
        if (this.indexKeys(existing, index).some((key) => keys.has(key))) throw new DuplicateKeyError(this.name, index.name);
      }
    }
  }

  async insertOne(doc: T): Promise<T> {
    if (this.docs.has(this.key(doc))) throw new DuplicateKeyError(this.name, "_id_");
    const copy = structuredClone(doc);
    this.validate(copy);
    this.assertUnique(copy);
    this.docs.set(this.key(copy), copy);
    return structuredClone(copy);
  }

  async findOne(filter: Filter, options?: FindOptions): Promise<T | null> {
    const [first] = await this.find(filter, { ...options, limit: 1 });
    return first ?? null;
  }

  async find(filter: Filter, options: FindOptions = {}): Promise<T[]> {
    const found = sortDocs([...this.docs.values()].filter((doc) => matches(doc, filter)), options.sort);
    return (options.limit ? found.slice(0, options.limit) : found).map((doc) => structuredClone(doc));
  }

  async findOneAndUpdate(filter: Filter, update: Update): Promise<T | null> {
    // JS is single-threaded: find + replace with no await in between is atomic here.
    for (const doc of this.docs.values()) {
      if (!matches(doc, filter)) continue;
      const next = applyUpdate(doc, update);
      this.validate(next);
      this.assertUnique(next);
      this.docs.set(this.key(next), next);
      return structuredClone(next);
    }
    return null;
  }

  async updateMany(filter: Filter, update: Update): Promise<number> {
    let count = 0;
    for (const doc of [...this.docs.values()]) {
      if (!matches(doc, filter)) continue;
      const next = applyUpdate(doc, update);
      this.validate(next);
      this.assertUnique(next);
      this.docs.set(this.key(next), next);
      count += 1;
    }
    return count;
  }

  async countDocuments(filter: Filter): Promise<number> {
    return (await this.find(filter)).length;
  }

  async deleteMany(filter: Filter): Promise<number> {
    let count = 0;
    for (const doc of [...this.docs.values()]) {
      if (!matches(doc, filter)) continue;
      this.docs.delete(this.key(doc));
      count += 1;
    }
    return count;
  }

  /** Test helper: raw access for tamper simulations. */
  unsafeReplace(doc: T): void { this.docs.set(this.key(doc), structuredClone(doc)); }
}

// ── Mongoose implementation (production) ────────────────────────────────────

export class MongooseCollection<T extends { _id: any }> implements DocCollection<T> {
  constructor(private readonly model: mongoose.Model<any>) {}
  get name(): string { return this.model.collection.collectionName; }

  async insertOne(doc: T): Promise<T> {
    try {
      const created = await this.model.create(doc);
      return created.toObject({ depopulate: true }) as T;
    } catch (error: any) {
      if (error?.code === 11000) throw new DuplicateKeyError(this.name, Object.keys(error.keyPattern ?? {}).join("_") || "unknown");
      throw error;
    }
  }

  async findOne(filter: Filter, options: FindOptions = {}): Promise<T | null> {
    const query = this.model.findOne(filter as any);
    if (options.sort) query.sort(options.sort);
    if (options.select) query.select(options.select);
    return (await query.lean()) as T | null;
  }

  async find(filter: Filter, options: FindOptions = {}): Promise<T[]> {
    const query = this.model.find(filter as any);
    if (options.sort) query.sort(options.sort);
    if (options.select) query.select(options.select);
    if (options.limit) query.limit(options.limit);
    return (await query.lean()) as unknown as T[];
  }

  async findOneAndUpdate(filter: Filter, update: Update): Promise<T | null> {
    try {
      return (await this.model.findOneAndUpdate(filter as any, update as any, { new: true, runValidators: true }).lean()) as T | null;
    } catch (error: any) {
      if (error?.code === 11000) throw new DuplicateKeyError(this.name, Object.keys(error.keyPattern ?? {}).join("_") || "unknown");
      throw error;
    }
  }

  async updateMany(filter: Filter, update: Update): Promise<number> {
    const result = await this.model.updateMany(filter as any, update as any, { runValidators: true });
    return result.modifiedCount;
  }

  async countDocuments(filter: Filter): Promise<number> {
    return this.model.countDocuments(filter as any);
  }

  async deleteMany(filter: Filter): Promise<number> {
    const result = await this.model.deleteMany(filter as any);
    return result.deletedCount ?? 0;
  }
}
