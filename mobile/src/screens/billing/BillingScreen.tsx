import React,{useCallback,useEffect,useState} from "react";
import {ActivityIndicator,Alert,RefreshControl,SafeAreaView,ScrollView,StyleSheet,Text,TextInput,TouchableOpacity,View,Linking} from "react-native";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import CryptoJS from "crypto-js";
import {commercialApi,CommercialInvoice,CommercialPayment,CommercialCreditNote} from "../../api/commercial";
import {colors} from "../../theme/colors";

const money=(minor:string|number,currency:string)=>{
  const value=Number(minor);
  if(!Number.isFinite(value))return `${currency} —`;
  return `${currency} ${(value/100).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
};
async function sharePdf(buffer:ArrayBuffer,filename:string){
  const bytes=new Uint8Array(buffer);
  const wordArray=CryptoJS.lib.WordArray.create(bytes as any);
  const base64=CryptoJS.enc.Base64.stringify(wordArray);
  const uri=`${FileSystem.documentDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri,base64,{encoding:FileSystem.EncodingType.Base64});
  if(await Sharing.isAvailableAsync())await Sharing.shareAsync(uri,{mimeType:"application/pdf",dialogTitle:"SIMTRACE financial document"});
  else Alert.alert("PDF saved","The PDF was saved in the app's private document directory.");
}

