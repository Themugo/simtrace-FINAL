import { Types } from "mongoose";
import { InstitutionalMember, InstitutionalPartner } from "../../models/institutional.model.js";
import { effectiveInstitutionalPermissions } from "./institutional-role-policy.js";

export type InstitutionalPermission = string;
export interface InstitutionalTenantContext { partnerId: string; userId: string; role: string; permissions: string[]; category: string; }

/** Resolves tenant scope from persisted membership; never trusts a client-supplied organization ID alone. */
export async function resolveInstitutionalTenant(input: { userId: string; partnerId: string; permission?: InstitutionalPermission }): Promise<InstitutionalTenantContext | null> {
  if (!Types.ObjectId.isValid(input.partnerId) || !input.userId) return null;
  const [partner, member] = await Promise.all([
    InstitutionalPartner.findOne({ _id: input.partnerId, status: "active", verificationStatus: "verified" }).select("category country jurisdiction verificationExpiresAt").lean(),
    InstitutionalMember.findOne({ partnerId: input.partnerId, userId: input.userId, status: "active" }).select("role permissions").lean(),
  ]);
  if (!partner || !member || !partner.verificationExpiresAt || new Date(partner.verificationExpiresAt) <= new Date()) return null;
  const role = String(member.role);
  const permissions = effectiveInstitutionalPermissions(role, Array.isArray(member.permissions) ? member.permissions.map(String) : []);
  const roleCanManage = ["owner", "institution_admin"].includes(role);
  if (input.permission && !permissions.includes(input.permission) && !(roleCanManage && ["institution.manage", "staff.manage", "integration.manage"].includes(input.permission))) return null;
  return { partnerId: String(input.partnerId), userId: input.userId, role, permissions, category: String(partner.category) };
}

export function assertTenantOwnsRecord(context: InstitutionalTenantContext, recordPartnerId: unknown): boolean {
  return String(recordPartnerId) === context.partnerId;
}
