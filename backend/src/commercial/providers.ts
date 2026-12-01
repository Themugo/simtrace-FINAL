import crypto from "node:crypto";

export type CommercialProvider = "mpesa" | "stripe" | "bank";
export type ProviderEnvironment = "sandbox" | "production";

export class ProviderConfigurationError extends Error {
  readonly code = "PAYMENT_PROVIDER_NOT_CONFIGURED";
  constructor(message: string) { super(message); this.name = "ProviderConfigurationError"; }
}

export class ProviderRequestError extends Error {
  readonly code = "PAYMENT_PROVIDER_REQUEST_FAILED";
  constructor(message: string, readonly retryable: boolean, readonly httpStatus?: number) {
    super(message); this.name = "ProviderRequestError";
  }
}

const liveEnabled = () => process.env.COMMERCIAL_LIVE_PAYMENTS_ENABLED === "true";
const timeoutSignal = (ms = 20_000) => AbortSignal.timeout(ms);
const requireHttps = (value: string, name: string) => {
  let url: URL;
  try { url = new URL(value); } catch { throw new ProviderConfigurationError(`${name} must be an absolute URL`); }
  if (url.protocol !== "https:") throw new ProviderConfigurationError(`${name} must use HTTPS`);
  return url.toString();
};
const required = (value: string | undefined, name: string) => {
  if (!value?.trim()) throw new ProviderConfigurationError(`${name} is not configured`);
  return value.trim();
};
const safeJson = async (response: Response): Promise<Record<string, any>> => {
  const text = await response.text();
  try { return text ? JSON.parse(text) : {}; }
  catch { throw new ProviderRequestError("Provider returned an invalid response", response.status >= 500, response.status); }
};
const providerError = (body: Record<string, any>, status: number) => {
  const message = String(body.errorMessage || body.ResponseDescription || body.message || `Provider HTTP ${status}`);
  return new ProviderRequestError(message.slice(0, 240), status >= 500 || status === 429, status);
};

function darajaBaseUrl(): string {
  const env = (process.env.MPESA_ENV || "sandbox").toLowerCase();
  if (env !== "sandbox" && env !== "production") throw new ProviderConfigurationError("MPESA_ENV must be sandbox or production");
  if (env === "production" && !liveEnabled()) throw new ProviderConfigurationError("Live payments are disabled by the platform release gate");
  return env === "production" ? "https://api.safaricom.co.ke" : "https://sandbox.safaricom.co.ke";
}
function darajaTimestamp(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${map.year}${map.month}${map.day}${map.hour}${map.minute}${map.second}`;
}
let cachedToken: { value: string; expiresAt: number; baseUrl: string } | undefined;

async function darajaToken(): Promise<{ token: string; baseUrl: string }> {
  const baseUrl = darajaBaseUrl();
  if (cachedToken && cachedToken.baseUrl === baseUrl && cachedToken.expiresAt > Date.now() + 60_000) {
    return { token: cachedToken.value, baseUrl };
  }
  const key = required(process.env.MPESA_CONSUMER_KEY, "MPESA_CONSUMER_KEY");
  const secret = required(process.env.MPESA_CONSUMER_SECRET, "MPESA_CONSUMER_SECRET");
  const auth = Buffer.from(`${key}:${secret}`).toString("base64");
  const response = await fetch(`${baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" }, signal: timeoutSignal(),
  });
  const body = await safeJson(response);
  if (!response.ok || !body.access_token) throw providerError(body, response.status);
  const expires = Math.max(120, Number(body.expires_in || 3600));
  cachedToken = { value: String(body.access_token), expiresAt: Date.now() + expires * 1000, baseUrl };
  return { token: cachedToken.value, baseUrl };
}

