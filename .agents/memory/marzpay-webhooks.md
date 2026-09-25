---
name: MarzPay subscription activation
description: Security and identity rules for turning MarzPay callbacks into Vitu subscriptions.
---

Accept MarzPay subscription activation only from a verified `collection.completed` callback whose transaction reference resolves to exactly one pending payment request and whose UGX amount is at least the stored request and current plan price.

**Why:** MarzPay may add a customer-paid transaction fee, so the completed amount can exceed the plan price. Shared payment links still do not provide enough trusted user identity by themselves; matching only an amount or email could activate the wrong account, and unsigned callbacks could be forged.

**How to apply:** Keep raw-body HMAC verification and timestamp freshness checks mandatory. Require the exact transaction reference, UGX currency, a pending request, and an amount no lower than the plan price; do not reject an overpayment caused by customer-paid fees. MarzPay signing is optional and must be enabled in its dashboard.