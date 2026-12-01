export type SecurityPermission =
  | "VIEW_DEVICES"
  | "REGISTER_DEVICE"
  | "REPORT_STOLEN"
  | "LOCK_REMOTE"
  | "VIEW_POLICE_REPORTS"
  | "UPDATE_BLACKLIST"
  | "MANAGE_TELECOM"
  | "ADMIN_ACCESS"
  | "VIEW_INTELLIGENCE"
  | "MANAGE_INTELLIGENCE";

const ROLE_PERMISSIONS: Record<string, ReadonlySet<SecurityPermission>> = {
  CITIZEN: new Set(["VIEW_DEVICES", "REGISTER_DEVICE", "REPORT_STOLEN", "LOCK_REMOTE"]),
  POLICE: new Set(["VIEW_DEVICES", "VIEW_INTELLIGENCE", "REPORT_STOLEN", "LOCK_REMOTE", "VIEW_POLICE_REPORTS", "UPDATE_BLACKLIST"]),
  TELECOM: new Set(["VIEW_DEVICES", "VIEW_INTELLIGENCE", "LOCK_REMOTE", "UPDATE_BLACKLIST", "MANAGE_TELECOM"]),
  INSURANCE: new Set(["VIEW_DEVICES", "VIEW_INTELLIGENCE", "VIEW_POLICE_REPORTS"]),
  ADMIN: new Set(["VIEW_DEVICES", "VIEW_INTELLIGENCE", "MANAGE_INTELLIGENCE", "REGISTER_DEVICE", "REPORT_STOLEN", "LOCK_REMOTE", "VIEW_POLICE_REPORTS", "UPDATE_BLACKLIST", "MANAGE_TELECOM", "ADMIN_ACCESS"]),
  RESELLER: new Set(["VIEW_DEVICES", "REGISTER_DEVICE"]),
  INSTITUTION_ADMIN: new Set(["VIEW_INTELLIGENCE", "MANAGE_INTELLIGENCE"]),
  COMPLIANCE_OFFICER: new Set(["VIEW_INTELLIGENCE", "MANAGE_INTELLIGENCE"]),
  REQUEST_OFFICER: new Set(["VIEW_INTELLIGENCE"]),
  VIEWER: new Set(["VIEW_INTELLIGENCE"]),
};

const ROLE_ALIASES: Record<string, string> = {
  SUPER_ADMIN: "ADMIN",
  ADMINISTRATOR: "ADMIN",
  INVESTIGATOR: "POLICE",
  LAW_ENFORCEMENT: "POLICE",
  USER: "CITIZEN",
  PERSONAL: "CITIZEN",
};
export function normalizeRole(role?: string): string {
  const normalized = (role ?? "").trim().toUpperCase().replace(/[ -]/g, "_");
  return ROLE_ALIASES[normalized] ?? normalized;
}
export function hasSecurityPermission(role: string | undefined, permission: SecurityPermission): boolean {
  return ROLE_PERMISSIONS[normalizeRole(role)]?.has(permission) ?? false;
}
export function isPrivilegedRole(role?: string): boolean {
  return ["ADMIN", "POLICE", "TELECOM"].includes(normalizeRole(role));
}
