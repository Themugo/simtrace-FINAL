# Customer quotation approval

**Status: NOT IMPLEMENTED — intentionally fail-closed.**

The repairer staff quotation route accepts only `method: in_person`. It records a staff-entered in-person attestation and audit metadata explicitly records `customerAuthenticatedInPortal: false`. The repairer UI labels the action as a staff attestation and states that it is not an authenticated customer-portal approval.

The existing customer contact fields are supplied during repair intake and do not establish an authenticated account binding. The BusinessCustomer `userId` field is optional and is not populated through a verified customer-controlled process. No OTP challenge bound to a customer record, customer quotation list, immutable quotation-version approval challenge, or customer decision endpoint is present.

Do not enable remote approval until account binding, channel verification, short-lived hashed challenge, replay protection, quotation-version binding, customer-facing authentication and integration tests are implemented. Staff must not record SMS/email/portal approvals.
