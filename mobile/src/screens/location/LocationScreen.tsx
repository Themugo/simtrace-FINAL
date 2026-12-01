import React,{useEffect,useState} from "react";
import {View,Text,TextInput,TouchableOpacity,ScrollView,StyleSheet,Alert,ActivityIndicator} from "react-native";
import * as Location from "expo-location";
import CryptoJS from "crypto-js";
import {useRoute} from "@react-navigation/native";
import {useSelector} from "react-redux";
import {RootState} from "../../store";
import {locationApi} from "../../api/location";

export default function LocationScreen(){
  const route=useRoute<any>();
  const selected=useSelector((s:RootState)=>s.devices.selectedDevice);
  const deviceId=route.params?.deviceId||selected?.id;
  const [recipientId,setRecipientId]=useState("");
  const [purpose,setPurpose]=useState<"personal_safety"|"family_safety"|"lost_device_recovery"|"other">("personal_safety");
  const [consentId,setConsentId]=useState("");
  const [sessionId,setSessionId]=useState("");
  const [expiresAt,setExpiresAt]=useState("");
  const [lastState,setLastState]=useState("not_started");
  const [loading,setLoading]=useState(false);

  useEffect(()=>{if(deviceId)loadConsents();},[deviceId]);
  const loadConsents=async()=>{
    try{
      const consents=await locationApi.getConsents();
      const match=consents.find((c:any)=>String(c.deviceId)===String(deviceId)&&c.status==="GRANTED"&&new Date(c.expiresAt)>new Date());
      if(match){setConsentId(String(match._id||match.id));setExpiresAt(String(match.expiresAt));}
    }catch{/* User can still create a consent if none exists. */}
  };
  const createConsent=async()=>{
    if(!deviceId)return;
    if(!/^[a-f\d]{24}$/i.test(recipientId))return Alert.alert("Recipient required","Enter the registered SIMTRACE account ID that will receive this location access.");
    setLoading(true);
    try{
      const expiry=new Date(Date.now()+24*60*60*1000).toISOString();
      const consent=await locationApi.createConsent({
        deviceId,recipientId:recipientId.trim(),purpose,
        purposeDescription:"Explicit, time-limited foreground location sharing initiated by the device owner.",
        scopes:["current","last_known","updates"],expiresAt:expiry,
      });
      const id=String(consent?._id||consent?.id||"");
      if(!id)throw new Error("The server did not return a consent identifier.");
      setConsentId(id);setExpiresAt(expiry);setLastState("consent_granted");
      Alert.alert("Consent recorded","The consent is time-limited. Location collection still requires an active session and an explicit foreground action.");
    }catch(e:any){Alert.alert("Consent not created",e?.response?.data?.message||e.message||"The consent request was denied.");}
    finally{setLoading(false);}
  };
  const startSession=async()=>{
    if(!deviceId||!consentId)return Alert.alert("Consent required","Create or select an active consent first.");
    setLoading(true);
    try{
      const expiry=new Date(Math.min(Date.now()+60*60*1000,new Date(expiresAt||Date.now()+60*60*1000).getTime())).toISOString();
      const session=await locationApi.startSession({deviceId,consentId,expiresAt:expiry},`mobile-location-${CryptoJS.lib.WordArray.random(16).toString()}`);
      setSessionId(String(session?.id||""));setLastState(session?.status||"ACTIVE");
      Alert.alert("Session started","A time-limited location session is active. This screen only collects when you press the foreground update button.");
    }catch(e:any){Alert.alert("Session not started",e?.response?.data?.message||e.message||"The session was denied.");}
    finally{setLoading(false);}
  };
  const collectForeground=async()=>{
    if(!sessionId)return Alert.alert("Session required","Start an authorized session first.");
    setLoading(true);
    try{
      const permission=await Location.requestForegroundPermissionsAsync();
      if(permission.status!=="granted")throw new Error("Foreground location permission was not granted.");
      const position=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High});
      const result=await locationApi.submitLocation({
        sessionId,latitude:position.coords.latitude,longitude:position.coords.longitude,
        accuracyM:position.coords.accuracy??1000,capturedAt:new Date(position.timestamp).toISOString(),
        source:"os_location",collectionMethod:"foreground",
        idempotencyKey:`mobile-location-${CryptoJS.lib.WordArray.random(16).toString()}`,
      });
      setLastState(result.quality||"accepted");
      Alert.alert("Location submitted",`SIMTRACE accepted the foreground location record. Quality: ${result.quality||"unclassified"}.`);
    }catch(e:any){Alert.alert("Location not submitted",e?.response?.data?.message||e.message||"Unable to collect location.");}
    finally{setLoading(false);}
  };
  const stopSession=async()=>{
    if(!sessionId)return;
    setLoading(true);
    try{await locationApi.stopSession(sessionId);setSessionId("");setLastState("STOPPED");Alert.alert("Session stopped","Location collection has been stopped for this session.");}
    catch(e:any){Alert.alert("Could not stop session",e?.response?.data?.message||e.message);}
    finally{setLoading(false);}
  };
  const revokeConsent=async()=>{
    if(!consentId)return;
    setLoading(true);
    try{await locationApi.revokeConsent(consentId);setSessionId("");setConsentId("");setLastState("REVOKED");Alert.alert("Consent revoked","The backend revoked the consent and active sessions. Disconnected clients must apply revocation on reconnect.");}
    catch(e:any){Alert.alert("Could not revoke consent",e?.response?.data?.message||e.message);}
    finally{setLoading(false);}
  };

  if(!deviceId)return <View style={styles.center}><Text style={styles.text}>Select a device first.</Text></View>;
  return <ScrollView style={styles.container} contentContainerStyle={styles.content}>
    <Text style={styles.title}>Location consent & session</Text>
    <Text style={styles.subtitle}>No background collection is performed by this mobile screen. The device owner controls consent, session and each foreground update.</Text>
    <View style={styles.card}>
      <Text style={styles.heading}>Create explicit consent</Text>
      <TextInput style={styles.input} value={recipientId} onChangeText={setRecipientId} placeholder="Recipient SIMTRACE account ID (24 characters)" autoCapitalize="none"/>
      <View style={styles.row}>{(["personal_safety","family_safety","lost_device_recovery","other"] as const).map(value=><TouchableOpacity key={value} onPress={()=>setPurpose(value)} style={[styles.purpose,purpose===value&&styles.selected]}><Text style={styles.purposeText}>{value.replace(/_/g," ")}</Text></TouchableOpacity>)}</View>
      <Action title="Grant 24-hour consent" onPress={createConsent}/>
      {consentId?<Text style={styles.muted}>Consent: {consentId} · Expires: {new Date(expiresAt).toLocaleString()}</Text>:<Text style={styles.muted}>No active consent selected.</Text>}
    </View>
    <View style={styles.card}>
      <Text style={styles.heading}>Authorized foreground session</Text>
      <Text style={styles.muted}>Session state: {lastState}</Text>
      <Action title="Start one-hour session" onPress={startSession}/>
      <Action title="Collect current foreground location" onPress={collectForeground}/>
      <Action title="Stop session" onPress={stopSession} danger/>
      <Action title="Revoke consent" onPress={revokeConsent} danger/>
    </View>
    {loading?<ActivityIndicator/>:null}
  </ScrollView>;
}
function Action({title,onPress,danger}:{title:string;onPress:()=>void;danger?:boolean}){return <TouchableOpacity onPress={onPress} style={[styles.button,danger&&styles.danger]}><Text style={styles.buttonText}>{title}</Text></TouchableOpacity>}
const styles=StyleSheet.create({
  container:{flex:1,backgroundColor:"#F4F7FA"},content:{padding:16},center:{flex:1,justifyContent:"center",alignItems:"center"},title:{fontSize:24,fontWeight:"800",color:"#10243A"},subtitle:{fontSize:12,color:"#64748B",lineHeight:18,marginTop:5,marginBottom:14},
  card:{backgroundColor:"#FFF",borderRadius:14,padding:14,marginBottom:12,borderWidth:1,borderColor:"#E2E8F0"},heading:{fontSize:16,fontWeight:"800",color:"#10243A",marginBottom:8},
  input:{borderWidth:1,borderColor:"#CBD5E1",borderRadius:9,padding:11,color:"#10243A"},row:{flexDirection:"row",flexWrap:"wrap",gap:6,marginVertical:9},purpose:{borderWidth:1,borderColor:"#CBD5E1",padding:8,borderRadius:18},selected:{backgroundColor:"#0F766E",borderColor:"#0F766E"},purposeText:{fontSize:10,color:"#334155",textTransform:"capitalize"},
  button:{backgroundColor:"#0F766E",padding:12,borderRadius:9,alignItems:"center",marginTop:8},danger:{backgroundColor:"#B42318"},buttonText:{color:"#FFF",fontWeight:"800",fontSize:12},muted:{fontSize:11,color:"#64748B",lineHeight:17,marginTop:7},text:{color:"#475569"},
});