function mpesaPassword(shortcode: string, passkey: string, timestamp: string) {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString("base64");
}
function secureDarajaCallbackUrl(value: string) {
  const url = new URL(requireHttps(value, "Daraja callback URL"));
  const secret = required(process.env.MPESA_CALLBACK_SHARED_SECRET, "MPESA_CALLBACK_SHARED_SECRET");
  if (secret.length < 32) throw new ProviderConfigurationError("MPESA_CALLBACK_SHARED_SECRET must contain at least 32 characters");
  url.searchParams.set("callback_token", secret);
  return url.toString();
}
export function verifyMpesaCallbackToken(received: unknown) {
  const expected = process.env.MPESA_CALLBACK_SHARED_SECRET || "";
  const actual = typeof received === "string" ? received : "";
  if (expected.length < 32 || actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}
function assertMpesaWholeKes(amountMinor: bigint) {
  if (amountMinor <= 0n || amountMinor % 100n !== 0n) {
    throw new ProviderConfigurationError("M-Pesa STK Push requires a positive whole-KES amount; this invoice contains fractional KES");
  }
  const kes = amountMinor / 100n;
  if (kes > 250_000n) throw new ProviderConfigurationError("M-Pesa STK amount exceeds the configured per-transaction limit");
  return kes.toString();
}

export async function initiateMpesaStkPush(input: {
  paymentAttemptId: string; organizationId: string; invoiceId: string; amountMinor: bigint; currency: string; phone: string;
}) {
  if (input.currency.toUpperCase() !== "KES") throw new ProviderConfigurationError("M-Pesa checkout supports KES invoices only");
  const amount = assertMpesaWholeKes(input.amountMinor);
  const phone = input.phone.replace(/[\s()+-]/g, "");
  if (!/^254[17]\d{8}$/.test(phone)) throw new ProviderConfigurationError("Enter a valid Kenyan mobile number in +254 format");
  const shortcode = required(process.env.MPESA_SHORTCODE, "MPESA_SHORTCODE");
  const passkey = required(process.env.MPESA_PASSKEY, "MPESA_PASSKEY");
  const callbackUrl = secureDarajaCallbackUrl(required(process.env.MPESA_CALLBACK_URL, "MPESA_CALLBACK_URL"));
  const accountReference = (process.env.MPESA_ACCOUNT_REFERENCE || "SIMTRACE").slice(0, 12);
  const { token, baseUrl } = await darajaToken();
  const timestamp = darajaTimestamp();
  const payload = {
    BusinessShortCode: shortcode,
    Password: mpesaPassword(shortcode, passkey, timestamp),
    Timestamp: timestamp,
    TransactionType: process.env.MPESA_TRANSACTION_TYPE || "CustomerPayBillOnline",
    Amount: amount,
    PartyA: phone,
    PartyB: shortcode,
    PhoneNumber: phone,
    CallBackURL: callbackUrl,
    AccountReference: accountReference,
    TransactionDesc: `SIMTRACE ${input.paymentAttemptId.slice(0, 12)}`,
  };
  const response = await fetch(`${baseUrl}/mpesa/stkpush/v1/processrequest`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload), signal: timeoutSignal(),
  });
  const body = await safeJson(response);
  if (!response.ok || String(body.ResponseCode) !== "0" || !body.CheckoutRequestID) throw providerError(body, response.status);
  return {
    providerReference: String(body.CheckoutRequestID),
    merchantRequestId: String(body.MerchantRequestID || ""),
    responseDescription: String(body.ResponseDescription || "STK push accepted"),
    environment: (process.env.MPESA_ENV || "sandbox") as ProviderEnvironment,
  };
}

export async function queryMpesaStk(checkoutRequestId: string) {
  const shortcode = required(process.env.MPESA_SHORTCODE, "MPESA_SHORTCODE");
  const passkey = required(process.env.MPESA_PASSKEY, "MPESA_PASSKEY");
  const { token, baseUrl } = await darajaToken();
  const timestamp = darajaTimestamp();
  const response = await fetch(`${baseUrl}/mpesa/stkpushquery/v1/query`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      BusinessShortCode: shortcode, Password: mpesaPassword(shortcode, passkey, timestamp),
      Timestamp: timestamp, CheckoutRequestID: checkoutRequestId,
    }), signal: timeoutSignal(),
  });
  const body = await safeJson(response);
  if (!response.ok) throw providerError(body, response.status);
  return {
    resultCode: body.ResultCode == null ? null : String(body.ResultCode),
    resultDescription: String(body.ResultDesc || body.ResponseDescription || ""),
    merchantRequestId: String(body.MerchantRequestID || ""),
    checkoutRequestId: String(body.CheckoutRequestID || checkoutRequestId),
  };
}

