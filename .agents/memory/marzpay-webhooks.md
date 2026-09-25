---
name: MarzPay subscription activation
description: Security and identity rules for turning MarzPay callbacks into Vitu subscriptions.
---

Accept MarzPay subscription activation only from a verified `collection.completed` callback whose transaction reference resolves to exactly one pending payment request and whose UGX amount matches both that request and its current plan.

**Why:** Shared payment links do not provide enough trusted user identity by themselves. Amount-only or email-only matching could activate the wrong account, and unsigned callbacks could be forged.

**How to apply:** Keep raw-body HMAC verification and timestamp freshness checks mandatory. MarzPay signing is optional and disabled by default, so enable “Sign outgoing webhooks” in its dashboard and keep its signing secret in Replit Secrets. Treat unmatched, ambiguous, or amount-mismatched callbacks as manual-review cases rather than guessing a user or plan.