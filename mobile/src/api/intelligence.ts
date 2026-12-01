import apiClient from "./client";
export const intelligenceApi={
  async getCapabilities(){const r=await apiClient.get("/ai-intelligence/capabilities");return r.data?.data?.capabilities||[];},
  async getGovernance(){const r=await apiClient.get("/ai-intelligence/governance");return r.data?.data??r.data;},
  async getOverview(){const r=await apiClient.get("/ai-intelligence/overview");return r.data?.data??r.data;},
  async getAnalyses(){const r=await apiClient.get("/ai-intelligence/analyses");return r.data?.data?.analyses||[];},
  async createAnalysis(input:{capability:string;sourceId:string;purpose:string;partnerId?:string;authorization:string;consent:string;idempotencyKey:string}){
    const r=await apiClient.post("/ai-intelligence/analyses",{
      capability:input.capability,sourceId:input.sourceId,purpose:input.purpose,partnerId:input.partnerId,
    },{
      headers:{
        "Idempotency-Key":input.idempotencyKey,
        "X-Intelligence-Sensitivity":"STANDARD",
        "X-Intelligence-Purpose":input.purpose,
        "X-Intelligence-Authorization":input.authorization,
        "X-Intelligence-Consent":input.consent,
      },
    });return r.data?.data?.analysis;
  },
  async getReviewQueue(){const r=await apiClient.get("/ai-intelligence/reviews");return r.data?.data?.reviews||[];},
  async review(id:string,decision:"approve"|"reject"|"request_changes",notes:string){const r=await apiClient.post(`/ai-intelligence/reviews/${id}/decision`,{decision,notes});return r.data?.data??r.data;},
};
