import React, { useState } from "react";
import { ScrollView, View, Text, TouchableOpacity, StyleSheet } from "react-native";

type Section = "Overview" | "Claims" | "Verification" | "Recovery" | "Partners" | "Compliance";

const sections: Section[] = ["Overview", "Claims", "Verification", "Recovery", "Partners", "Compliance"];

export default function InsuranceDashboardScreen() {
  const [section, setSection] = useState<Section>("Overview");
  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <View style={styles.brandRow}>
      <View style={styles.brandIcon}><Text style={styles.brandIconText}>S</Text></View>
      <View><Text style={styles.brand}>SIMTRACE</Text><Text style={styles.brandSub}>INSURANCE OPERATIONS</Text></View>
      <View style={styles.preview}><Text style={styles.previewText}>PREVIEW</Text></View>
    </View>
    <Text style={styles.eyebrow}>INSTITUTIONAL WORKSPACE</Text>
    <Text style={styles.title}>Insurance operations</Text>
    <Text style={styles.subtitle}>Claims coordination, device verification and insurer governance.</Text>
    <View style={styles.warning}>
      <Text style={styles.warningTitle}>Insurer integrations are not connected</Text>
      <Text style={styles.warningBody}>This is a preview companion. No insurer has approved SIMTRACE access and no live policy, claim or settlement data is loaded.</Text>
      <Text style={styles.warningFoot}>GATE F · BLOCKED</Text>
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}>
      {sections.map(item=><TouchableOpacity key={item} onPress={()=>setSection(item)} style={[styles.tab,section===item&&styles.tabActive]}><Text style={[styles.tabText,section===item&&styles.tabTextActive]}>{item}</Text></TouchableOpacity>)}
    </ScrollView>
    {section==="Overview" ? <>
      <View style={styles.metricGrid}>
        {["Connected insurers","Active policies","Claims in progress","Verified devices"].map(label=><View key={label} style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>—</Text><Text style={styles.metricFoot}>No verified operational feed</Text></View>)}
      </View>
      <Card title="Claims workflow" subtitle="Design definition · not active processing">
        {["Claim intake","Insurer assessment","Authorized decision","Verified settlement"].map((item,i)=><View key={item} style={styles.listRow}><Text style={styles.step}>{`0${i+1}`}</Text><Text style={styles.rowTitle}>{item}</Text><Text style={styles.pending}>GATED</Text></View>)}
      </Card>
      <Card title="Release requirements" subtitle="Outstanding external and security dependencies">
        {["Executed insurer agreement","Approved API scope and sandbox","Tenant-isolation certification","Private evidence custody","Authenticated settlement reconciliation"].map(item=><View key={item} style={styles.listRow}><Text style={styles.dot}>•</Text><Text style={styles.rowTitle}>{item}</Text><Text style={styles.pending}>PENDING</Text></View>)}
      </Card>
    </> : section==="Claims" ? <Empty title="Claims queue is not connected" body="No claim records are available in this institutional workspace. A verified insurer API and tenant-scoped claim assignment are required."/> :
    section==="Verification" ? <Card title="Device verification boundaries" subtitle="Authoritative confirmation required">
      {["Resolve canonical SIMTRACE device identity","Validate current ownership and effective-dated association","Confirm policy and insured device with insurer system","Return only approved purpose-limited verification result"].map((item,i)=><View key={item} style={styles.listRow}><Text style={styles.step}>{`0${i+1}`}</Text><Text style={styles.rowTitle}>{item}</Text></View>)}
      <Text style={styles.note}>SIMTRACE registration and user-submitted policy details do not establish insurance coverage.</Text>
    </Card> :
    section==="Recovery" ? <Empty title="Recovery coordination is disabled" body="Claim-purpose disclosures will remain unavailable until the insurer's legal basis, approved fields and receiving roles are verified."/> :
    section==="Partners" ? <Card title="Prospective insurer onboarding" subtitle="These are prospects only, not confirmed partners">
      {["Jubilee Insurance","Britam","CIC Insurance"].map(item=><View key={item} style={styles.listRow}><Text style={styles.rowTitle}>{item}</Text><Text style={styles.pending}>NOT ONBOARDED</Text></View>)}
      <Text style={styles.note}>No API credentials, executed agreements, sandbox access or production approvals have been verified.</Text>
    </Card> :
    <Card title="Compliance and access controls" subtitle="Certification required before activation">
      {["Insurer organization tenancy","Role and maker-checker enforcement","Private evidence storage and audit custody","Purpose limitation and data minimization","Authenticated webhook and settlement reconciliation"].map(item=><View key={item} style={styles.listRow}><Text style={styles.rowTitle}>{item}</Text><Text style={styles.pending}>PENDING</Text></View>)}
    </Card>}
    <Text style={styles.footer}>SIMTRACE · INSURANCE OPERATIONS{"\n"}Preview only · no live insurer integration is claimed</Text>
  </ScrollView>;
}

