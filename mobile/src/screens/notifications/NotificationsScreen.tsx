import React,{useCallback,useEffect,useState} from "react";
import {View,Text,ScrollView,TouchableOpacity,StyleSheet,ActivityIndicator,Alert} from "react-native";
import {notificationsApi} from "../../api/notifications";

export default function NotificationsScreen(){
  const [alerts,setAlerts]=useState<any[]>([]);
  const [loading,setLoading]=useState(false);
  const load=useCallback(async()=>{
    setLoading(true);
    try{const data=await notificationsApi.getAlerts();setAlerts(data?.items||[]);}
    catch(e:any){Alert.alert("Notifications unavailable",e?.response?.data?.message||e.message);}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{load();},[load]);
  const markRead=async(id:string)=>{try{await notificationsApi.markRead(id);await load();}catch(e:any){Alert.alert("Unable to mark read",e.message);}};
  const acknowledge=async(id:string)=>{try{await notificationsApi.acknowledge(id);await load();}catch(e:any){Alert.alert("Unable to acknowledge",e?.response?.data?.message||e.message);}};
  const markAll=async()=>{try{await notificationsApi.markAllRead();await load();}catch(e:any){Alert.alert("Unable to mark all read",e.message);}};
  return <ScrollView style={styles.container} contentContainerStyle={styles.content}>
    <View style={styles.header}><Text style={styles.title}>Notifications</Text><TouchableOpacity onPress={markAll}><Text style={styles.action}>Mark all read</Text></TouchableOpacity></View>
    {loading?<ActivityIndicator/>:alerts.length===0?<Text style={styles.muted}>No notifications have been recorded.</Text>:alerts.map(item=><View key={String(item._id||item.id)} style={[styles.card,!item.read&&styles.unread]}>
      <Text style={styles.itemTitle}>{item.title||"SIMTRACE notification"}</Text>
      <Text style={styles.message}>{item.message||item.narrative||"Open SIMTRACE to review this notification."}</Text>
      <Text style={styles.meta}>{String(item.priority||"info").toUpperCase()} · {item.createdAt?new Date(item.createdAt).toLocaleString():""}</Text>
      <View style={styles.row}>{!item.read?<TouchableOpacity onPress={()=>markRead(String(item._id||item.id))} style={styles.button}><Text style={styles.buttonText}>Mark read</Text></TouchableOpacity>:null}
        {item.requiresAcknowledgement&&!item.acknowledgedAt?<TouchableOpacity onPress={()=>acknowledge(String(item._id||item.id))} style={styles.button}><Text style={styles.buttonText}>Acknowledge</Text></TouchableOpacity>:null}
      </View>
    </View>)}
    <TouchableOpacity style={styles.refresh} onPress={load}><Text style={styles.action}>Refresh notifications</Text></TouchableOpacity>
  </ScrollView>;
}
const styles=StyleSheet.create({
  container:{flex:1,backgroundColor:"#F4F7FA"},content:{padding:16},header:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:14},title:{fontSize:24,fontWeight:"800",color:"#10243A"},
  card:{backgroundColor:"#FFF",borderRadius:12,padding:14,marginBottom:10,borderWidth:1,borderColor:"#E2E8F0"},unread:{borderColor:"#0F766E"},itemTitle:{fontSize:14,fontWeight:"800",color:"#10243A"},message:{fontSize:12,color:"#475569",lineHeight:18,marginTop:6},meta:{fontSize:10,color:"#64748B",marginTop:8},muted:{fontSize:12,color:"#64748B"},
  row:{flexDirection:"row",gap:8,marginTop:10},button:{backgroundColor:"#0F766E",paddingVertical:8,paddingHorizontal:12,borderRadius:8},buttonText:{color:"#FFF",fontSize:11,fontWeight:"800"},action:{color:"#0F766E",fontSize:12,fontWeight:"800"},refresh:{alignItems:"center",padding:12},
});
