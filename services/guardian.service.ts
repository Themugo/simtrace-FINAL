/**
 * @deprecated Legacy demonstration adapter.
 * Production family, guardian, consent, location and check-in operations must
 * use the authenticated backend API under /api/family-safety and /api/location.
 * This module intentionally contains no in-memory users, IMEIs, coordinates,
 * panic events or synthetic device records.
 */
export interface SystemUser { systemUserId: string; fullName: string; email: string; phone: string; role: "CITIZEN_USER" | "LAW_ENFORCEMENT" | "REGULATOR"; isVerified: boolean; }
export interface Guardian { id: string; ownerId: string; systemUserId: string; guardianName: string; guardianEmail: string; guardianPhone: string; relationship: "PARENT" | "SPOUSE" | "TRUSTED_RELATIVE" | "LEGAL_GUARDIAN"; status: "ACTIVE" | "PENDING"; createdAt: string; }
export interface PanicAlert { id: string; ownerId: string; ownerName: string; deviceImei: string; timestamp: string; location: { lat: number; lng: number; address: string }; status: "TRIGGERED" | "ACKNOWLEDGED" | "DISPATCHED" | "RESOLVED"; message: string; }
export interface DeviceIncidentReport { id: string; guardianId: string; guardianName: string; targetDeviceImei: string; targetOwnerName: string; reportType: "DEVICE_LOST" | "OWNER_IN_DANGER"; details: string; timestamp: string; status: "OPEN" | "INVESTIGATING" | "RESOLVED"; dispatchRef?: string; }
export interface MinorDeviceRegistration { id: string; guardianId: string; guardianName: string; minorName: string; minorAge: number; deviceImei: string; deviceModel: string; carrier: string; registeredAt: string; status: "ACTIVE" | "REMOTE_LOCKED" | "TRACKING_ONLY"; autonomyLevel: "FULL_AUTONOMY"; }

const retired = (): never => { throw new Error("This legacy demonstration service is disabled. Use the authenticated SIMTRACE family-safety API."); };
export class GuardianService {
  static getSystemUsers(): SystemUser[] { return []; }
  static searchSystemUsers(_query: string): SystemUser[] { return []; }
  static getGuardiansForOwner(_ownerId: string): Guardian[] { return []; }
  static getPanicAlerts(): PanicAlert[] { return []; }
  static getDeviceIncidentReports(): DeviceIncidentReport[] { return []; }
  static getMinorDevices(): MinorDeviceRegistration[] { return []; }
  static addGuardianFromSystemUser(..._args: [string, string, Guardian["relationship"]]): never { return retired(); }
  static addGuardian(..._args: unknown[]): never { return retired(); }
  static removeGuardian(..._args: [string, string]): never { return retired(); }
  static triggerPanicButton(..._args: unknown[]): never { return retired(); }
  static updatePanicAlertStatus(..._args: unknown[]): never { return retired(); }
  static reportDeviceIncident(..._args: unknown[]): never { return retired(); }
  static registerMinorDevice(..._args: unknown[]): never { return retired(); }
  static updateMinorDeviceStatus(..._args: unknown[]): never { return retired(); }
}
