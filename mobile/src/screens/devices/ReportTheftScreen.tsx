import React,{useState} from "react";
import {View,Text,TextInput,TouchableOpacity,StyleSheet,Alert,ScrollView,ActivityIndicator} from "react-native";
import {useNavigation,useRoute} from "@react-navigation/native";
import {useSelector} from "react-redux";
import {RootState} from "../../store";
import deviceService from "../../api/devices";

const classifications=["lost","suspected_theft","confirmed_theft","missing","compromised"] as const;
export default function ReportTheftScreen(){
  const navigation=useNavigation<any>(),route=useRoute<any>();
  const selected=useSelector((s:RootState)=>s.devices.selectedDevice);
  const deviceId=route.params?.deviceId||selected?.id;
  const device=useSelector((s:RootState)=>s.devices.devices.find(d=>d.id===deviceId))||selected;
  const [classification,setClassification]=useState<typeof classifications[number]>("suspected_theft");
  const [description,setDescription]=useState("");
  const [locationLabel,setLocationLabel]=useState("");
  const [confirm,setConfirm]=useState(false);
  const [loading,setLoading]=useState(false);
  const submit=async()=>{
    if(!deviceId||!device||device.ownershipVerificationStatus!=="verified"||device.isOwner===false){Alert.alert("Verification required","Only the current verified owner can submit a lost-device report.");return;}
    if(description.trim().length<10){Alert.alert("More detail required","Describe what happened in at least 10 characters.");return;}
    if(!confirm){Alert.alert("Owner confirmation required","Confirm that you are the current device owner and that this report is accurate.");return;}
    setLoading(true);
    try{
      await deviceService.reportLostDevice({
        deviceId,classification,description:description.trim(),
        lastKnownAt:new Date().toISOString(),
        lastKnownLocation:locationLabel.trim()?{label:locationLabel.trim()}:undefined,
        contactPreference:"in_app",
      });
      Alert.alert("Report submitted","SIMTRACE has recorded an internal recovery case and updated the device status. This does not remotely lock, locate or wipe the handset, and it does not automatically notify police or a mobile network operator.",[{text:"Continue",onPress:()=>navigation.popToTop()}]);
    }catch(error:any){Alert.alert("Report not submitted",error?.response?.data?.message||error?.message||"The recovery report could not be submitted.");}
    finally{setLoading(false);}
  };
  if(!deviceId||!device)return <View style={styles.center}><Text style={styles.text}>Select a device first.</Text></View>;
  const verified=device.ownershipVerificationStatus==="verified"&&device.isOwner!==false;
  return <ScrollView style={styles.container} contentContainerStyle={styles.content}>
    <Text style={styles.title}>Report a device lost</Text>
    <Text style={styles.subtitle}>{device.nickname||device.deviceName}</Text>
    {!verified?<View style={styles.notice}><Text style={styles.noticeTitle}>Cannot submit yet</Text><Text style={styles.text}>Current verified ownership is required for recovery reporting.</Text></View>:null}
    <Text style={styles.label}>Report classification</Text>
    <View style={styles.options}>{classifications.map(item=><TouchableOpacity key={item} onPress={()=>setClassification(item)} style={[styles.option,classification===item&&styles.optionActive]}><Text style={[styles.optionText,classification===item&&styles.optionTextActive]}>{item.replace(/_/g," ")}</Text></TouchableOpacity>)}</View>
    <Text style={styles.label}>What happened? *</Text>
    <TextInput value={description} onChangeText={setDescription} multiline style={[styles.input,styles.multiline]} placeholder="Describe when and where the device was last in your possession and what you know."/>
    <Text style={styles.label}>Last known location label (optional)</Text>
    <TextInput value={locationLabel} onChangeText={setLocationLabel} style={styles.input} placeholder="e.g. Home, Westlands — do not guess"/>
    <TouchableOpacity style={styles.confirmRow} onPress={()=>setConfirm(v=>!v)}><Text style={styles.check}>{confirm?"☑":"☐"}</Text><Text style={styles.text}>I am the current verified owner and the information above is accurate.</Text></TouchableOpacity>
    <View style={styles.notice}><Text style={styles.noticeTitle}>Important limitations</Text><Text style={styles.text}>A report changes SIMTRACE's internal device status and starts its recovery workflow. It does not remotely lock, locate or wipe the handset. Location access remains subject to separate consent, device capability and provider availability.</Text></View>
    <TouchableOpacity disabled={!verified||loading} onPress={submit} style={[styles.button,(!verified||loading)&&styles.disabled]}>{loading?<ActivityIndicator color="#FFF"/>:<Text style={styles.buttonText}>Submit lost-device report</Text>}</TouchableOpacity>
  </ScrollView>;
}
const styles=StyleSheet.create({
  container:{flex:1,backgroundColor:"#F4F7FA"},content:{padding:18},center:{flex:1,justifyContent:"center",alignItems:"center"},
  title:{fontSize:24,fontWeight:"800",color:"#10243A"},subtitle:{fontSize:14,color:"#64748B",marginTop:5,marginBottom:20},
  label:{fontSize:13,fontWeight:"700",color:"#334155",marginBottom:8,marginTop:12},options:{flexDirection:"row",flexWrap:"wrap",gap:7},
  option:{paddingVertical:9,paddingHorizontal:11,borderRadius:20,borderWidth:1,borderColor:"#CBD5E1",backgroundColor:"#FFF"},
  optionActive:{backgroundColor:"#0F766E",borderColor:"#0F766E"},optionText:{fontSize:11,color:"#334155",textTransform:"capitalize"},optionTextActive:{color:"#FFF"},
  input:{backgroundColor:"#FFF",borderWidth:1,borderColor:"#CBD5E1",borderRadius:10,padding:12,color:"#10243A"},multiline:{minHeight:110,textAlignVertical:"top"},
  confirmRow:{flexDirection:"row",alignItems:"center",gap:10,marginVertical:16},check:{fontSize:22,color:"#0F766E"},text:{fontSize:12,color:"#475569",lineHeight:18},
  notice:{backgroundColor:"#FFF4DB",borderRadius:12,padding:14,marginVertical:12},noticeTitle:{fontWeight:"800",color:"#7A4D00",marginBottom:4},
  button:{backgroundColor:"#B42318",padding:15,borderRadius:11,alignItems:"center",marginTop:8},buttonText:{color:"#FFF",fontWeight:"800"},disabled:{opacity:0.45},
});
