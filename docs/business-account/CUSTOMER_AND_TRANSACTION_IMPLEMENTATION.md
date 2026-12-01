# Customer and transaction implementation

Added organization-scoped customer records with minimal name/contact fields, optional branch, communication-consent flag, creator and generated reference. Customer reads omit internal user binding. Added transaction records tied to a customer, optional branch and inspection, transaction type, description, integer minor-unit amount, currency, status and actor. APIs validate organization ownership and branch visibility. No customer data is seeded or fabricated.

Outstanding: customer-to-inspection association UI, edit/retention/export lifecycle, transaction reversal/refund UI and full role matrix certification.
