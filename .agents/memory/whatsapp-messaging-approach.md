---
name: WhatsApp messaging approach
description: Vitu Movies' selected WhatsApp post-payment messaging approach and its operational constraints.
---

The user explicitly requested Baileys for WhatsApp receipts and accepted the linked-account risk after the WhatsApp Business integration failed Meta authentication. A later standard package-manager retry installed Baileys successfully; do not bypass package firewall controls or substitute another library without agreement.

**Why:** The user chose Baileys after the existing official WhatsApp Business connection remained invalid, and explicitly accepted the risk of a linked WhatsApp account.

**How to apply:** Send receipts only after payment is confirmed and keep WhatsApp failures from undoing subscription activation. Get user opt-in before direct group addition because group members can see the user's number; provide the channel invite so the subscriber chooses to follow it.

For movie announcements, production remains on Autoscale by the user's choice. The encrypted Baileys session can restore when the API starts, but an active phone connection is not guaranteed while Autoscale is scaled to zero.

**Why:** The user chose to keep Autoscale after being told it cannot guarantee a continuously running WhatsApp socket.

**How to apply:** Preserve Autoscale unless the user asks to change it. Make announcement delivery resilient to disconnections, and explain that connection persistence does not guarantee continuous availability.

Movie announcement messages should stay short and link to the movie's Open Graph share page so WhatsApp shows its poster and description. The request action should open a private Vitu form that saves to the admin Help Requests inbox, not start a WhatsApp chat or expose a reply in the group.

**Why:** The user wants movie requests to be private and specifically does not want the connected WhatsApp number's chat to open.

**How to apply:** Keep the movie preview link first in announcement text, then include a separate link to the Vitu request form. Keep submissions account-linked in the admin inbox.

Movie announcement posts should attach the same poster image used by the Open Graph page, and may target configured channels only when the connected account is an admin or owner.

**Why:** The user reported that text-only group posts did not show the movie poster and requested announcements on a channel managed by the connected account.

**How to apply:** Attach the actual movie poster as WhatsApp media with the short caption and share link; resolve channel invite links and verify the connected account role before sending.
