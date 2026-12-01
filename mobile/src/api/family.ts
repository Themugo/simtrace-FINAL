import apiClient from "./client";
export const familyApi={
  async getFamilies(){const r=await apiClient.get("/family-safety/families");return r.data?.families||[];},
  async createFamily(name:string){const r=await apiClient.post("/family-safety/families",{name});return r.data?.family;},
  async getMembers(familyId:string){const r=await apiClient.get(`/family-safety/families/${familyId}/members`);return r.data?.members||[];},
  async getInvitations(familyId:string){const r=await apiClient.get(`/family-safety/families/${familyId}/invitations`);return r.data?.invitations||[];},
  async invite(familyId:string,input:{inviteeEmail?:string;inviteeUserId?:string;role:"guardian"|"dependent"|"adult_member"|"trusted_contact";relationship?:string;purpose:string;permissions:string[]}){const r=await apiClient.post(`/family-safety/families/${familyId}/invitations`,input);return r.data?.invitation;},
  async getPendingInvitations(){const r=await apiClient.get("/family-safety/invitations/pending");return r.data?.invitations||[];},
  async getRelationshipCapacity(){const r=await apiClient.get("/family-safety/relationships/capacity");return r.data;},
  async respond(invitationId:string,decision:"accept"|"reject"){const r=await apiClient.post(`/family-safety/invitations/${invitationId}/respond`,{decision,consentVersion:"1.0"});return r.data;},
  async getCheckIns(familyId:string){const r=await apiClient.get(`/family-safety/families/${familyId}/check-ins`);return r.data?.checkIns||[];},
  async createCheckIn(familyId:string,input:{subjectUserId:string;title:string;expectedAt:string;gracePeriodMinutes?:number;escalationAfterMinutes?:number}){const r=await apiClient.post(`/family-safety/families/${familyId}/check-ins`,input);return r.data?.checkIn;},
  async confirmCheckIn(checkInId:string){const r=await apiClient.post(`/family-safety/check-ins/${checkInId}/confirm`);return r.data;},
  async acknowledgeCheckIn(checkInId:string){const r=await apiClient.post(`/family-safety/check-ins/${checkInId}/acknowledge`);return r.data;},
  async reportSafeguarding(input:{familyId?:string;subjectUserId?:string;category:"unauthorized_access"|"coercive_monitoring"|"fraudulent_guardian"|"relationship_dispute"|"other";description:string}){const r=await apiClient.post("/family-safety/safeguarding-reports",input);return r.data;},
};
