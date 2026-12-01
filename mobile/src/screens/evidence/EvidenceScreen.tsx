import React,{useCallback,useEffect,useState} from "react";
import {View,Text,ScrollView,TouchableOpacity,StyleSheet,ActivityIndicator,Alert} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import CryptoJS from "crypto-js";
import {useRoute} from "@react-navigation/native";
import {useSelector} from "react-redux";
import {RootState} from "../../store";
import deviceService,{EvidenceRecord} from "../../api/devices";

function toBytes(wordArray:CryptoJS.lib.WordArray):Uint8Array{
  const bytes=new Uint8Array(wordArray.sigBytes);
  for(let i=0;i<wordArray.sigBytes;i++)bytes[i]=(wordArray.words[i>>>2]>>>(24-(i%4)*8))&255;
  return bytes;
}
export default function EvidenceScreen(){
  const route=useRoute<any>();
  const selected=useSelector((s:RootState)=>s.devices.selectedDevice);
  const deviceId=route.params?.deviceId||selected?.id;
  const [evidence,setEvidence]=useState<EvidenceRecord[]>([]);
  const [loading,setLoading]=useState(false);
  const [uploading,setUploading]=useState(false);
  const [evidenceType,setEvidenceType]=useState<EvidenceRecord["evidenceType"]>("purchase_receipt");
  const load=useCallback(async()=>{
    if(!deviceId)return;
    setLoading(true);
    try{setEvidence(await deviceService.getEvidence(deviceId));}
    catch(e:any){Alert.alert("Evidence unavailable",e?.response?.data?.message||e.message||"Unable to load evidence.");}
    finally{setLoading(false);}
  },[deviceId]);
  useEffect(()=>{load();},[load]);

  const upload=async()=>{
    if(!deviceId)return;
    setUploading(true);
    try{
      const picked:any=await DocumentPicker.getDocumentAsync({
        type:["application/pdf","image/jpeg","image/png","image/webp"],copyToCacheDirectory:true,multiple:false,
      });
      if(picked.canceled||picked.type==="cancel")return;
      const file=picked.assets?.[0]||picked;
      const uri=file.uri;
      const name=file.name||"evidence";
      const mimeType=String(file.mimeType||"");
      const sizeBytes=Number(file.size||0);
      if(!uri||!["application/pdf","image/jpeg","image/png","image/webp"].includes(mimeType)||sizeBytes<1||sizeBytes>10*1024*1024) {
        throw new Error("Choose a PDF, JPEG, PNG or WebP file no larger than 10 MB.");
      }
      const base64=await FileSystem.readAsStringAsync(uri,{encoding:FileSystem.EncodingType.Base64});
      const wordArray=CryptoJS.enc.Base64.parse(base64);
      const sha256=CryptoJS.SHA256(wordArray).toString(CryptoJS.enc.Hex);
      const idempotencyKey=`mobile-evidence-${CryptoJS.lib.WordArray.random(16).toString()}`;
      const intent=await deviceService.createEvidenceUploadIntent(deviceId,{
        evidenceType:evidenceType as any,originalName:name,mimeType:mimeType as any,
        sizeBytes,sha256,sourceMethod:"mobile_upload",
      },idempotencyKey);
      if(!intent.uploadUrl||!intent.evidenceId)throw new Error("The evidence upload intent was not created.");
      const uploaded=await fetch(intent.uploadUrl,{
        method:"PUT",headers:intent.requiredHeaders||{"Content-Type":mimeType},body:toBytes(wordArray),
      });
      if(!uploaded.ok)throw new Error(`Private evidence storage upload failed (${uploaded.status}).`);
      try{
        await deviceService.completeEvidenceUpload(deviceId,String(intent.evidenceId));
        await load();
        Alert.alert("Evidence submitted","The file integrity check and malware scan are handled by SIMTRACE. It remains unavailable until the scan completes successfully.");
      }catch(scanError:any){
        if(scanError?.response?.status===503||String(scanError?.response?.data?.code||"").includes("SCANNER")) {
          await load();
          Alert.alert("Uploaded — scan pending","The private file was uploaded and integrity checked, but the malware scanner is unavailable. Evidence remains quarantined and cannot be accessed until a clean scan is recorded.");
        }else throw scanError;
      }
    }catch(error:any){
      Alert.alert("Evidence upload failed",error?.response?.data?.message||error?.message||"Please try again.");
    }finally{setUploading(false);}
  };

  if(!deviceId)return <View style={styles.center}><Text style={styles.text}>Select a device before submitting evidence.</Text></View>;
  return <ScrollView style={styles.container} contentContainerStyle={styles.content}>
    <Text style={styles.title}>Device evidence</Text>
    <Text style={styles.subtitle}>Uploads are private, integrity-checked and scanned before they become available.</Text>
    <View style={styles.card}>
      <Text style={styles.heading}>Evidence category</Text>
      <View style={styles.types}>{(["purchase_receipt","manufacturer","carrier","organization_assignment","identity_document","other"] as const).map(type=><TouchableOpacity key={type} onPress={()=>setEvidenceType(type)} style={[styles.type,evidenceType===type&&styles.typeActive]}><Text style={[styles.typeText,evidenceType===type&&styles.typeTextActive]}>{type.replace(/_/g," ")}</Text></TouchableOpacity>)}</View>
      <TouchableOpacity disabled={uploading} onPress={upload} style={[styles.button,uploading&&styles.disabled]}>{uploading?<ActivityIndicator color="#FFF"/>:<Text style={styles.buttonText}>Choose and upload evidence</Text>}</TouchableOpacity>
      <Text style={styles.muted}>Maximum 10 MB. Accepted types: PDF, JPEG, PNG and WebP. Do not upload unrelated personal information.</Text>
    </View>
    <View style={styles.card}>
      <Text style={styles.heading}>Submitted evidence</Text>
      {loading?<ActivityIndicator/>:evidence.length===0?<Text style={styles.muted}>No evidence has been submitted for this device.</Text>:evidence.map(item=><View key={item.id} style={styles.item}>
        <Text style={styles.itemTitle}>{item.originalName}</Text>
        <Text style={styles.muted}>{item.evidenceType.replace(/_/g," ")} · {Math.round(item.sizeBytes/1024)} KB</Text>
        <Text style={styles.status}>Status: {item.status} · Malware scan: {item.malwareScanStatus}</Text>
        {item.sha256?<Text style={styles.hash}>SHA-256: {item.sha256}</Text>:null}
      </View>)}
      <TouchableOpacity style={styles.refresh} onPress={load}><Text style={styles.refreshText}>Refresh evidence status</Text></TouchableOpacity>
    </View>
  </ScrollView>;
}
const styles=StyleSheet.create({
  container:{flex:1,backgroundColor:"#F4F7FA"},content:{padding:16},center:{flex:1,justifyContent:"center",alignItems:"center",padding:20},
  title:{fontSize:24,fontWeight:"800",color:"#10243A"},subtitle:{fontSize:12,color:"#64748B",marginTop:4,marginBottom:14},
  card:{backgroundColor:"#FFF",borderRadius:14,padding:14,marginBottom:12,borderWidth:1,borderColor:"#E2E8F0"},heading:{fontSize:16,fontWeight:"800",color:"#10243A",marginBottom:10},
  types:{flexDirection:"row",flexWrap:"wrap",gap:7},type:{borderWidth:1,borderColor:"#CBD5E1",borderRadius:18,padding:8},typeActive:{backgroundColor:"#0F766E",borderColor:"#0F766E"},typeText:{fontSize:10,color:"#334155",textTransform:"capitalize"},typeTextActive:{color:"#FFF"},
  button:{backgroundColor:"#0F766E",padding:13,borderRadius:9,alignItems:"center",marginTop:12},disabled:{opacity:0.5},buttonText:{color:"#FFF",fontWeight:"800"},
  muted:{fontSize:11,color:"#64748B",lineHeight:17,marginTop:8},item:{paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#EEF2F6"},itemTitle:{fontSize:13,fontWeight:"800",color:"#1E293B"},status:{fontSize:11,color:"#0F766E",marginTop:4},hash:{fontSize:9,color:"#64748B",marginTop:4},
  refresh:{padding:11,alignItems:"center"},refreshText:{color:"#0F766E",fontWeight:"700"},text:{color:"#475569"},
});