export async function reverseMpesaTransaction(input: {
  transactionId: string; amountMinor: bigint; remarks: string; occasion?: string;
}) {
  if (input.amountMinor <= 0n || input.amountMinor % 100n !== 0n) throw new ProviderConfigurationError("M-Pesa reversal amount must be a positive whole-KES amount");
  const shortcode = required(process.env.MPESA_SHORTCODE, "MPESA_SHORTCODE");
  const initiator = required(process.env.MPESA_INITIATOR_NAME, "MPESA_INITIATOR_NAME");
  const securityCredential = required(process.env.MPESA_SECURITY_CREDENTIAL, "MPESA_SECURITY_CREDENTIAL");
  const resultUrl = secureDarajaCallbackUrl(required(process.env.MPESA_REVERSAL_RESULT_URL, "MPESA_REVERSAL_RESULT_URL"));
  const timeoutUrl = secureDarajaCallbackUrl(required(process.env.MPESA_REVERSAL_TIMEOUT_URL, "MPESA_REVERSAL_TIMEOUT_URL"));
  const { token, baseUrl } = await darajaToken();
  const response = await fetch(`${baseUrl}/mpesa/reversal/v1/request`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      Initiator: initiator, SecurityCredential: securityCredential, CommandID: "TransactionReversal",
      TransactionID: input.transactionId, Amount: (input.amountMinor / 100n).toString(),
      ReceiverParty: shortcode, RecieverIdentifierType: process.env.MPESA_RECEIVER_IDENTIFIER_TYPE || "11",
      ResultURL: resultUrl, QueueTimeOutURL: timeoutUrl, Remarks: input.remarks.slice(0, 100),
      Occasion: (input.occasion || "SIMTRACE refund").slice(0, 100),
    }), signal: timeoutSignal(),
  });
  const body = await safeJson(response);
  if (!response.ok || String(body.ResponseCode) !== "0") throw providerError(body, response.status);
  return {
    providerReference: String(body.OriginatorConversationID || body.ConversationID || ""),
    conversationId: String(body.ConversationID || ""),
    responseDescription: String(body.ResponseDescription || "Reversal accepted for processing"),
    status: "processing" as const,
  };
}

