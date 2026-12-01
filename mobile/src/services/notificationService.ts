import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { Platform } from "react-native";
import apiClient from "../api/client";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

class NotificationService {
  private registeredToken:string|null=null;

  async initialize():Promise<{registered:boolean;reason?:string}> {
    if(Platform.OS==="android") {
      await Notifications.setNotificationChannelAsync("default",{
        name:"SIMTRACE alerts",importance:Notifications.AndroidImportance.MAX,
        vibrationPattern:[0,250,250,250],
      });
    }
    const projectId=Constants.easConfig?.projectId||Constants.expoConfig?.extra?.eas?.projectId;
    if(!projectId) return {registered:false,reason:"EXPO_EAS_PROJECT_ID_NOT_CONFIGURED"};
    const existing=await Notifications.getPermissionsAsync();
    const permission=existing.status==="granted"?existing:await Notifications.requestPermissionsAsync();
    if(permission.status!=="granted") return {registered:false,reason:"PUSH_PERMISSION_NOT_GRANTED"};
    const tokenData=await Notifications.getExpoPushTokenAsync({projectId});
    const token=tokenData.data;
    await apiClient.post("/notifications/push-tokens",{
      token,platform:Platform.OS,projectId,
    });
    this.registeredToken=token;
    const preferences=await apiClient.get("/notifications/notification-preferences");
    const current=preferences.data;
    await apiClient.put("/notifications/notification-preferences",{
      channels:{...(current.channels||{}),push:true,inApp:true},
      alertTypes:{theft_report:true,sim_swap:true,location_jump:true,fraud_pattern:true,blacklist_ping:true,recovery_update:true,family_safety:true,...(current.alertTypes||{})},
      quietHours:current.quietHours||{enabled:false,start:"22:00",end:"07:00",timezone:"Africa/Nairobi"},
    });
    return {registered:true};
  }

  async unregister():Promise<void> {
    const token=this.registeredToken;
    if(!token) return;
    try {
      await apiClient.post("/notifications/push-tokens/revoke",{token});
    } finally { this.registeredToken=null; }
  }

  async sendLocalNotification(title:string,body:string,data?:any):Promise<void> {
    await Notifications.scheduleNotificationAsync({
      content:{title,body,data:data||{},sound:true},trigger:null,
    });
  }

  async scheduleNotification(title:string,body:string,date:Date,data?:any):Promise<string> {
    return Notifications.scheduleNotificationAsync({
      content:{title,body,data:data||{},sound:true},trigger:{date},
    });
  }

  async cancelNotification(identifier:string):Promise<void> {
    await Notifications.cancelScheduledNotificationAsync(identifier);
  }

  async cancelAllNotifications():Promise<void> {
    await Notifications.cancelAllScheduledNotificationsAsync();
  }

  addNotificationListener(listener:(notification:Notifications.Notification)=>void) {
    return Notifications.addNotificationReceivedListener(listener);
  }

  addNotificationResponseListener(listener:(response:Notifications.NotificationResponse)=>void) {
    return Notifications.addNotificationResponseReceivedListener(listener);
  }
}

export default new NotificationService();