function Card({title,subtitle,children}:{title:string;subtitle:string;children:React.ReactNode}) {
  return <View style={styles.card}><Text style={styles.cardTitle}>{title}</Text><Text style={styles.cardSubtitle}>{subtitle}</Text>{children}</View>;
}
function Empty({title,body}:{title:string;body:string}) {
  return <View style={styles.empty}><Text style={styles.emptyIcon}>▣</Text><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyBody}>{body}</Text><Text style={styles.note}>Access will appear only after authorization and verified integration.</Text></View>;
}
const styles=StyleSheet.create({
  page:{flex:1,backgroundColor:"#F4F7FA"},content:{padding:16,paddingBottom:34},
  brandRow:{flexDirection:"row",alignItems:"center",marginBottom:24},brandIcon:{width:38,height:38,borderRadius:11,backgroundColor:"#087F78",alignItems:"center",justifyContent:"center",marginRight:10},brandIconText:{color:"#FFF",fontSize:19,fontWeight:"900"},brand:{fontSize:14,fontWeight:"900",letterSpacing:2,color:"#102A43"},brandSub:{fontSize:8,fontWeight:"800",letterSpacing:1.4,color:"#7890A4",marginTop:3},preview:{marginLeft:"auto",backgroundColor:"#FFF4DD",paddingHorizontal:9,paddingVertical:6,borderRadius:20},previewText:{fontSize:8,fontWeight:"900",color:"#95651E",letterSpacing:1},
  eyebrow:{fontSize:9,fontWeight:"900",letterSpacing:1.6,color:"#078B83"},title:{fontSize:25,fontWeight:"900",color:"#142F48",marginTop:7},subtitle:{fontSize:12,color:"#718397",lineHeight:18,marginTop:5,marginBottom:17},
  warning:{padding:14,backgroundColor:"#FFFAEF",borderColor:"#F0DFBD",borderWidth:1,borderRadius:12,marginBottom:16},warningTitle:{fontSize:12,fontWeight:"900",color:"#805B24"},warningBody:{fontSize:10,lineHeight:16,color:"#90794F",marginTop:5},warningFoot:{fontSize:8,fontWeight:"900",letterSpacing:1.2,color:"#A27B3F",marginTop:10},
  tabs:{marginBottom:15,flexGrow:0},tab:{paddingHorizontal:13,paddingVertical:9,borderRadius:20,backgroundColor:"#E9EFF4",marginRight:7},tabActive:{backgroundColor:"#DDF3F0"},tabText:{fontSize:10,fontWeight:"700",color:"#718397"},tabTextActive:{color:"#087E76"},
  metricGrid:{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between"},metric:{width:"48.5%",backgroundColor:"#FFF",borderWidth:1,borderColor:"#E2EAF0",borderRadius:11,padding:12,marginBottom:9},metricLabel:{fontSize:9,color:"#718397",fontWeight:"700"},metricValue:{fontSize:24,fontWeight:"900",color:"#28435C",marginTop:7},metricFoot:{fontSize:8,color:"#9AA8B5",marginTop:2},
  card:{backgroundColor:"#FFF",borderWidth:1,borderColor:"#E2EAF0",borderRadius:12,padding:14,marginBottom:12},cardTitle:{fontSize:14,fontWeight:"900",color:"#1B354D"},cardSubtitle:{fontSize:9,color:"#91A0AE",marginTop:4,marginBottom:10},
  listRow:{flexDirection:"row",alignItems:"center",paddingVertical:11,borderTopWidth:1,borderTopColor:"#EEF2F5",gap:9},step:{width:25,height:25,textAlign:"center",textAlignVertical:"center",overflow:"hidden",borderRadius:7,backgroundColor:"#EDF7F5",color:"#087F78",fontSize:9,fontWeight:"900",paddingTop:6},rowTitle:{flex:1,fontSize:10,color:"#526B80",lineHeight:15},pending:{fontSize:7,fontWeight:"900",color:"#9B7138",letterSpacing:.5},dot:{color:"#0B8981",fontSize:16,width:15,textAlign:"center"},
  note:{fontSize:9,color:"#8B9AA8",lineHeight:15,marginTop:10},empty:{backgroundColor:"#FFF",borderWidth:1,borderColor:"#E2EAF0",borderRadius:12,padding:26,alignItems:"center",marginBottom:12},emptyIcon:{fontSize:27,color:"#168A82"},emptyTitle:{fontSize:13,fontWeight:"900",color:"#28435C",marginTop:10},emptyBody:{fontSize:10,color:"#8293A3",lineHeight:16,textAlign:"center",marginTop:7},footer:{fontSize:8,fontWeight:"800",letterSpacing:1,color:"#92A0AD",lineHeight:15,textAlign:"center",marginTop:10}
});
