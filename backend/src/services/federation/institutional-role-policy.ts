/** Organization-scoped role policy. Platform roles are deliberately not represented here. */
export const INSTITUTIONAL_ROLE_PERMISSIONS = {
  owner: ["institution.read", "institution.manage", "agreement.read", "agreement.manage", "request.submit", "request.read", "staff.manage", "integration.read", "integration.manage", "legal_authority.submit", "evidence.manage", "audit.read"],
  institution_admin: ["institution.read", "institution.manage", "agreement.read", "agreement.manage", "request.submit", "request.read", "staff.manage", "integration.read", "integration.manage", "legal_authority.submit", "evidence.manage", "audit.read"],
  security_admin: ["institution.read", "staff.manage", "integration.read", "integration.manage", "evidence.manage", "audit.read", "security.manage"],
  operations_manager: ["institution.read", "agreement.read", "request.submit", "request.read", "integration.read", "audit.read"],
  request_officer: ["institution.read", "agreement.read", "request.submit", "request.read"],
  compliance_officer: ["institution.read", "agreement.read", "request.read", "legal_authority.submit", "evidence.manage", "audit.read"],
  technical_integration_admin: ["institution.read", "integration.read", "integration.manage", "audit.read"],
  investigator: ["institution.read", "request.submit", "request.read", "case.read"],
  claims_officer: ["institution.read", "request.read", "claims.read", "claims.update"],
  auditor: ["institution.read", "agreement.read", "request.read", "audit.read"],
  viewer: ["institution.read", "agreement.read"],
} as const;

export type InstitutionalRole = keyof typeof INSTITUTIONAL_ROLE_PERMISSIONS;
export type InstitutionalPermission = string;
const elevatedRoles = new Set<InstitutionalRole>(["owner", "institution_admin"]);

export function isInstitutionalRole(value: string): value is InstitutionalRole {
  return Object.prototype.hasOwnProperty.call(INSTITUTIONAL_ROLE_PERMISSIONS, value);
}

export function canAssignInstitutionalRole(actorRole: string, targetRole: string): boolean {
  if (!isInstitutionalRole(actorRole) || !isInstitutionalRole(targetRole)) return false;
  if (targetRole === "owner") return false; // ownership transfer is a separate governed operation
  if (targetRole === "institution_admin") return actorRole === "owner";
  return elevatedRoles.has(actorRole);
}

function permissionAllowed(role: InstitutionalRole, permission: string): boolean {
  if ((role === "owner" || role === "institution_admin") && (permission.startsWith("business.") || permission.startsWith("repair."))) return true;
  if (role === "operations_manager" && (permission.startsWith("business.") || permission.startsWith("repair."))) return !permission.endsWith(".approve") && !permission.endsWith(".manage");
  if (role === "auditor" && ["business.audit.read", "business.report.read", "business.case.read", "repair.jobs.read"].includes(permission)) return true;
  return (INSTITUTIONAL_ROLE_PERMISSIONS[role] as readonly string[]).includes(permission);
}

export function validateInstitutionalRolePermissions(role: string, requested: string[]): { valid: boolean; rejected: string[] } {
  if (!isInstitutionalRole(role)) return { valid: false, rejected: requested };
  const rejected = [...new Set(requested)].filter(permission => !permissionAllowed(role, permission));
  return { valid: rejected.length === 0, rejected };
}

export function effectiveInstitutionalPermissions(role: string, assigned: string[]): string[] {
  if (!isInstitutionalRole(role)) return [];
  return [...new Set(assigned)].filter(permission => permissionAllowed(role, permission));
}
