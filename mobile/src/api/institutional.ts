import apiClient from "./client";
export const institutionalApi={
  async getDashboard(){const r=await apiClient.get("/institutional/dashboard");return r.data;},
  async getPartners(){const r=await apiClient.get("/institutional/partners");return r.data?.partners||[];},
  async getAuthorizations(){const r=await apiClient.get("/institutional/authorizations/mine");return r.data?.authorizations||[];},
  async getDisclosures(){const r=await apiClient.get("/institutional/disclosures/mine");return r.data?.disclosures||[];},
  async getRequests(){const r=await apiClient.get("/institutional/requests");return r.data?.requests||[];},
  async getPrivacyRequests(){const r=await apiClient.get("/institutional/privacy/requests/mine");return r.data?.cases||[];},
  async getMyStaffInvitations(){const r=await apiClient.get("/institutional/staff/invitations/mine");return r.data?.invitations||[];},
  async acceptStaffInvitation(memberId:string){const r=await apiClient.post(`/institutional/staff/${memberId}/accept`);return r.data;},
};
