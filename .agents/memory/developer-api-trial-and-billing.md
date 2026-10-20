---
name: Developer API trial and billing
description: Product rules for developer API free trials, paid access, and the mobile-money number used for renewal.
---

Each Vitu developer account can claim a 14-day API trial once. API requests require active access; after trial expiry, continued access requires UGX 70,000 monthly payment through the existing MarzPay mobile-money collection flow. Use the phone number saved on the Vitu profile for that collection, matching movie-subscription checkout. The current flow is a user-approved collection, not an automatic recurring charge.

**Why:** The user specified the 14-day free tier and profile-number requirement. The current MarzPay implementation requests an individual mobile-money collection and does not establish automatic recurring billing.

**How to apply:** Keep trial expiry enforced by the API access gate. Renewals must read the profile phone server-side rather than accepting a separate checkout number. Do not promise automatic charging unless a recurring mandate is implemented and verified.
