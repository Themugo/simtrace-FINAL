import { User } from "../../db/index.js";

export type ProviderResult = { status: "accepted" | "unconfigured" | "failed"; providerId?: string; reason?: string };
const timeout = (ms = 10000) => AbortSignal.timeout(ms);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "\'": "&#39;" }[char] || char));

export async function sendEmail(userId: string, subject: string, textContent: string): Promise<ProviderResult> {
  const [user] = await User.find({ _id: userId }).select("email emailVerified").limit(1);
  if (!user?.email || !user.emailVerified) return { status: "unconfigured", reason: "verified_email_unavailable" };
  const key = process.env.BREVO_API_KEY; const sender = process.env.NOTIFICATION_EMAIL_FROM;
  if (!key || !sender) return { status: "unconfigured", reason: "brevo_credentials_missing" };
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", signal: timeout(), headers: { "accept": "application/json", "api-key": key, "content-type": "application/json" }, body: JSON.stringify({ sender: { email: sender }, to: [{ email: user.email }], subject: subject.slice(0, 180), textContent, htmlContent: `<html><body><h2>${escapeHtml(subject)}</h2><p>${escapeHtml(textContent).replace(/\n/g, "<br>")}</p><p>Sign in to SIMTRACE to view authorized details.</p></body></html>` }) });
    const body: any = await response.json().catch(() => ({}));
    return response.ok ? { status: "accepted", providerId: body.messageId } : { status: (response.status >= 500 || response.status === 429) ? "failed" : "unconfigured", reason: `brevo_http_${response.status}` };
  } catch (error: any) { return { status: "failed", reason: String(error?.message || "email_transport_error").slice(0, 160) }; }
}


export async function sendTransactionalEmailToAddress(input: {
  email: string; subject: string; text: string; attachment?: { name: string; contentBase64: string };
}): Promise<ProviderResult> {
  const email=input.email.trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return {status:"unconfigured",reason:"recipient_email_invalid"};
  const key=process.env.BREVO_API_KEY;
  const sender=process.env.NOTIFICATION_EMAIL_FROM;
  if(!key||!sender) return {status:"unconfigured",reason:"brevo_credentials_missing"};
  const body:any={
    sender:{email:sender},to:[{email}],subject:input.subject.slice(0,180),
    textContent:input.text.slice(0,5000),
    htmlContent:`<html><body><p>${escapeHtml(input.text).replace(/\n/g,"<br>")}</p><p>Sign in to SIMTRACE to access your secure billing documents.</p></body></html>`,
  };
  if(input.attachment) body.attachment=[{name:input.attachment.name,content:input.attachment.contentBase64}];
  try {
    const response=await fetch("https://api.brevo.com/v3/smtp/email",{
      method:"POST",signal:timeout(),headers:{accept:"application/json","api-key":key,"content-type":"application/json"},
      body:JSON.stringify(body),
    });
    const result:any=await response.json().catch(()=>({}));
    return response.ok?{status:"accepted",providerId:result.messageId}:{status:(response.status>=500||response.status===429)?"failed":"unconfigured",reason:`brevo_http_${response.status}`};
  } catch(error:any) {
    return {status:"failed",reason:String(error?.message||"email_transport_error").slice(0,160)};
  }
}


