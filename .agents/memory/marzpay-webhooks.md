---
name: MarzPay subscription activation
description: Security and identity rules for turning MarzPay callbacks into Vitu subscriptions.
---

Accept MarzPay subscription activation only from a verified `collection.completed` callback whose transaction reference resolves to exactly one pending or locally expired payment request and whose UGX amount is at least the stored request and current plan price.

**Why:** MarzPay may add a customer-paid transaction fee, so the completed amount can exceed the plan price. Shared payment links still do not provide enough trusted user identity by themselves; matching only an amount or email could activate the wrong account, and unsigned callbacks could be forged. Vitu has no provider-side cancellation endpoint, so a payment can succeed after Vitu's local timeout; accepting that verified late success avoids charging a user without granting access. A successful collection-create response can also be in sandbox mode, which does not send a live mobile-money prompt.

**How to apply:** Keep raw-body HMAC verification and timestamp freshness checks mandatory. Require the exact transaction reference, UGX currency, a pending or locally expired request, and an amount no lower than the plan price; do not reject an overpayment caused by customer-paid fees. Inspect the create response's collection mode when diagnosing missing prompts, and never describe Vitu's local expiration as cancelling the mobile-money prompt. MarzPay signing is optional and must be enabled in its dashboard.