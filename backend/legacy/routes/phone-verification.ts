// Legacy compatibility export to the canonical OTP route. Do not restore the
// former Redis route that logged codes or created passwordless accounts.
export { default } from "../../routes/verification.js";
