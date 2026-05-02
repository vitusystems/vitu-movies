import nodemailer from "nodemailer";
import { logger } from "./logger";

const transporter = nodemailer.createTransport({
  host: "smtp.mailersend.net",
  port: 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USERNAME,
    pass: process.env.SMTP_PASSWORD,
  },
});

export async function sendPaymentConfirmationEmail(opts: {
  to: string;
  userName: string;
  planLabel: string;
  priceUgx: number;
  transactionRef: string;
}) {
  try {
    await transporter.sendMail({
      from: `"Vitu Movies" <${process.env.SMTP_USERNAME}>`,
      to: opts.to,
      subject: "Payment Received – Vitu Movies",
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#0a0f0a;color:#e5e7eb;padding:32px;border-radius:12px;">
          <h1 style="color:#4ade80;margin-bottom:8px;">Vitu Movies</h1>
          <p style="color:#9ca3af;margin-bottom:24px;">Premium African Cinema</p>
          <h2 style="color:#f9fafb;">Payment Confirmation</h2>
          <p>Hi <strong>${opts.userName}</strong>,</p>
          <p>Thank you for your payment! We have received your subscription request and it is currently being reviewed by our team.</p>
          <div style="background:#1a2e1a;border:1px solid #4ade8030;border-radius:8px;padding:20px;margin:24px 0;">
            <p style="margin:0 0 8px;"><strong>Plan:</strong> ${opts.planLabel}</p>
            <p style="margin:0 0 8px;"><strong>Amount:</strong> UGX ${opts.priceUgx.toLocaleString()}</p>
            <p style="margin:0;"><strong>Transaction Reference:</strong> ${opts.transactionRef}</p>
          </div>
          <p>Your subscription will be activated within <strong>24 hours</strong> after payment verification. You will receive another email once it's confirmed.</p>
          <p style="color:#9ca3af;font-size:14px;margin-top:32px;">If you have any questions, please contact us. – The Vitu Movies Team</p>
        </div>
      `,
    });
    logger.info({ to: opts.to }, "Payment confirmation email sent");
  } catch (err) {
    logger.error({ err }, "Failed to send payment confirmation email");
  }
}

export async function sendSubscriptionApprovedEmail(opts: {
  to: string;
  userName: string;
  planLabel: string;
}) {
  try {
    await transporter.sendMail({
      from: `"Vitu Movies" <${process.env.SMTP_USERNAME}>`,
      to: opts.to,
      subject: "Subscription Activated – Vitu Movies",
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#0a0f0a;color:#e5e7eb;padding:32px;border-radius:12px;">
          <h1 style="color:#4ade80;margin-bottom:8px;">Vitu Movies</h1>
          <p style="color:#9ca3af;margin-bottom:24px;">Premium African Cinema</p>
          <h2 style="color:#f9fafb;">Your Subscription is Active!</h2>
          <p>Hi <strong>${opts.userName}</strong>,</p>
          <p>Great news! Your <strong>${opts.planLabel}</strong> subscription has been activated. You now have full access to all premium content on Vitu Movies.</p>
          <div style="text-align:center;margin:32px 0;">
            <a href="https://vitu.replit.app" style="background:#4ade80;color:#000;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:16px;">Start Watching Now</a>
          </div>
          <p style="color:#9ca3af;font-size:14px;margin-top:32px;">Enjoy the best of African cinema! – The Vitu Movies Team</p>
        </div>
      `,
    });
    logger.info({ to: opts.to }, "Subscription approved email sent");
  } catch (err) {
    logger.error({ err }, "Failed to send subscription approved email");
  }
}
