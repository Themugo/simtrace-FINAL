import React,{useCallback,useEffect,useMemo,useRef,useState} from "react";
import {View,Text,StyleSheet,ScrollView,TouchableOpacity,Alert,RefreshControl,SafeAreaView,StatusBar,Animated} from "react-native";
import {LinearGradient} from "expo-linear-gradient";
import MapView,{Marker,Region} from "react-native-maps";
import {useDispatch,useSelector} from "react-redux";
import {useNavigation} from "@react-navigation/native";
import {fetchDevices,selectDevice,updateDeviceLocation} from "../../store/slices/deviceSlice";
import {RootState} from "../../store";
import {Device} from "../../api/devices";
import deviceService from "../../api/devices";
import NotificationService from "../../services/notificationService";

export default function DashboardScreen(){
  const dispatch=useDispatch<any>();
  const navigation=useNavigation<any>();
  const {devices,loading}=useSelector((state:RootState)=>state.devices);
  const {user}=useSelector((state:RootState)=>state.auth);
  const [refreshing,setRefreshing]=useState(false);
  const [pushEnabled,setPushEnabled]=useState(false);
  const fade=useRef(new Animated.Value(0)).current;
  const locations=useMemo(()=>devices.filter(d=>d.lastLocation),[devices]);
  const firstLocation=locations[0]?.lastLocation;
  const mapRegion:Region=firstLocation?{
    latitude:firstLocation.latitude,longitude:firstLocation.longitude,
    latitudeDelta:0.08,longitudeDelta:0.08,
  }:{latitude:0,longitude:0,latitudeDelta:140,longitudeDelta:140};

  useEffect(()=>{Animated.timing(fade,{toValue:1,duration:450,useNativeDriver:true}).start();},[fade]);

  const loadDevices=useCallback(async()=>{
    const loaded:Device[]=await dispatch(fetchDevices()).unwrap();
    await Promise.all(loaded.filter(d=>d.ownershipVerificationStatus==="verified"&&!["removed","revoked","suspended","blacklisted"].includes(d.status)).map(async device=>{
      try{
        const result=await deviceService.getLastKnownLocation(device.id);
        if(result.location) dispatch(updateDeviceLocation({deviceId:device.id,location:result.location}));
      }catch{/* No consented or recorded location is a normal empty state. */}
    }));
  },[dispatch]);

  useEffect(()=>{loadDevices().catch(()=>Alert.alert("Unable to load","Could not load your SIMTRACE devices."));},[loadDevices]);
  const onRefresh=async()=>{setRefreshing(true);try{await loadDevices();}catch{Alert.alert("Refresh failed","Please try again.");}finally{setRefreshing(false);}};

  const openDevice=(device:Device)=>{dispatch(selectDevice(device));navigation.navigate("DeviceDetails",{deviceId:device.id});};
  const enablePush=async()=>{
    try{
      const result=await NotificationService.initialize();
      if(result.registered){setPushEnabled(true);Alert.alert("Notifications enabled","This device is registered for SIMTRACE push notifications.");}
      else Alert.alert("Notifications not enabled",result.reason==="EXPO_EAS_PROJECT_ID_NOT_CONFIGURED"?"The EAS project ID has not been configured in the mobile build.":"Notification permission was not granted.");
    }catch{Alert.alert("Registration failed","Push notification registration could not be completed.");}
  };

  const active=devices.filter(d=>d.status==="active").length;
  const lost=devices.filter(d=>d.status==="lost").length;
  const recovered=devices.filter(d=>d.status==="recovered").length;

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="light-content"/>
    <LinearGradient colors={["#071C35","#102B4A","#123D59"]} style={styles.gradient}>
      <Animated.View style={[styles.content,{opacity:fade}]}>
        <ScrollView refreshControl={<RefreshControl refreshing={refreshing||loading} onRefresh={onRefresh} tintColor="#5DE0C1"/>}>
          <View style={styles.header}>
            <View>
              <Text style={styles.welcome}>Welcome, {user?.name||"User"}</Text>
              <Text style={styles.subtitle}>Your devices, family and safety controls</Text>
            </View>
            <Text style={styles.brand}>SIMTRACE</Text>
          </View>

          <View style={styles.stats}>
            <View style={styles.stat}><Text style={styles.statNumber}>{active}</Text><Text style={styles.statLabel}>Active</Text></View>
            <View style={[styles.stat,styles.warn]}><Text style={styles.statNumber}>{lost}</Text><Text style={styles.statLabel}>Lost reports</Text></View>
            <View style={[styles.stat,styles.good]}><Text style={styles.statNumber}>{recovered}</Text><Text style={styles.statLabel}>Recovered</Text></View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Authorized device locations</Text>
            {locations.length>0?(
              <View style={styles.mapWrap}>
                <MapView style={styles.map} region={mapRegion}>
                  {locations.map(device=><Marker key={device.id}
                    coordinate={{latitude:device.lastLocation!.latitude,longitude:device.lastLocation!.longitude}}
                    title={device.nickname||device.deviceName}
                    description={`Captured ${new Date(device.lastLocation!.capturedAt).toLocaleString()}`}
                    onPress={()=>openDevice(device)}/>)}
                </MapView>
              </View>
            ):<View style={styles.emptyMap}><Text style={styles.emptyTitle}>No location data available</Text><Text style={styles.emptyText}>Locations appear only after verified ownership, explicit consent and an authorized collection session. SIMTRACE does not infer or fabricate device locations.</Text></View>}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Quick access</Text>
            <View style={styles.actions}>
              <Action title="+ Add device" onPress={()=>navigation.navigate("AddDevice")}/>
              <Action title="Family safety" onPress={()=>navigation.navigate("FamilySafety")}/>
              <Action title="Institutions" onPress={()=>navigation.navigate("Institutional")}/>
              <Action title="AI Centre" onPress={()=>navigation.navigate("AIIntelligence")}/>
              <Action title="Billing" onPress={()=>navigation.navigate("Billing")}/>
              <Action title="Notifications" onPress={()=>navigation.navigate("Notifications")}/>
              <Action title="Recovery network" onPress={()=>navigation.navigate("RecoveryNetwork")}/>
              <Action title={pushEnabled?"Push enabled":"Enable notifications"} onPress={enablePush}/>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Your devices</Text>
            {devices.length===0?<View style={styles.empty}><Text style={styles.emptyTitle}>No devices registered</Text><Text style={styles.emptyText}>Register a device and complete ownership verification to unlock eligible workflows.</Text><Action title="Register first device" onPress={()=>navigation.navigate("AddDevice")}/></View>:
              devices.map(device=><TouchableOpacity key={device.id} style={styles.deviceCard} onPress={()=>openDevice(device)}>
                <View style={{flex:1}}>
                  <Text style={styles.deviceName}>{device.nickname||device.deviceName}</Text>
                  <Text style={styles.deviceSub}>{device.make||""} {device.model||""} · {device.deviceType}</Text>
                  <Text style={styles.deviceSub}>Ownership: {device.ownershipVerificationStatus||"unknown"}</Text>
                </View>
                <View style={styles.statusPill}><Text style={styles.statusText}>{device.status}</Text></View>
              </TouchableOpacity>)}
          </View>
        </ScrollView>
      </Animated.View>
    </LinearGradient>
  </SafeAreaView>;
}

