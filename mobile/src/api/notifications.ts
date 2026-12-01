import apiClient from "./client";
export const notificationsApi={
  async getAlerts(page=1){const r=await apiClient.get(`/notifications/alerts?page=${page}&limit=30`);return r.data;},
  async markRead(id:string){const r=await apiClient.patch(`/notifications/alerts/${id}/read`);return r.data;},
  async markAllRead(){const r=await apiClient.patch("/notifications/alerts/read-all");return r.data;},
  async acknowledge(id:string){const r=await apiClient.post(`/notifications/alerts/${id}/acknowledge`);return r.data;},
  async getUnreadCount(){const r=await apiClient.get("/notifications/alerts/unread-count");return Number(r.data?.count||0);},
  async getPreferences(){const r=await apiClient.get("/notifications/notification-preferences");return r.data;},
  async updatePreferences(input:any){const r=await apiClient.put("/notifications/notification-preferences",input);return r.data;},
};