export default function BillingScreen({navigation}:any){
  const [invoices,setInvoices]=useState<CommercialInvoice[]>([]);
  const [payments,setPayments]=useState<CommercialPayment[]>([]);
  const [creditNotes,setCreditNotes]=useState<CommercialCreditNote[]>([]);
  const [subscription,setSubscription]=useState<any>(null);
  const [loading,setLoading]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [busyInvoice,setBusyInvoice]=useState<string|null>(null);
  const [busyDocument,setBusyDocument]=useState<string|null>(null);
  const [provider,setProvider]=useState<"sandbox"|"mpesa"|"stripe">("sandbox");
  const [phone,setPhone]=useState("");
  const [error,setError]=useState<string|null>(null);

  const load=useCallback(async()=>{
    setError(null);
    try{
      const [s,i,p,c]=await Promise.all([
        commercialApi.getSubscription(),commercialApi.getInvoices(),commercialApi.getPayments(),commercialApi.getCreditNotes(),
      ]);
      setSubscription(s);setInvoices(Array.isArray(i)?i:[]);setPayments(Array.isArray(p)?p:[]);setCreditNotes(Array.isArray(c)?c:[]);
    }catch(e:any){setError(e?.response?.data?.message||e?.message||"Unable to load billing information.");}
  },[]);
  useEffect(()=>{load().finally(()=>setLoading(false));},[load]);
  const refresh=async()=>{setRefreshing(true);try{await load();}finally{setRefreshing(false);}};
  const checkout=async(invoice:CommercialInvoice)=>{
    if(provider==="mpesa"&&!/^(\+?254|0)[17]\d{8}$/.test(phone.trim()))return Alert.alert("M-Pesa phone required","Enter a valid Kenyan mobile number, e.g. 0712345678.");
    setBusyInvoice(invoice.id);
    try{
      const key=`mobile-${invoice.id}-${CryptoJS.lib.WordArray.random(12).toString()}`;
      const result=await commercialApi.createCheckout(invoice.id,key,provider,provider==="mpesa"?phone.trim():undefined);
      if(provider==="stripe"&&result?.checkoutUrl){
        await Linking.openURL(result.checkoutUrl);
        Alert.alert("Secure checkout opened","Complete payment with the card processor. Return here and refresh the payment status.");
      }else if(provider==="mpesa"){
        Alert.alert("M-Pesa request submitted","If the provider accepted the request, check the phone for an STK prompt. SIMTRACE will not activate the subscription until provider confirmation is verified.");
      }else{
        Alert.alert("Sandbox attempt created","No real money was collected. Sandbox attempts do not activate paid subscription entitlements.");
      }
      await load();
    }catch(e:any){Alert.alert("Payment not initiated",e?.response?.data?.message||e?.message||"The payment request could not be created.");}
    finally{setBusyInvoice(null);}
  };
  const refreshPayment=async(payment:CommercialPayment)=>{
    setBusyInvoice(payment.invoice_id||payment.id);
    try{await commercialApi.refreshPayment(payment.id);await load();Alert.alert("Payment status refreshed","The status shown is based on an authenticated provider enquiry or verified callback.");}
    catch(e:any){Alert.alert("Status refresh unavailable",e?.response?.data?.message||e.message);}
    finally{setBusyInvoice(null);}
  };
  const downloadInvoice=async(invoice:CommercialInvoice)=>{
    setBusyDocument(invoice.id);
    try{const pdf=await commercialApi.getInvoicePdf(invoice.id);await sharePdf(pdf,`${invoice.invoice_number.replace(/[^A-Za-z0-9_-]/g,"_")}.pdf`);}
    catch(e:any){Alert.alert("Invoice PDF unavailable",e?.response?.data?.message||e.message||"The private invoice PDF could not be retrieved.");}
    finally{setBusyDocument(null);}
  };
  const downloadCreditNote=async(note:CommercialCreditNote)=>{
    setBusyDocument(note.id);
    try{const pdf=await commercialApi.getCreditNotePdf(note.id);await sharePdf(pdf,`${note.credit_note_number.replace(/[^A-Za-z0-9_-]/g,"_")}.pdf`);}
    catch(e:any){Alert.alert("Credit note PDF unavailable",e?.response?.data?.message||e.message||"The private credit-note PDF could not be retrieved.");}
    finally{setBusyDocument(null);}
  };

  if(loading)return <SafeAreaView style={styles.center}><ActivityIndicator size="large" color={colors.primary.main}/><Text style={styles.muted}>Loading billing…</Text></SafeAreaView>;
  return <SafeAreaView style={styles.container}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh}/>}>
      <View style={styles.header}><TouchableOpacity onPress={()=>navigation.goBack()}><Text style={styles.back}>‹ Back</Text></TouchableOpacity><Text style={styles.title}>Billing & subscription</Text><Text style={styles.subtitle}>Your account's authoritative billing records</Text></View>
      {error?<View style={styles.error}><Text style={styles.errorText}>{error}</Text><TouchableOpacity onPress={refresh}><Text style={styles.retry}>Try again</Text></TouchableOpacity></View>:null}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Current subscription</Text>
        {subscription?<><Text style={styles.planName}>{subscription.plan_name||subscription.plan?.name||subscription.planCode||"Subscription"}</Text><Text style={styles.detail}>Status: {subscription.status||"Not available"}</Text><Text style={styles.detail}>Billing interval: {subscription.billing_interval||subscription.billingInterval||"—"}</Text><Text style={styles.detail}>Plan version: {subscription.plan_version_number||"Legacy / not version-pinned"}</Text><Text style={styles.detail}>Period ends: {subscription.current_period_end?new Date(subscription.current_period_end).toLocaleDateString():"—"}</Text></>:<Text style={styles.muted}>No active subscription record was returned for this account.</Text>}
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Payment method</Text>
        <View style={styles.providers}>{(["sandbox","mpesa","stripe"] as const).map(v=><TouchableOpacity key={v} onPress={()=>setProvider(v)} style={[styles.provider,provider===v&&styles.providerActive]}><Text style={[styles.providerText,provider===v&&styles.providerTextActive]}>{v==="mpesa"?"M-Pesa":v==="stripe"?"Card":"Sandbox"}</Text></TouchableOpacity>)}</View>
        {provider==="mpesa"?<TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="M-Pesa phone e.g. 0712345678" keyboardType="phone-pad"/>:null}
        <Text style={styles.notice}>Live providers are controlled by backend approval and the global release gate. Selecting a provider does not enable live payments. Sandbox never collects real money.</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Invoices</Text>
        {invoices.length===0?<Text style={styles.muted}>No invoices found.</Text>:invoices.map(invoice=>{
          const due=Number(invoice.total_minor)-Number(invoice.amount_paid_minor||0)-Number(invoice.credited_minor||0);
          const payable=due>0&&["issued","partially_paid","overdue"].includes(invoice.status);
          return <View key={invoice.id} style={styles.row}><View style={styles.grow}>
            <Text style={styles.rowTitle}>{invoice.invoice_number}</Text><Text style={styles.detail}>{invoice.status} · {money(invoice.total_minor,invoice.currency)}</Text><Text style={styles.muted}>Balance: {money(due,invoice.currency)}</Text>
            <TouchableOpacity onPress={()=>downloadInvoice(invoice)} disabled={busyDocument===invoice.id} style={styles.link}><Text style={styles.linkText}>{busyDocument===invoice.id?"Preparing PDF…":"Download invoice PDF"}</Text></TouchableOpacity>
          </View>{payable?<TouchableOpacity disabled={busyInvoice===invoice.id} style={styles.payButton} onPress={()=>checkout(invoice)}><Text style={styles.payText}>{busyInvoice===invoice.id?"Please wait…":provider==="sandbox"?"Sandbox pay":provider==="mpesa"?"Pay with M-Pesa":"Pay by card"}</Text></TouchableOpacity>:null}</View>;
        })}
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Credit notes</Text>
        {creditNotes.length===0?<Text style={styles.muted}>No credit notes found.</Text>:creditNotes.map(note=><View key={note.id} style={styles.row}><View style={styles.grow}>
          <Text style={styles.rowTitle}>{note.credit_note_number}</Text><Text style={styles.detail}>Invoice {note.invoice_number} · {money(note.amount_minor,note.currency)}</Text><Text style={styles.muted}>{note.reason}</Text>
          <TouchableOpacity onPress={()=>downloadCreditNote(note)} disabled={busyDocument===note.id} style={styles.link}><Text style={styles.linkText}>{busyDocument===note.id?"Preparing PDF…":"Download credit note PDF"}</Text></TouchableOpacity>
        </View></View>)}
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Payment attempts</Text>
        {payments.length===0?<Text style={styles.muted}>No payment attempts found.</Text>:payments.map(payment=><View key={payment.id} style={styles.row}>
          <View style={styles.grow}><Text style={styles.rowTitle}>{payment.provider.toUpperCase()} · {money(payment.amount_minor,payment.currency)}</Text><Text style={styles.detail}>{payment.status}</Text><Text style={styles.muted}>{payment.provider_reference||payment.created_at||payment.id}</Text>
            {["initiated","pending","failed"].includes(payment.status)?<TouchableOpacity disabled={busyInvoice===payment.id} style={styles.link} onPress={()=>refreshPayment(payment)}><Text style={styles.linkText}>Refresh provider status</Text></TouchableOpacity>:null}
          </View>
        </View>)}
      </View>
    </ScrollView>
  </SafeAreaView>;
}
const styles=StyleSheet.create({
  container:{flex:1,backgroundColor:"#F4F7FB"},content:{padding:18,paddingBottom:36},center:{flex:1,alignItems:"center",justifyContent:"center",backgroundColor:"#F4F7FB"},
  header:{marginBottom:18},back:{color:"#087F8C",fontWeight:"700",marginBottom:12,fontSize:16},title:{color:"#10243A",fontSize:25,fontWeight:"800"},subtitle:{color:"#65758A",marginTop:5},
  card:{backgroundColor:"#FFF",borderRadius:16,padding:16,marginBottom:14,borderWidth:1,borderColor:"#E4EAF1"},sectionTitle:{color:"#10243A",fontWeight:"800",fontSize:17,marginBottom:12},
  planName:{color:"#087F8C",fontSize:20,fontWeight:"800",marginBottom:8},detail:{color:"#526277",marginTop:4},muted:{color:"#7A8797",marginTop:6,fontSize:12},
  row:{flexDirection:"row",alignItems:"center",paddingVertical:12,borderTopWidth:1,borderTopColor:"#EDF1F5"},grow:{flex:1,paddingRight:8},rowTitle:{color:"#10243A",fontWeight:"700"},
  payButton:{backgroundColor:"#087F8C",paddingHorizontal:12,paddingVertical:10,borderRadius:9},payText:{color:"#FFF",fontWeight:"700",fontSize:11},
  providers:{flexDirection:"row",gap:8},provider:{padding:10,borderWidth:1,borderColor:"#CBD5E1",borderRadius:10},providerActive:{backgroundColor:"#087F8C",borderColor:"#087F8C"},providerText:{color:"#334155",fontSize:12,fontWeight:"700"},providerTextActive:{color:"#FFF"},
  input:{borderWidth:1,borderColor:"#CBD5E1",borderRadius:9,padding:11,marginTop:10,color:"#10243A"},
  notice:{color:"#8A5A12",backgroundColor:"#FFF7E8",padding:10,borderRadius:8,marginTop:10,fontSize:11,lineHeight:16},
  link:{marginTop:7},linkText:{color:"#087F8C",fontWeight:"800",fontSize:12},
  error:{backgroundColor:"#FFF0F0",borderColor:"#F2CACA",borderWidth:1,borderRadius:12,padding:14,marginBottom:14},errorText:{color:"#9B2929"},retry:{color:"#087F8C",fontWeight:"800",marginTop:8},
});
