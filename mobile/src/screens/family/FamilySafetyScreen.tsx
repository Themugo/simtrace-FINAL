import React,{useCallback,useEffect,useState} from "react";
import {View,Text,TextInput,TouchableOpacity,ScrollView,StyleSheet,Alert,ActivityIndicator} from "react-native";
import {familyApi} from "../../api/family";

export default function FamilySafetyScreen(){
  const [families,setFamilies]=useState<any[]>([]);
  const [pending,setPending]=useState<any[]>([]);
  const [familyId,setFamilyId]=useState("");
  const [members,setMembers]=useState<any[]>([]);
  const [checkIns,setCheckIns]=useState<any[]>([]);
  const [name,setName]=useState("");
  const [inviteeEmail,setInviteeEmail]=useState("");
  const [capacity,setCapacity]=useState<any>(null);
  const [purpose,setPurpose]=useState("Family safety and agreed check-in notifications.");
  const [role,setRole]=useState<"guardian"|"dependent"|"adult_member"|"trusted_contact">("adult_member");
  const [subject,setSubject]=useState("");
  const [checkTitle,setCheckTitle]=useState("Safety check-in");
  const [expectedAt,setExpectedAt]=useState("");
  const [loading,setLoading]=useState(false);

  const load=useCallback(async()=>{
    setLoading(true);
    try{
      const [familyRows,pendingRows,capacityData]=await Promise.all([familyApi.getFamilies(),familyApi.getPendingInvitations(),familyApi.getRelationshipCapacity()]);
      setFamilies(familyRows);setPending(pendingRows);setCapacity(capacityData);
      const selected=familyRows.find((f:any)=>String(f._id)===familyId)||familyRows[0];
      if(selected){
        const id=String(selected._id);setFamilyId(id);
        const [memberRows,checkInRows]=await Promise.all([familyApi.getMembers(id),familyApi.getCheckIns(id)]);
        setMembers(memberRows);setCheckIns(checkInRows);
      }
    }catch(error:any){Alert.alert("Family safety unavailable",error?.response?.data?.message||error?.message||"Unable to load family data.");}
    finally{setLoading(false);}
  },[familyId]);
  useEffect(()=>{load();},[]);

  const createFamily=async()=>{
    if(name.trim().length<2)return Alert.alert("Family name required","Enter at least two characters.");
    try{await familyApi.createFamily(name.trim());setName("");await load();}
    catch(e:any){Alert.alert("Could not create family",e?.response?.data?.message||e.message);}
  };
  const respond=async(id:string,decision:"accept"|"reject")=>{
    try{await familyApi.respond(id,decision);await load();}
    catch(e:any){Alert.alert("Invitation update failed",e?.response?.data?.message||e.message);}
  };
  const sendInvite=async()=>{
    if(!familyId)return;
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteeEmail.trim()))return Alert.alert("Registered account email required","Enter the email address associated with the person's SIMTRACE account.");
    if(purpose.trim().length<10)return Alert.alert("Purpose required","Explain the reason for this family relationship.");
    try{
      await familyApi.invite(familyId,{inviteeEmail:inviteeEmail.trim().toLowerCase(),role,purpose:purpose.trim(),permissions:["receive_safety_alerts","receive_checkin_alerts"]});
      setInviteeEmail("");await load();Alert.alert("Invitation sent","The invitee must sign in and explicitly accept. Guardian/dependent roles may require safeguarding review.");
    }catch(e:any){Alert.alert("Invitation not sent",e?.response?.data?.message||e.message);}
  };
  const scheduleCheckIn=async()=>{
    if(!familyId||!subject)return Alert.alert("Select a member","Choose a member with active check-in consent.");
    const date=new Date(expectedAt);
    if(Number.isNaN(date.getTime())||date.getTime()<=Date.now())return Alert.alert("Future time required","Enter a future time in ISO format, e.g. 2026-12-01T18:30:00.000Z.");
    try{await familyApi.createCheckIn(familyId,{subjectUserId:subject,title:checkTitle,expectedAt:date.toISOString(),gracePeriodMinutes:15,escalationAfterMinutes:30});await load();Alert.alert("Check-in scheduled","Notifications will be sent according to active family consent and permissions.");}
    catch(e:any){Alert.alert("Check-in not scheduled",e?.response?.data?.message||e.message);}
  };

  return <ScrollView style={styles.container} contentContainerStyle={styles.content}>
    <Text style={styles.title}>Family & Guardians</Text>
    <Text style={styles.subtitle}>Manage trusted relationships, permissions and check-ins from your Personal Account.</Text>
    {capacity?<View style={styles.capacityRow}>
      <View style={styles.capacityCard}><Text style={styles.capacityLabel}>Guardians for you</Text><Text style={styles.capacityValue}>{capacity.guardians.active} / 2</Text><Text style={styles.muted}>{capacity.guardians.remaining} active slot(s) left</Text></View>
      <View style={styles.capacityCard}><Text style={styles.capacityLabel}>Dependants you guard</Text><Text style={styles.capacityValue}>{capacity.dependants.active} / 2</Text><Text style={styles.muted}>{capacity.dependants.remaining} active slot(s) left</Text></View>
    </View>:null}

    <View style={styles.card}>
      <Text style={styles.heading}>Create a family</Text>
      <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Family name"/>
      <Action title="Create family" onPress={createFamily}/>
    </View>

    <View style={styles.card}>
      <Text style={styles.heading}>Pending invitations</Text>
      {pending.length===0?<Text style={styles.muted}>No pending invitations.</Text>:pending.map((item:any)=><View key={String(item._id)} style={styles.listItem}>
        <Text style={styles.itemTitle}>{item.role} invitation</Text><Text style={styles.muted}>Purpose: {item.purpose}</Text>
        <View style={styles.row}><Action title="Accept" onPress={()=>respond(String(item._id),"accept")}/><Action title="Decline" danger onPress={()=>respond(String(item._id),"reject")}/></View>
      </View>)}
    </View>

    <View style={styles.card}>
      <Text style={styles.heading}>Your families</Text>
      {families.length===0?<Text style={styles.muted}>No family memberships yet.</Text>:families.map((item:any)=><TouchableOpacity key={String(item._id)} style={[styles.familyItem,familyId===String(item._id)&&styles.familySelected]} onPress={async()=>{setFamilyId(String(item._id));const [m,c]=await Promise.all([familyApi.getMembers(String(item._id)),familyApi.getCheckIns(String(item._id))]);setMembers(m);setCheckIns(c);}}>
        <Text style={styles.itemTitle}>{item.name||"Family"}</Text><Text style={styles.muted}>{familyId===String(item._id)?"Selected":"Tap to view members"}</Text>
      </TouchableOpacity>)}
    </View>

    {familyId?<>
      <View style={styles.card}>
        <Text style={styles.heading}>Members</Text>
        {members.length===0?<Text style={styles.muted}>No member records available.</Text>:members.map((m:any)=><View key={m.id} style={styles.listItem}>
          <Text style={styles.itemTitle}>{m.name} · {m.role}</Text><Text style={styles.muted}>Membership: {m.status} · Consent: {m.consentStatus}</Text>
          <Text style={styles.muted}>Permissions: {(m.permissions||[]).join(", ")||"None active"}</Text>
        </View>)}
      </View>
      <View style={styles.card}>
        <Text style={styles.heading}>Invite someone you trust</Text>
        <Text style={styles.muted}>Use the email address associated with their SIMTRACE account. They must sign in and accept.
        </Text>
        <TextInput style={styles.input} value={inviteeEmail} onChangeText={setInviteeEmail} placeholder="Registered account email" autoCapitalize="none" keyboardType="email-address" autoComplete="email"/>
        <View style={styles.row}>{(["adult_member","guardian","dependent","trusted_contact"] as const).map(v=><TouchableOpacity key={v} onPress={()=>setRole(v)} style={[styles.role,role===v&&styles.roleSelected]}><Text style={[styles.roleText,role===v&&styles.roleTextSelected]}>{v.replace("_"," ")}</Text></TouchableOpacity>)}</View>
        <TextInput style={styles.input} value={purpose} onChangeText={setPurpose} placeholder="Purpose of the relationship"/>
        <Action title="Send invitation" onPress={sendInvite}/>
        <Text style={styles.muted}>Invitations require explicit acceptance. Guardian/dependent relationships can remain pending review and do not activate permissions until approved.</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.heading}>Schedule a check-in</Text>
        <Text style={styles.muted}>Choose a family member who has granted active check-in permissions:</Text>
        <View style={styles.row}>{members.filter((m:any)=>m.status==="active"&&(m.permissions||[]).includes("receive_checkin_alerts")).map((m:any)=><TouchableOpacity key={m.id} onPress={()=>setSubject(String(m.userId))} style={[styles.role,subject===String(m.userId)&&styles.roleSelected]}><Text style={[styles.roleText,subject===String(m.userId)&&styles.roleTextSelected]}>{m.name}</Text></TouchableOpacity>)}</View>
        <TextInput style={styles.input} value={checkTitle} onChangeText={setCheckTitle} placeholder="Check-in title"/>
        <TextInput style={styles.input} value={expectedAt} onChangeText={setExpectedAt} placeholder="Future ISO date/time, e.g. 2026-12-01T18:30:00.000Z"/>
        <Action title="Schedule check-in" onPress={scheduleCheckIn}/>
      </View>
      <View style={styles.card}>
        <Text style={styles.heading}>Check-in history</Text>
        {checkIns.length===0?<Text style={styles.muted}>No check-ins recorded.</Text>:checkIns.map((c:any)=><View key={String(c._id)} style={styles.listItem}>
          <Text style={styles.itemTitle}>{c.title}</Text><Text style={styles.muted}>Expected: {new Date(c.expectedAt).toLocaleString()} · Status: {c.status}</Text>
          {c.subjectUserId?<Action title="Confirm check-in" onPress={async()=>{try{await familyApi.confirmCheckIn(String(c._id));await load();}catch(e:any){Alert.alert("Unable to confirm",e.message);}}}/>:null}
        </View>)}
      </View>
    </>:null}
    {loading?<ActivityIndicator/>:null}
    <Action title="Refresh family data" onPress={load}/>
  </ScrollView>;
}
function Action({title,onPress,danger}:{title:string;onPress:()=>void;danger?:boolean}){return <TouchableOpacity onPress={onPress} style={[styles.button,danger&&styles.danger]}><Text style={styles.buttonText}>{title}</Text></TouchableOpacity>}
const styles=StyleSheet.create({
  container:{flex:1,backgroundColor:"#F4F7FA"},content:{padding:16},title:{fontSize:24,fontWeight:"800",color:"#10243A"},subtitle:{fontSize:12,color:"#64748B",marginTop:4,marginBottom:14},
  card:{backgroundColor:"#FFF",borderRadius:14,padding:14,marginBottom:12,borderWidth:1,borderColor:"#E2E8F0"},heading:{fontSize:16,fontWeight:"800",color:"#10243A",marginBottom:10},
  input:{borderWidth:1,borderColor:"#CBD5E1",borderRadius:9,padding:11,marginBottom:9,color:"#10243A",backgroundColor:"#FFF"},
  button:{backgroundColor:"#0F766E",borderRadius:9,padding:12,alignItems:"center",marginVertical:4},danger:{backgroundColor:"#B42318"},buttonText:{color:"#FFF",fontWeight:"800",fontSize:12},
  muted:{fontSize:11,color:"#64748B",lineHeight:17,marginTop:4},itemTitle:{fontSize:13,fontWeight:"800",color:"#1E293B"},listItem:{paddingVertical:9,borderBottomWidth:1,borderBottomColor:"#EEF2F6"},
  row:{flexDirection:"row",flexWrap:"wrap",gap:7,marginVertical:6},familyItem:{padding:10,borderRadius:9,borderWidth:1,borderColor:"#E2E8F0",marginVertical:4},familySelected:{borderColor:"#0F766E",backgroundColor:"#E7F7F3"},
  capacityRow:{flexDirection:"row",gap:8,marginBottom:12},capacityCard:{flex:1,backgroundColor:"#FFFFFF",borderRadius:12,borderWidth:1,borderColor:"#DCE5EE",padding:12},capacityLabel:{fontSize:11,fontWeight:"700",color:"#475569"},capacityValue:{fontSize:23,fontWeight:"800",color:"#10243A",marginTop:4},
  role:{borderWidth:1,borderColor:"#CBD5E1",padding:8,borderRadius:20},roleSelected:{backgroundColor:"#0F766E",borderColor:"#0F766E"},roleText:{fontSize:10,color:"#334155",textTransform:"capitalize"},roleTextSelected:{color:"#FFF"},
});
