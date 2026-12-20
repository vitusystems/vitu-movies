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

Movie announcement posts should use the movie share page's Open Graph preview, not a standalone image attachment, so the poster and shortened description open the movie in Vitu. Keep the request link separate and may target channels only when the connected account is an admin or owner.

**Why:** The user wants the full poster and a two-line-style description preview to be clickable through to the movie, with a separate movie-request action.

**How to apply:** Send the movie share URL first so Baileys builds a link preview from the page's Open Graph title, description, and image; keep “REQUEST A MOVIE” as a separate link. Preserve the full poster aspect ratio and resolve channel invite links only after verifying the sender is an admin or owner.