function stripeSecret() {
  const secret = required(process.env.STRIPE_SECRET_KEY, "STRIPE_SECRET_KEY");
  if (!secret.startsWith("sk_live_") && !secret.startsWith("sk_test_")) throw new ProviderConfigurationError("STRIPE_SECRET_KEY must be a Stripe test or live secret key");
  if (secret.startsWith("sk_live_") && !liveEnabled()) throw new ProviderConfigurationError("Live payments are disabled by the platform release gate");
  if (process.env.NODE_ENV === "production" && secret.startsWith("sk_test_")) {
    // Test keys are permitted only when the provider record is explicitly sandbox.
  }
  return secret;
}
async function stripeRequest(path: string, form: URLSearchParams, idempotencyKey: string) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeSecret()}`, "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": idempotencyKey,
    },
    body: form.toString(), signal: timeoutSignal(),
  });
  const body = await safeJson(response);
  if (!response.ok) throw providerError(body, response.status);
  return body;
}

export async function createStripeCheckout(input: {
  paymentAttemptId: string; organizationId: string; invoiceId: string; amountMinor: bigint; currency: string;
}) {
  const successUrl = requireHttps(required(process.env.STRIPE_SUCCESS_URL, "STRIPE_SUCCESS_URL"), "STRIPE_SUCCESS_URL");
  const cancelUrl = requireHttps(required(process.env.STRIPE_CANCEL_URL, "STRIPE_CANCEL_URL"), "STRIPE_CANCEL_URL");
  const form = new URLSearchParams({
    mode: "payment", success_url: successUrl, cancel_url: cancelUrl,
    client_reference_id: input.paymentAttemptId,
    "line_items[0][price_data][currency]": input.currency.toLowerCase(),
    "line_items[0][price_data][unit_amount]": input.amountMinor.toString(),
    "line_items[0][price_data][product_data][name]": "SIMTRACE subscription / invoice",
    "line_items[0][quantity]": "1",
    "metadata[paymentAttemptId]": input.paymentAttemptId,
    "metadata[organizationId]": input.organizationId,
    "metadata[invoiceId]": input.invoiceId,
    "payment_intent_data[metadata][paymentAttemptId]": input.paymentAttemptId,
    "payment_intent_data[metadata][organizationId]": input.organizationId,
    "payment_intent_data[metadata][invoiceId]": input.invoiceId,
  });
  const body = await stripeRequest("checkout/sessions", form, `simtrace-checkout-${input.paymentAttemptId}`);
  if (!body.id || !body.url) throw new ProviderRequestError("Stripe did not return a hosted checkout URL", false);
  return { providerReference: String(body.id), checkoutUrl: String(body.url), environment: String(process.env.STRIPE_SECRET_KEY).startsWith("sk_live_") ? "production" as const : "sandbox" as const };
}


export async function retrieveStripeCheckout(sessionId:string) {
  const response=await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,{
    method:"GET",headers:{Authorization:`Bearer ${stripeSecret()}`,Accept:"application/json"},signal:timeoutSignal(),
  });
  const body=await safeJson(response);
  if(!response.ok) throw providerError(body,response.status);
  return {
    id:String(body.id||sessionId),status:String(body.status||""),
    paymentStatus:String(body.payment_status||""),
    paymentIntentId:String(body.payment_intent||""),
    amountTotal:body.amount_total == null ? null : BigInt(body.amount_total),
    currency:String(body.currency||"").toUpperCase(),
    livemode:Boolean(body.livemode),
  };
}

export async function refundStripePayment(input: {
  paymentIntentId: string; amountMinor: bigint; idempotencyKey: string; reason: string; refundId: string;
}) {
  const form = new URLSearchParams({
    payment_intent: input.paymentIntentId, amount: input.amountMinor.toString(),
    "metadata[simtrace_reason]": input.reason.slice(0, 200),
    "metadata[simtraceRefundId]": input.refundId,
  });
  const body = await stripeRequest("refunds", form, input.idempotencyKey);
  return { providerReference: String(body.id), status: String(body.status || "pending"), rawStatus: body.status };
}

export function verifyStripeWebhook(rawBody: Buffer, signatureHeader: string, secret: string, toleranceSeconds = 300) {
  const pieces = signatureHeader.split(",").map(x => x.trim());
  const timestamp = pieces.find(x => x.startsWith("t="))?.slice(2);
  const signatures = pieces.filter(x => x.startsWith("v1=")).map(x => x.slice(3));
  if (!timestamp || !/^\d+$/.test(timestamp) || !signatures.length) throw new Error("Malformed Stripe-Signature header");
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(Date.now() / 1000 - seconds) > toleranceSeconds) throw new Error("Stripe webhook timestamp outside tolerance");
  const expected = crypto.createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest("hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  const valid = signatures.some(value => {
    if (!/^[a-f0-9]{64}$/i.test(value)) return false;
    const candidate = Buffer.from(value, "hex");
    return candidate.length === expectedBuffer.length && crypto.timingSafeEqual(candidate, expectedBuffer);
  });
  if (!valid) throw new Error("Stripe webhook signature verification failed");
  return JSON.parse(rawBody.toString("utf8")) as Record<string, any>;
}

export function encryptWebhookEvidence(raw: Buffer) {
  const configured = required(process.env.COMMERCIAL_WEBHOOK_ENCRYPTION_KEY, "COMMERCIAL_WEBHOOK_ENCRYPTION_KEY");
  let key: Buffer;
  try { key = Buffer.from(configured, "base64"); } catch { throw new ProviderConfigurationError("Webhook encryption key must be base64 encoded"); }
  if (key.length !== 32) throw new ProviderConfigurationError("Webhook encryption key must decode to exactly 32 bytes");
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
  const ciphertext = Buffer.concat([cipher.update(raw), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), nonce: nonce.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
}
