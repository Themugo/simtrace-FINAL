/** Counts database aggregate rows for one currency without relying on an implicit/global row variable. */
export function countFinanceRows(
  rows: Array<Record<string, unknown>>,
  currency: string,
  field: string,
): number {
  return rows
    .filter((row) => String(row.currency || "").toUpperCase() === currency.toUpperCase())
    .reduce((total, row) => {
      const value = Number(row[field] ?? 0);
      if (!Number.isFinite(value) || value < 0) {
        throw new Error(`INVALID_FINANCE_COUNT:${field}`);
      }
      return total + value;
    }, 0);
}
