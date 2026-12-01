import React,{useCallback,useEffect,useState} from "react";
import {View,Text,ScrollView,TouchableOpacity,StyleSheet,ActivityIndicator,Alert} from "react-native";
import {institutionalApi} from "../../api/institutional";

export default function InstitutionalScreen({navigation}:any){
  const [dashboard,setDashboard]=useState<any>(null);
  const [partners,setPartners]=useState<any[]>([]);
  const [authorizations,setAuthorizations]=useState<any[]>([]);
  const [disclosures,setDisclosures]=useState<any[]>([]);
  const [requests,setRequests]=useState<any[]>([]);
  const [privacy,setPrivacy]=useState<any[]>([]);
  const [invitations,setInvitations]=useState<any[]>([]);
  const [loading,setLoading]=useState(false);
  const load=useCallback(async()=>{
    setLoading(true);
    try{
      const results=await Promise.allSettled([
        institutionalApi.getDashboard(),institutionalApi.getPartners(),institutionalApi.getAuthorizations(),
        institutionalApi.getDisclosures(),institutionalApi.getRequests(),institutionalApi.getPrivacyRequests(),
        institutionalApi.getMyStaffInvitations(),
      ]);
      const value=(i:number)=>results[i].status==="fulfilled"?results[i].value:null;
      setDashboard(value(0));setPartners(value(1)||[]);setAuthorizations(value(2)||[]);
      setDisclosures(value(3)||[]);setRequests(value(4)||[]);setPrivacy(value(5)||[]);setInvitations(value(6)||[]);
      const errors=results.filter(r=>r.status==="rejected");
      if(errors.length)Alert.alert("Partial institutional data","Some institutional resources are unavailable for this account or role.");
    }catch(error:any){Alert.alert("Institutional access unavailable",error?.message||"Unable to load institutional data.");}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{load();},[load]);
  const accept=async(id:string)=>{
    try{await institutionalApi.acceptStaffInvitation(id);await load();Alert.alert("Invitation accepted","Your institutional membership is now subject to its assigned role and permissions.");}
    catch(e:any){Alert.alert("Could not accept invitation",e?.response?.data?.message||e.message);}
  };
  return <ScrollView style={styles.container} contentContainerStyle={styles.content}>
    <Text style={styles.title}>Institutional access</Text>
    <Text style={styles.subtitle}>Verified partner relationships, legal authority, access requests and disclosures.</Text>
    <TouchableOpacity style={styles.insuranceButton} onPress={()=>navigation.navigate("InsuranceOperations")}>
      <Text style={styles.insuranceButtonText}>Open Insurance Operations Preview →</Text>
    </TouchableOpacity>
    {dashboard?<View style={styles.card}><Text style={styles.heading}>Institutional overview</Text><Text style={styles.muted}>The dashboard is sourced from your authenticated institutional membership and permissions.</Text><Text style={styles.item}>Partners: {dashboard.partnerCount??partners.length}</Text><Text style={styles.item}>Open requests: {dashboard.openRequests??requests.length}</Text></View>:null}
    <View style={styles.card}>
      <Text style={styles.heading}>My staff invitations</Text>
      {invitations.length===0?<Text style={styles.muted}>No pending staff invitations.</Text>:invitations.map((item:any)=><View key={String(item._id||item.id)} style={styles.listItem}>
        <Text style={styles.item}>{item.partnerName||item.partnerId?.legalName||item.partnerId?.displayName||"Institution"}</Text><Text style={styles.muted}>Role: {item.role} · Status: {item.status}</Text>
        <TouchableOpacity style={styles.button} onPress={()=>accept(String(item._id||item.id))}><Text style={styles.buttonText}>Accept invitation</Text></TouchableOpacity>
      </View>)}
    </View>
    <Section title="Institutional partners" items={partners} empty="No partner memberships are available for this account." render={(item:any)=><><Text style={styles.item}>{item.legalName||item.displayName||item.name||"Institution"}</Text><Text style={styles.muted}>Status: {item.status} · Verification: {item.verificationStatus}</Text></>}/>
    <Section title="My access authorizations" items={authorizations} empty="No active or historical authorizations." render={(item:any)=><><Text style={styles.item}>{item.purpose||item.authorizationType||"Authorization"}</Text><Text style={styles.muted}>Status: {item.status} · Expires: {item.expiresAt?new Date(item.expiresAt).toLocaleDateString():"Not recorded"}</Text></>}/>
    <Section title="My disclosure history" items={disclosures} empty="No disclosures recorded." render={(item:any)=><><Text style={styles.item}>{item.purpose||item.resourceType||"Disclosure"}</Text><Text style={styles.muted}>Created: {item.createdAt?new Date(item.createdAt).toLocaleString():"Not recorded"}</Text></>}/>
    <Section title="Access requests" items={requests} empty="No institutional access requests." render={(item:any)=><><Text style={styles.item}>{item.requestRef||item.requestType||"Access request"}</Text><Text style={styles.muted}>Status: {item.status} · Requested: {item.createdAt?new Date(item.createdAt).toLocaleDateString():"Not recorded"}</Text></>}/>
    <Section title="Privacy requests" items={privacy} empty="No privacy requests." render={(item:any)=><><Text style={styles.item}>{item.requestType||item.type||"Privacy request"}</Text><Text style={styles.muted}>Status: {item.status}</Text></>}/>
    {loading?<ActivityIndicator/>:null}
    <TouchableOpacity style={styles.button} onPress={load}><Text style={styles.buttonText}>Refresh institutional data</Text></TouchableOpacity>
  </ScrollView>;
}
function Section({title,items,empty,render}:{title:string;items:any[];empty:string;render:(item:any)=>any}){
  return <View style={styles.card}><Text style={styles.heading}>{title}</Text>{items.length===0?<Text style={styles.muted}>{empty}</Text>:items.map((item,i)=><View key={String(item._id||item.id||i)} style={styles.listItem}>{render(item)}</View>)}</View>;
}
const styles=StyleSheet.create({
  container:{flex:1,backgroundColor:"#F4F7FA"},content:{padding:16},title:{fontSize:24,fontWeight:"800",color:"#10243A"},subtitle:{fontSize:12,color:"#64748B",marginTop:4,marginBottom:14},
  card:{backgroundColor:"#FFF",borderRadius:14,padding:14,marginBottom:12,borderWidth:1,borderColor:"#E2E8F0"},heading:{fontSize:16,fontWeight:"800",color:"#10243A",marginBottom:9},
  listItem:{paddingVertical:9,borderBottomWidth:1,borderBottomColor:"#EEF2F6"},item:{fontSize:13,fontWeight:"700",color:"#1E293B"},muted:{fontSize:11,color:"#64748B",lineHeight:17,marginTop:3},
  button:{backgroundColor:"#0F766E",padding:11,borderRadius:9,alignItems:"center",marginTop:8},buttonText:{color:"#FFF",fontWeight:"800",fontSize:12},
  insuranceButton:{backgroundColor:"#E6F4F2",borderWidth:1,borderColor:"#B9E0DB",padding:12,borderRadius:10,alignItems:"center",marginBottom:14},insuranceButtonText:{color:"#087E76",fontWeight:"900",fontSize:11},
});