export async function sendPushToTokens(input:{
  tokens:string[];title:string;notificationId:string;eventType:string;resourceUrl?:string;
}):Promise<{status:"accepted"|"failed"|"unconfigured";providerIds:string[];invalidTokens:string[];tickets:Array<{token:string;ticketId?:string;status:string;error?:string}>;reason?:string}> {
  if(!input.tokens.length) return {status:"unconfigured",providerIds:[],invalidTokens:[],tickets:[],reason:"no_active_push_tokens"};
  const messages=input.tokens.slice(0,100).map(to=>({
    to,title:input.title.slice(0,80),
    body:"Open SIMTRACE to review this notification.",
    sound:"default",priority:"high",
    data:{notificationId:input.notificationId,eventType:input.eventType,resourceUrl:input.resourceUrl||"/alerts"},
  }));
  try {
    const response=await fetch("https://exp.host/--/api/v2/push/send",{
      method:"POST",signal:timeout(),
      headers:{accept:"application/json","content-type":"application/json"},
      body:JSON.stringify(messages),
    });
    const payload:any=await response.json().catch(()=>({}));
    if(!response.ok) return {status:"failed",providerIds:[],invalidTokens:[],tickets:[],reason:`expo_push_http_${response.status}`};
    const tickets=Array.isArray(payload.data)?payload.data:[payload.data].filter(Boolean);
    const ticketRows:Array<{token:string;ticketId?:string;status:string;error?:string;errorCode?:string;[key:string]:unknown}>=tickets.map((t:any,index:number)=>({
      token:input.tokens[index],ticketId:t.status==="ok"&&t.id?String(t.id):undefined,
      status:String(t.status||"error"),error:t.message?String(t.message):t.details?.error?String(t.details.error):undefined,
      // Expo's machine-readable error lives in details.error; message is human text.
      errorCode:t.details?.error?String(t.details.error):undefined,
    }));
    const providerIds=ticketRows.filter(t=>t.ticketId).map(t=>String(t.ticketId));
    const invalidTokens=ticketRows.filter(t=>t.errorCode==="DeviceNotRegistered"||t.error==="DeviceNotRegistered").map(t=>t.token);
    const errors=ticketRows.filter(t=>t.status==="error");
    return providerIds.length?{status:"accepted",providerIds,invalidTokens,tickets:ticketRows}:{status:errors.length?"failed":"unconfigured",providerIds,invalidTokens,tickets:ticketRows,reason:errors[0]?.error||"expo_push_no_accepted_tickets"};
  } catch(error:any) {
    return {status:"failed",providerIds:[],invalidTokens:[],tickets:[],reason:String(error?.message||"expo_push_transport_error").slice(0,160)};
  }
}



export async function getExpoPushReceipts(ticketIds:string[]):Promise<Record<string,any>> {
  if(!ticketIds.length) return {};
  const response=await fetch("https://exp.host/--/api/v2/push/getReceipts",{
    method:"POST",signal:timeout(),
    headers:{accept:"application/json","content-type":"application/json"},
    body:JSON.stringify({ids:ticketIds.slice(0,100)}),
  });
  const payload:any=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(`EXPO_PUSH_RECEIPT_HTTP_${response.status}`);
  return payload.data||{};
}


export async function sendSms(userId: string, message: string): Promise<ProviderResult> {
  const [user] = await User.find({ _id: userId }).select("phone phoneVerified").limit(1);
  if (!user?.phone || !user.phoneVerified) return { status: "unconfigured", reason: "verified_phone_unavailable" };
  const username = process.env.AT_USERNAME; const apiKey = process.env.AT_API_KEY; const sender = process.env.AT_SENDER_ID;
  if (!username || !apiKey) return { status: "unconfigured", reason: "africastalking_credentials_missing" };
  const phone = String(user.phone).replace(/[\s()-]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return { status: "unconfigured", reason: "phone_not_e164" };
  try {
    const form = new URLSearchParams({ username, to: phone, message: message.slice(0, 480) }); if (sender) form.set("from", sender);
    const response = await fetch("https://api.africastalking.com/version1/messaging", { method: "POST", signal: timeout(), headers: { apiKey, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" }, body: form });
    const body: any = await response.json().catch(() => ({}));
    return response.ok ? { status: "accepted", providerId: body?.SMSMessageData?.Recipients?.[0]?.messageId } : { status: (response.status >= 500 || response.status === 429) ? "failed" : "unconfigured", reason: `africastalking_http_${response.status}` };
  } catch (error: any) { return { status: "failed", reason: String(error?.message || "sms_transport_error").slice(0, 160) }; }
}
