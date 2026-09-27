---
name: VJ views and payout rules
description: User-approved rules for unique movie views and VJ watch-time payouts.
---

- Count one view per persistent app/browser installation ID per movie, for that movie's lifetime. Existing totals remain historical; only future increments are deduplicated.
- Accrue rewards proportionally at UGX 120 per qualified watch hour pooled across all videos for one VJ (UGX 120,000 per 1,000 hours). Withdrawals unlock at 1,000 pooled hours.
- A qualifying interval requires an active subscriber and a paid title.
- Keep legacy or otherwise unqualified watch seconds out of the payout balance because older sessions do not reliably record title price or subscription status.
- Do not show an earnings amount per movie; the payout threshold belongs to the VJ's pooled catalog total.

**Why:** The user clarified that each qualified hour should add to the earned balance, while withdrawals remain locked until 1,000 pooled hours. Historical view/session rows lack the data needed to reconstruct eligibility safely.

**How to apply:** Preserve these invariants when changing view tracking, watch sessions, payout calculations, withdrawal gating, or VJ reporting. Treat browser storage and native-app storage as separate persistent device identities.