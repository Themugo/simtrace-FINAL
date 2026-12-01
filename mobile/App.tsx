import React,{useEffect} from "react";
import {Provider} from "react-redux";
import {NavigationContainer,useNavigationContainerRef} from "@react-navigation/native";
import {createStackNavigator} from "@react-navigation/stack";
import {StatusBar} from "react-native";
import {store} from "./src/store";
import LoginScreen from "./src/screens/auth/LoginScreen";
import DashboardScreen from "./src/screens/dashboard/DashboardScreen";
import AddDeviceScreen from "./src/screens/devices/AddDeviceScreen";
import DeviceDetailsScreen from "./src/screens/devices/DeviceDetailsScreen";
import ReportTheftScreen from "./src/screens/devices/ReportTheftScreen";
import BillingScreen from "./src/screens/billing/BillingScreen";
import FamilySafetyScreen from "./src/screens/family/FamilySafetyScreen";
import InstitutionalScreen from "./src/screens/institutional/InstitutionalScreen";
import InsuranceDashboardScreen from "./src/screens/insurance/InsuranceDashboardScreen";
import AIIntelligenceScreen from "./src/screens/ai/AIIntelligenceScreen";
import EvidenceScreen from "./src/screens/evidence/EvidenceScreen";
import LocationScreen from "./src/screens/location/LocationScreen";
import NotificationsScreen from "./src/screens/notifications/NotificationsScreen";
import DeviceEnrollmentScreen from "./src/screens/onboarding/DeviceEnrollmentScreen";
import RecoveryNetworkScreen from "./src/screens/recovery/RecoveryNetworkScreen";
import NotificationService from "./src/services/notificationService";

const Stack=createStackNavigator();
function RootNavigator(){
  const navigationRef=useNavigationContainerRef<any>();
  useEffect(()=>{
    const subscription=NotificationService.addNotificationResponseListener((response:any)=>{
      if(!navigationRef.isReady())return;
      const data=response.notification.request.content.data||{};
      const resourceUrl=String(data.resourceUrl||"");
      if(resourceUrl==="/profile") navigationRef.navigate("Billing");
      else if(resourceUrl==="/family-safety") navigationRef.navigate("FamilySafety");
      else if(resourceUrl==="/institutional") navigationRef.navigate("Institutional");
      else if(resourceUrl==="/alerts") navigationRef.navigate("Notifications");
      else navigationRef.navigate("Notifications");
    });
    return ()=>subscription.remove();
  },[navigationRef]);
  return <NavigationContainer ref={navigationRef}>
    <StatusBar barStyle="dark-content" backgroundColor="#F4F7FA"/>
    <Stack.Navigator initialRouteName="Login" screenOptions={{
      headerStyle:{backgroundColor:"#071C35"},headerTintColor:"#FFFFFF",
      headerTitleStyle:{fontWeight:"800"},cardStyle:{backgroundColor:"#F4F7FA"},
    }}>
      <Stack.Screen name="Login" component={LoginScreen} options={{headerShown:false}}/>
      <Stack.Screen name="Dashboard" component={DashboardScreen} options={{headerShown:false}}/>
      <Stack.Screen name="AddDevice" component={AddDeviceScreen} options={{title:"Register device"}}/>
      <Stack.Screen name="DeviceDetails" component={DeviceDetailsScreen} options={{title:"Device details"}}/>
      <Stack.Screen name="ReportLostDevice" component={ReportTheftScreen} options={{title:"Lost-device report"}}/>
      <Stack.Screen name="Evidence" component={EvidenceScreen} options={{title:"Private evidence"}}/>
      <Stack.Screen name="Location" component={LocationScreen} options={{title:"Location consent"}}/>
      <Stack.Screen name="FamilySafety" component={FamilySafetyScreen} options={{title:"Family safety"}}/>
      <Stack.Screen name="Institutional" component={InstitutionalScreen} options={{title:"Institutional access"}}/>
      <Stack.Screen name="InsuranceOperations" component={InsuranceDashboardScreen} options={{title:"Insurance operations"}}/>
      <Stack.Screen name="AIIntelligence" component={AIIntelligenceScreen} options={{title:"AI & intelligence"}}/>
      <Stack.Screen name="Billing" component={BillingScreen} options={{title:"Billing & subscription"}}/>
      <Stack.Screen name="Notifications" component={NotificationsScreen} options={{title:"Notifications"}}/>
      <Stack.Screen name="DeviceEnrollment" component={DeviceEnrollmentScreen} options={{title:"Device enrollment"}}/>
      <Stack.Screen name="RecoveryNetwork" component={RecoveryNetworkScreen} options={{title:"Recovery network"}}/>
    </Stack.Navigator>
  </NavigationContainer>;
}
export default function App(){
  return <Provider store={store}><RootNavigator/></Provider>;
}
