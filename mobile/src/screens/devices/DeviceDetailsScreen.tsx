import React,{useEffect,useState} from "react";
import {View,Text,StyleSheet,ScrollView,TouchableOpacity,ActivityIndicator,Alert} from "react-native";
import {useNavigation,useRoute} from "@react-navigation/native";
import {useDispatch,useSelector} from "react-redux";
import {fetchDevice,selectDevice,updateDeviceLocation} from "../../store/slices/deviceSlice";
import {RootState} from "../../store";
import deviceService,{Device} from "../../api/devices";

export default function DeviceDetailsScreen(){
  const navigation=useNavigation<any>(),route=useRoute<any>(),dispatch=useDispatch<any>();
  const selected=useSelector((s:RootState)=>s.devices.selectedDevice);
  const [device,setDevice]=useState<Device|null>(selected);
  const [loading,setLoading]=useState(false);
  const [locationState,setLocationState]=useState("not_requested");
  const deviceId=route.params?.deviceId||selected?.id;
  const load=async()=>{
    if(!deviceId)return;
    setLoading(true);
    try{
      const fresh=await dispatch(fetchDevice(deviceId)).unwrap();
      setDevice(fresh);dispatch(selectDevice(fresh));
      if(fresh.ownershipVerificationStatus==="verified"){
        try{
          const result=await deviceService.getLastKnownLocation(deviceId);
          setLocationState(result.state||"unknown");
          if(result.location)dispatch(updateDeviceLocation({deviceId,location:result.location}));
        }catch{setLocationState("not_authorized_or_no_data");}
      }
    }catch{Alert.alert("Unable to load","Device details could not be retrieved.");}
    finally{setLoading(false);}
  };
  useEffect(()=>{load();},[deviceId]);
  if(!deviceId)return <View style={styles.center}><Text style={styles.text}>Select a device from your dashboard.</Text></View>;
  if(loading&&!device)return <View style={styles.center}><ActivityIndicator/><Text style={styles.text}>Loading device…</Text></View>;
  if(!device)return <View style={styles.center}><Text style={styles.text}>Device not found or you do not have access.</Text></View>;
  const verified=device.ownershipVerificationStatus==="verified"&&device.isOwner!==false;
  return <ScrollView style={styles.container} contentContainerStyle={styles.content}>
    <Text style={styles.title}>{device.nickname||device.deviceName}</Text>
    <Text style={styles.sub}>{device.make||""} {device.model||""} · {device.deviceType}</Text>
    <View style={styles.card}>
      <Info label="SIMTRACE status" value={device.status}/>
      <Info label="Ownership verification" value={device.ownershipVerificationStatus}/>
      <Info label="IMEI" value={device.imeiMasked||"Masked"}/>
      <Info label="Last seen" value={device.lastSeen?new Date(device.lastSeen).toLocaleString():"Not recorded"}/>
      <Info label="Location state" value={locationState}/>
    </View>
    {!verified&&<View style={styles.notice}><Text style={styles.noticeTitle}>Ownership verification required</Text><Text style={styles.noticeText}>Location collection, lost-device recovery and protected evidence actions remain unavailable until SIMTRACE verifies ownership.</Text></View>}
    <View style={styles.actions}>
      <Action title="Device evidence" onPress={()=>navigation.navigate("Evidence",{deviceId})}/>
      <Action title="Location consent & session" disabled={!verified} onPress={()=>navigation.navigate("Location",{deviceId})}/>
      <Action title="Report this device lost" disabled={!verified||device.status==="lost"} danger onPress={()=>navigation.navigate("ReportLostDevice",{deviceId})}/>
      <Action title="Recovery network (beacon & participation)" onPress={()=>navigation.navigate("RecoveryNetwork")}/>
      <Action title="Refresh device" onPress={load}/>
    </View>
    {device.verificationRequests?.length?(
      <View style={styles.card}><Text style={styles.cardTitle}>Ownership verification history</Text>{device.verificationRequests.map(item=><View key={item.id} style={styles.history}><Text style={styles.text}>{item.method} · {item.status}</Text>{item.rejectionReason?<Text style={styles.sub}>{item.rejectionReason}</Text>:null}</View>)}</View>
    ):null}
  </ScrollView>;
}
function Info({label,value}:{label:string;value:string}){return <View style={styles.info}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>}
function Action({title,onPress,disabled,danger}:{title:string;onPress:()=>void;disabled?:boolean;danger?:boolean}){return <TouchableOpacity disabled={disabled} onPress={onPress} style={[styles.button,danger&&styles.danger,disabled&&styles.disabled]}><Text style={styles.buttonText}>{title}</Text></TouchableOpacity>}
const styles=StyleSheet.create({
  container:{flex:1,backgroundColor:"#F4F7FA"},content:{padding:18},center:{flex:1,alignItems:"center",justifyContent:"center",padding:20},
  title:{fontSize:24,fontWeight:"800",color:"#10243A"},sub:{fontSize:13,color:"#64748B",marginTop:5,marginBottom:16},
  card:{backgroundColor:"#FFF",borderRadius:14,padding:16,marginBottom:14,borderWidth:1,borderColor:"#E2E8F0"},
  info:{paddingVertical:8,borderBottomWidth:1,borderBottomColor:"#EEF2F6"},label:{fontSize:11,color:"#64748B"},value:{fontSize:14,fontWeight:"700",color:"#10243A",marginTop:3},
  notice:{backgroundColor:"#FFF4DB",borderRadius:12,padding:14,marginBottom:14},noticeTitle:{fontWeight:"800",color:"#7A4D00"},noticeText:{fontSize:12,color:"#795C28",lineHeight:18,marginTop:5},
  actions:{gap:9,marginBottom:16},button:{backgroundColor:"#0F766E",padding:14,borderRadius:11,alignItems:"center"},danger:{backgroundColor:"#B42318"},disabled:{opacity:0.45},buttonText:{color:"#FFF",fontWeight:"800"},
  cardTitle:{fontSize:15,fontWeight:"800",color:"#10243A",marginBottom:8},history:{paddingVertical:7},text:{color:"#243B53",fontSize:13},
});