function Action({title,onPress}:{title:string;onPress:()=>void}){
  return <TouchableOpacity style={styles.action} onPress={onPress} accessibilityRole="button" accessibilityLabel={title}><Text style={styles.actionText}>{title}</Text></TouchableOpacity>;
}

const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:"#071C35"},gradient:{flex:1},content:{flex:1,padding:16},
  header:{paddingTop:18,paddingBottom:20,flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
  welcome:{fontSize:23,fontWeight:"800",color:"#FFFFFF"},subtitle:{fontSize:13,color:"#BDD0E2",marginTop:5},brand:{fontSize:13,fontWeight:"900",letterSpacing:2,color:"#5DE0C1"},
  stats:{flexDirection:"row",gap:8,marginBottom:18},stat:{flex:1,backgroundColor:"#FFFFFF",borderRadius:13,padding:14,alignItems:"center"},
  warn:{backgroundColor:"#FFF3D8"},good:{backgroundColor:"#DDF7EE"},statNumber:{fontSize:24,fontWeight:"800",color:"#10243A"},statLabel:{fontSize:11,color:"#52657A",marginTop:4},
  section:{marginBottom:20},sectionTitle:{fontSize:17,fontWeight:"800",color:"#FFFFFF",marginBottom:10},
  mapWrap:{height:230,borderRadius:14,overflow:"hidden"},map:{width:"100%",height:"100%"},
  emptyMap:{backgroundColor:"#123452",borderRadius:14,padding:18},empty:{backgroundColor:"#123452",borderRadius:14,padding:18,alignItems:"flex-start"},
  emptyTitle:{fontSize:15,fontWeight:"800",color:"#FFFFFF"},emptyText:{fontSize:12,color:"#B8CADB",lineHeight:18,marginTop:6},
  actions:{flexDirection:"row",flexWrap:"wrap",gap:8},action:{backgroundColor:"#FFFFFF",paddingVertical:12,paddingHorizontal:14,borderRadius:10,minWidth:"47%",alignItems:"center"},
  actionText:{fontSize:13,fontWeight:"700",color:"#10243A"},
  deviceCard:{backgroundColor:"#FFFFFF",borderRadius:13,padding:15,marginBottom:9,flexDirection:"row",alignItems:"center"},
  deviceName:{fontSize:15,fontWeight:"800",color:"#10243A"},deviceSub:{fontSize:11,color:"#60748A",marginTop:3},
  statusPill:{backgroundColor:"#E4F6F1",paddingVertical:6,paddingHorizontal:9,borderRadius:20},statusText:{fontSize:11,fontWeight:"700",color:"#176B5C"},
});
