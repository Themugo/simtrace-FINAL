import React,{useCallback,useEffect,useState} from "react";
import {View,Text,TextInput,ScrollView,TouchableOpacity,StyleSheet,Alert,ActivityIndicator} from "react-native";
import CryptoJS from "crypto-js";
import {intelligenceApi} from "../../api/intelligence";

export default function AIIntelligenceScreen(){
  const [capabilities,setCapabilities]=useState<any[]>([]);
  const [analyses,setAnalyses]=useState<any[]>([]);
  const [reviewQueue,setReviewQueue]=useState<any[]>([]);
  const [capability,setCapability]=useState("");
  const [sourceId,setSourceId]=useState("");
  const [purpose,setPurpose]=useState("security");
  const [partnerId,setPartnerId]=useState("");
  const [consentConfirmed,setConsentConfirmed]=useState(false);
  const [authorizationConfirmed,setAuthorizationConfirmed]=useState(false);
  const [decision,setDecision]=useState<"approve"|"reject"|"request_changes">("approve");
  const [reviewNotes,setReviewNotes]=useState("");
  const [selectedReview,setSelectedReview]=useState("");
  const [loading,setLoading]=useState(false);
  const load=useCallback(async()=>{
    setLoading(true);
    try{
      const [c,a,q]=await Promise.allSettled([intelligenceApi.getCapabilities(),intelligenceApi.getAnalyses(),intelligenceApi.getReviewQueue()]);
      setCapabilities(c.status==="fulfilled"?c.value:[]);
      setAnalyses(a.status==="fulfilled"?a.value:[]);
      setReviewQueue(q.status==="fulfilled"?q.value:[]);
    }catch(error:any){Alert.alert("AI Centre unavailable",error?.message||"Unable to load AI intelligence data.");}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{load();},[load]);
  const create=async()=>{
    if(!capability||!sourceId||!purpose)return Alert.alert("Required fields","Choose a capability, source record and purpose.");
    if(!/^[a-f\d]{24}$/i.test(sourceId))return Alert.alert("Source ID invalid","Enter the exact 24-character source record ID.");
    if(partnerId&&!/^[a-f\d]{24}$/i.test(partnerId))return Alert.alert("Partner ID invalid","Enter a valid partner ID or leave it blank.");
    if(!consentConfirmed||!authorizationConfirmed)return Alert.alert("Governance confirmation required","Confirm that you have a valid authorization basis and the required consent. The backend will independently verify applicable records.");
    try{
      setLoading(true);
      await intelligenceApi.createAnalysis({
        capability,sourceId,purpose,partnerId:partnerId||undefined,
        authorization:"granted",consent:"granted",
        idempotencyKey:`mobile-ai-${CryptoJS.lib.WordArray.random(16).toString()}`,
      });
      await load();
      Alert.alert("Analysis recorded","SIMTRACE recorded the analysis with its sources, limitations and governance metadata. It is advisory and cannot independently authorize tracking or access.");
    }catch(error:any){Alert.alert("Analysis not completed",error?.response?.data?.message||error?.message||"The request was denied or failed validation.");}
    finally{setLoading(false);}
  };
  const submitReview=async()=>{
    if(!selectedReview||reviewNotes.trim().length<5)return Alert.alert("Review details required","Select a review item and provide a reason.");
    try{await intelligenceApi.review(selectedReview,decision,reviewNotes.trim());setSelectedReview("");setReviewNotes("");await load();}
    catch(e:any){Alert.alert("Review not recorded",e?.response?.data?.message||e.message);}
  };
  return <ScrollView style={styles.container} contentContainerStyle={styles.content}>
    <Text style={styles.title}>AI & intelligence</Text>
    <Text style={styles.subtitle}>Governed, source-linked analysis. External AI processing is disabled by default.</Text>
    <View style={styles.card}>
      <Text style={styles.heading}>Available capabilities</Text>
      {capabilities.length===0?<Text style={styles.muted}>No capabilities are currently available to this account.</Text>:capabilities.map((item:any)=><TouchableOpacity key={item.id} style={[styles.capability,capability===item.id&&styles.selected]} onPress={()=>setCapability(item.id)}>
        <Text style={styles.item}>{item.label||item.id} · {item.risk}</Text><Text style={styles.muted}>{item.description}</Text><Text style={styles.muted}>Source: {item.source} · Human review: {item.humanReviewRequired?"required":"not required"}</Text>
      </TouchableOpacity>)}
    </View>
    <View style={styles.card}>
      <Text style={styles.heading}>Request an analysis</Text>
      <Text style={styles.muted}>Select a capability above and provide the exact source record ID. The server enforces role, consent, authorization and source scope.</Text>
      <TextInput style={styles.input} value={sourceId} onChangeText={setSourceId} placeholder="Source record ID (24-character ID)" autoCapitalize="none"/>
      <TextInput style={styles.input} value={purpose} onChangeText={setPurpose} placeholder="Purpose: operations, security, recovery, investigation, fraud, compliance" autoCapitalize="none"/>
      <TextInput style={styles.input} value={partnerId} onChangeText={setPartnerId} placeholder="Institution partner ID (if applicable)" autoCapitalize="none"/>
      <TouchableOpacity style={styles.confirm} onPress={()=>setAuthorizationConfirmed(v=>!v)}><Text style={styles.check}>{authorizationConfirmed?"☑":"☐"}</Text><Text style={styles.muted}>I have a valid legal/organizational authorization basis for this request where required.</Text></TouchableOpacity>
      <TouchableOpacity style={styles.confirm} onPress={()=>setConsentConfirmed(v=>!v)}><Text style={styles.check}>{consentConfirmed?"☑":"☐"}</Text><Text style={styles.muted}>Required consent is active and applicable. I understand the backend independently verifies it.</Text></TouchableOpacity>
      <Action title="Run governed analysis" onPress={create}/>
    </View>
    <View style={styles.card}>
      <Text style={styles.heading}>Analysis history</Text>
      {analyses.length===0?<Text style={styles.muted}>No analysis records available.</Text>:analyses.map((item:any)=><View key={String(item._id||item.id)} style={styles.listItem}>
        <Text style={styles.item}>{item.capability} · {item.riskLevel||item.risk}</Text><Text style={styles.muted}>Status: {item.status} · Created: {item.createdAt?new Date(item.createdAt).toLocaleString():"Not recorded"}</Text>
        <Text style={styles.muted}>{item.summary||item.output?.summary||"No summary returned."}</Text>
        {(item.limitations||[]).map((limit:string,i:number)=><Text key={i} style={styles.muted}>Limitation: {limit}</Text>)}
      </View>)}
    </View>
    <View style={styles.card}>
      <Text style={styles.heading}>Human review queue</Text>
      {reviewQueue.length===0?<Text style={styles.muted}>No review items are currently assigned to this account.</Text>:reviewQueue.map((item:any)=><TouchableOpacity key={String(item._id||item.id)} style={[styles.capability,selectedReview===String(item._id||item.id)&&styles.selected]} onPress={()=>setSelectedReview(String(item._id||item.id))}>
        <Text style={styles.item}>{item.capability||"Analysis review"}</Text><Text style={styles.muted}>Requested by: {item.requestedBy||"Restricted"} · Status: {item.status}</Text>
      </TouchableOpacity>)}
      {selectedReview?<><View style={styles.row}>{(["approve","reject","request_changes"] as const).map(v=><TouchableOpacity key={v} onPress={()=>setDecision(v)} style={[styles.role,decision===v&&styles.selected]}><Text style={styles.roleText}>{v.replace("_"," ")}</Text></TouchableOpacity>)}</View><TextInput style={[styles.input,styles.multiline]} value={reviewNotes} onChangeText={setReviewNotes} placeholder="Independent review reason and limitations" multiline/><Action title="Submit human review" onPress={submitReview}/></>:null}
    </View>
    {loading?<ActivityIndicator/>:null}
    <Action title="Refresh AI data" onPress={load}/>
  </ScrollView>;
}
function Action({title,onPress}:{title:string;onPress:()=>void}){return <TouchableOpacity style={styles.button} onPress={onPress}><Text style={styles.buttonText}>{title}</Text></TouchableOpacity>}
const styles=StyleSheet.create({
  container:{flex:1,backgroundColor:"#F4F7FA"},content:{padding:16},title:{fontSize:24,fontWeight:"800",color:"#10243A"},subtitle:{fontSize:12,color:"#64748B",marginTop:4,marginBottom:14},
  card:{backgroundColor:"#FFF",borderRadius:14,padding:14,marginBottom:12,borderWidth:1,borderColor:"#E2E8F0"},heading:{fontSize:16,fontWeight:"800",color:"#10243A",marginBottom:9},
  capability:{padding:10,borderRadius:9,borderWidth:1,borderColor:"#E2E8F0",marginBottom:7},selected:{borderColor:"#0F766E",backgroundColor:"#E6F6F2"},
  item:{fontSize:13,fontWeight:"800",color:"#1E293B"},muted:{fontSize:11,color:"#64748B",lineHeight:17,marginTop:3},
  input:{borderWidth:1,borderColor:"#CBD5E1",borderRadius:9,padding:11,marginTop:9,color:"#10243A"},multiline:{minHeight:90,textAlignVertical:"top"},
  confirm:{flexDirection:"row",alignItems:"center",gap:8,marginTop:10},check:{fontSize:20,color:"#0F766E"},
  button:{backgroundColor:"#0F766E",padding:12,borderRadius:9,alignItems:"center",marginTop:12},buttonText:{color:"#FFF",fontWeight:"800"},
  listItem:{paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#EEF2F6"},row:{flexDirection:"row",gap:7,marginTop:8},role:{borderWidth:1,borderColor:"#CBD5E1",padding:8,borderRadius:20},roleText:{fontSize:10,color:"#334155",textTransform:"capitalize"},
});
