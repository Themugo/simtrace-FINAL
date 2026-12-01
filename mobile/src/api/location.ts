import apiClient from "./client";
export const locationApi={
  async getConsents(){const r=await apiClient.get("/location/consents");return r.data?.consents||[];},
  async createConsent(input:{deviceId:string;recipientId:string;purpose:"personal_safety"|"family_safety"|"lost_device_recovery"|"other";purposeDescription?:string;scopes:string[];expiresAt:string}){
    const r=await apiClient.post("/location/consents",input);return r.data?.consent;
  },
  async revokeConsent(id:string){const r=await apiClient.post(`/location/consents/${id}/revoke`);return r.data;},
  async startSession(input:{deviceId:string;consentId:string;expiresAt:string},idempotencyKey:string){
    const r=await apiClient.post("/location/sessions",input,{headers:{"Idempotency-Key":idempotencyKey}});return r.data?.session;
  },
  async getSession(id:string){const r=await apiClient.get(`/location/sessions/${id}`);return r.data?.session;},
  async stopSession(id:string){const r=await apiClient.post(`/location/sessions/${id}/stop`);return r.data;},
  async submitLocation(input:{sessionId:string;latitude:number;longitude:number;accuracyM:number;capturedAt:string;source:"os_location"|"unknown";collectionMethod:"foreground";idempotencyKey:string}){
    const r=await apiClient.post("/location/locations",input);return r.data;
  },
  async getCurrent(deviceId:string){const r=await apiClient.get(`/location/devices/${deviceId}/current`);return r.data;},
  async getLastKnown(deviceId:string){const r=await apiClient.get(`/location/devices/${deviceId}/last-known`);return r.data;},
};
