import apiClient from "./client";

export type DeviceStatus = "pending_verification"|"active"|"lost"|"recovered"|"suspended"|"removed"|"revoked"|"ownership_transfer_pending";
export interface Device {
  id:string; _id?:string; imei?:string; imeiMasked?:string; serialNumber?:string;
  make?:string; model?:string; deviceName:string; deviceType:string; category?:string;
  nickname?:string; status:DeviceStatus; ownershipVerificationStatus:string;
  ownershipVerificationMethod?:string; ownershipVerifiedAt?:string;
  verificationRequests?:Array<{id:string;method:string;status:string;submittedAt?:string;reviewedAt?:string;rejectionReason?:string}>;
  securityHold?:boolean; isOwner?:boolean; lastSeen?:string; lastLocation?:DeviceLocation|null;
  createdAt?:string; updatedAt?:string; pendingTransfer?:any;
}
export interface DeviceLocation {
  latitude:number;longitude:number;accuracyM:number;capturedAt:string;receivedAt?:string;
  source:string;quality:string;integrityStatus:string;
}
export interface AddDeviceRequest {
  imei:string;serialNumber?:string;make?:string;model?:string;
  category?:"phone"|"tablet"|"laptop"|"wearable"|"other";
  deviceName?:string;deviceType?:string;nickname?:string;
}
export interface EvidenceRecord {
  id:string; evidenceType:string; originalName:string; mimeType:string; sizeBytes:number;
  status:string; malwareScanStatus:string; receivedAt?:string; sha256?:string;
}

export const deviceService={
  async getDevices():Promise<Device[]> {
    const response=await apiClient.get("/devices");
    return Array.isArray(response.data)?response.data:[];
  },
  async getDevice(deviceId:string):Promise<Device> {
    const response=await apiClient.get(`/devices/${deviceId}`);
    return response.data;
  },
  async addDevice(data:AddDeviceRequest):Promise<Device> {
    const response=await apiClient.post("/devices",data);
    return response.data;
  },
  async updateDevice(deviceId:string,data:Partial<AddDeviceRequest>):Promise<Device> {
    const response=await apiClient.patch(`/devices/${deviceId}`,data);
    return response.data;
  },
  async deleteDevice(deviceId:string):Promise<void> {
    await apiClient.delete(`/devices/${deviceId}`);
  },
  async getDeviceLocation(deviceId:string):Promise<{location:DeviceLocation|null;state:string;ageMs?:number}> {
    const response=await apiClient.get(`/location/devices/${deviceId}/current`);
    return response.data;
  },
  async getLastKnownLocation(deviceId:string):Promise<{location:DeviceLocation|null;state:string;ageMs?:number}> {
    const response=await apiClient.get(`/location/devices/${deviceId}/last-known`);
    return response.data;
  },
  async getEvidence(deviceId:string):Promise<EvidenceRecord[]> {
    const response=await apiClient.get(`/devices/${deviceId}/evidence`);
    return Array.isArray(response.data)?response.data:response.data?.evidence||[];
  },
  async createEvidenceUploadIntent(deviceId:string,input:{
    evidenceType:"purchase_receipt"|"manufacturer"|"carrier"|"organization_assignment"|"identity_document"|"other";
    originalName:string;mimeType:"application/pdf"|"image/jpeg"|"image/png"|"image/webp";
    sizeBytes:number;sha256:string;sourceMethod?:"mobile_upload"|"device_capture";
  },idempotencyKey:string):Promise<any> {
    const response=await apiClient.post(`/devices/${deviceId}/evidence/upload-intent`,input,{
      headers:{"Idempotency-Key":idempotencyKey},
    });
    return response.data;
  },
  async completeEvidenceUpload(deviceId:string,evidenceId:string):Promise<any> {
    const response=await apiClient.post(`/devices/${deviceId}/evidence/${evidenceId}/complete`);
    return response.data;
  },
  async reportLostDevice(input:{
    deviceId:string;classification:"lost"|"suspected_theft"|"confirmed_theft"|"missing"|"compromised";
    description:string;lastKnownAt?:string;lastKnownLocation?:{label?:string};
    contactPreference?:"in_app"|"email"|"phone";evidenceIds?:string[];
  }):Promise<any> {
    const response=await apiClient.post("/recovery/reports",{...input,ownerConfirmation:true});
    return response.data;
  },
  async getLostReports():Promise<any[]> {
    const response=await apiClient.get("/recovery/reports/mine");
    return Array.isArray(response.data)?response.data:[];
  },
};
export default deviceService;
