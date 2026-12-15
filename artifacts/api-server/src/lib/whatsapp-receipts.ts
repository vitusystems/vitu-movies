import { eq, inArray } from "drizzle-orm";
import { db, siteSettingsTable, usersTable } from "@workspace/db";
import { logger } from "./logger";
import { getWhatsAppSocket } from "./whatsapp-session";

const DEFAULT_GROUP_INVITE = "https://chat.whatsapp.com/Htym7w93Tg952UDspnoA6G";
const DEFAULT_CHANNEL_INVITE = "https://whatsapp.com/channel/0029Vb8lj1yLSmbhFPiwIV44";
const DEFAULT_PAYMENT_HELP_LINE = "";

type SubscriptionReceipt = {
  paymentId: number;
  phone: string | null;
  planLabel: string;
  amountUgx: number;
  transactionRef: string;
  expiresAt: Date | null;
  groupOptIn: boolean;
};

function inviteCode(inviteUrl: string): string | null {
  try {
    const url = new URL(inviteUrl);
    if (url.hostname !== "chat.whatsapp.com") return null;
    const code = url.pathname.split("/").filter(Boolean)[0];
    return code && /^[a-zA-Z0-9_-]+$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

async function getWhatsAppSupportSettings(): Promise<{ group: string; channel: string; helpLine: string }> {
  const keys = ["whatsapp_group_invite_url", "whatsapp_channel_invite_url", "whatsapp_help_line"];
  const rows = await db.select({ key: siteSettingsTable.key, value: siteSettingsTable.value })
    .from(siteSettingsTable)
    .where(inArray(siteSettingsTable.key, keys));
  const values = new Map(rows.map((row) => [row.key, row.value]));
  return {
    group: values.get(keys[0]) || DEFAULT_GROUP_INVITE,
    channel: values.get(keys[1]) || DEFAULT_CHANNEL_INVITE,
    helpLine: values.get(keys[2]) || DEFAULT_PAYMENT_HELP_LINE,
  };
}

export async function sendWhatsAppSubscriptionReceipt(receipt: SubscriptionReceipt): Promise<void> {
  const phoneDigits = receipt.phone?.replace(/\D/g, "");
  if (!phoneDigits) return;

  const wa = getWhatsAppSocket();
  if (!wa) {
    logger.warn({ paymentId: receipt.paymentId }, "WhatsApp receipt skipped because sender is not connected");
    return;
  }

  try {
    const recipients = await wa.onWhatsApp(phoneDigits);
    const recipient = recipients?.[0];
    if (!recipient?.exists || !recipient.jid) {
      logger.info({ paymentId: receipt.paymentId }, "WhatsApp receipt skipped because subscriber is not on WhatsApp");
      return;
    }

    const links = await getWhatsAppSupportSettings();
    let groupJoinLink = links.group;
    let groupAdded = false;

    if (receipt.groupOptIn) {
      const code = inviteCode(links.group);
      if (code) {
        try {
          const group = await wa.groupGetInviteInfo(code);
          const results = await wa.groupParticipantsUpdate(group.id, [recipient.jid], "add");
          groupAdded = results.some((result) => result.status === "200" || result.status === "201");
          if (groupAdded) groupJoinLink = "";
        } catch (err) {
          logger.warn({ err, paymentId: receipt.paymentId }, "Could not add opted-in subscriber to the WhatsApp group");
        }
      }
    }

    const formattedAmount = new Intl.NumberFormat("en-UG", {
      maximumFractionDigits: 0,
    }).format(receipt.amountUgx);
    const lines = [
      "Vitu Movies — subscription receipt",
      `Plan: ${receipt.planLabel}`,
      `Amount paid: UGX ${formattedAmount}`,
      `Paid: ${new Date().toLocaleString("en-UG", { timeZone: "Africa/Kampala" })}`,
      `Reference: ${receipt.transactionRef}`,
      receipt.expiresAt
        ? `Access valid until: ${receipt.expiresAt.toLocaleString("en-UG", { timeZone: "Africa/Kampala" })}`
        : "Access: Lifetime",
      groupAdded
        ? "You have been added to the Vitu Movies WhatsApp group."
        : `Join the Vitu Movies WhatsApp group: ${groupJoinLink}`,
      `Follow the Vitu Movies WhatsApp channel: ${links.channel}`,
    ];
    await wa.sendMessage(recipient.jid, { text: lines.join("\n") });
  } catch (err) {
    logger.warn({ err, paymentId: receipt.paymentId }, "WhatsApp subscription receipt could not be sent");
  }
}

export async function sendWhatsAppPaymentFailureHelp(payment: {
  paymentId: number;
  phone: string | null;
  clerkUserId: string;
}): Promise<void> {
  const phoneDigits = payment.phone?.replace(/\D/g, "");
  if (!phoneDigits) return;

  const wa = getWhatsAppSocket();
  if (!wa) {
    logger.warn({ paymentId: payment.paymentId }, "WhatsApp payment help skipped because sender is not connected");
    return;
  }

  try {
    const recipients = await wa.onWhatsApp(phoneDigits);
    const recipient = recipients?.[0];
    if (!recipient?.exists || !recipient.jid) {
      logger.info({ paymentId: payment.paymentId }, "WhatsApp payment help skipped because subscriber is not on WhatsApp");
      return;
    }

    const support = await getWhatsAppSupportSettings();
    const [user] = await db.select({ name: usersTable.name })
      .from(usersTable)
      .where(eq(usersTable.clerkUserId, payment.clerkUserId))
      .limit(1);
    const userName = user?.name
      ?.replace(/[\r\n\t]+/g, " ")
      .replace(/[*_~`]/g, "")
      .trim()
      .slice(0, 80) || "there";
    const lines = [
      `Hello ${userName},`,
      "",
      "*━━━━━━━━━━━━━━━━━━━━*",
      "*VITU MOVIES | PAYMENT SUPPORT*",
      "*━━━━━━━━━━━━━━━━━━━━*",
      "",
      "Your subscription payment was not completed. Please check its status before trying again.",
      "",
      "*NEED HELP?*",
      support.helpLine
        ? `Call or WhatsApp our support line: *${support.helpLine}*`
        : "Open Help in the Vitu Movies app to contact support.",
      "",
      "*STAY CONNECTED*",
      `Group: ${support.group}`,
      `Channel: ${support.channel}`,
      "━━━━━━━━━━━━━━━━━━━━━━━━",
    ];
    await wa.sendMessage(recipient.jid, { text: lines.join("\n") });
  } catch (err) {
    logger.warn({ err, paymentId: payment.paymentId }, "WhatsApp payment help message could not be sent");
  }
}
