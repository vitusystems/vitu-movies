export interface PaymentReceiptData {
  id: number;
  userName: string;
  userEmail: string;
  planLabel: string;
  priceUgx: number;
  transactionRef: string;
  paymentMethod: string;
  status: string;
  statusReason?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  subscriptionExpiresAt?: string | null;
  subscriptionPlan?: string | null;
}

function pdfText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

export function buildPaymentReceiptPdf(data: PaymentReceiptData): string {
  const commands = [
    "q",
    "0.02 0.57 0.28 rg",
    "0 720 612 72 re f",
    "Q",
  ];
  const text = (value: string, x: number, y: number, size = 12, color = "0.12 0.16 0.14") => {
    commands.push(`BT /F1 ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${pdfText(value)}) Tj ET`);
  };
  const formatPrice = new Intl.NumberFormat("en-UG", { maximumFractionDigits: 0 }).format(data.priceUgx);
  const paidDate = new Date(data.createdAt).toLocaleString("en-UG", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  text("VITU MOVIES", 48, 768, 24, "1 1 1");
  text("PAYMENT RECEIPT", 48, 744, 12, "1 1 1");
  text(`Receipt #${data.id}`, 430, 768, 11, "1 1 1");
  text("Payment status", 48, 678, 10, "0.38 0.43 0.40");
  text(data.status.toUpperCase(), 48, 654, 15, "0.02 0.57 0.28");
  text("Amount paid", 48, 606, 10, "0.38 0.43 0.40");
  text(`UGX ${formatPrice}`, 48, 577, 24);
  text("CUSTOMER", 48, 526, 9, "0.38 0.43 0.40");
  text(data.userName, 48, 505, 13);
  text(data.userEmail, 48, 485, 11);
  text("PLAN", 48, 440, 9, "0.38 0.43 0.40");
  text(data.planLabel, 48, 419, 13);
  text("PAYMENT METHOD", 48, 374, 9, "0.38 0.43 0.40");
  text(data.paymentMethod, 48, 353, 12);
  text("DATE PAID", 48, 308, 9, "0.38 0.43 0.40");
  text(paidDate, 48, 287, 12);
  text("TRANSACTION REFERENCE", 48, 242, 9, "0.38 0.43 0.40");
  text(data.transactionRef, 48, 221, 11);
  if (data.subscriptionPlan === "lifetime") {
    text("Access: Lifetime", 48, 171, 12);
  } else if (data.subscriptionExpiresAt) {
    text(`Access valid until ${new Date(data.subscriptionExpiresAt).toLocaleString("en-UG", {
      dateStyle: "medium",
      timeStyle: "short",
    })}`, 48, 171, 12);
  }
  commands.push("0.82 0.85 0.83 RG 48 132 m 564 132 l S");
  text("Thank you for subscribing to Vitu Movies.", 48, 108, 10, "0.38 0.43 0.40");
  text("This receipt was generated electronically.", 48, 90, 9, "0.48 0.52 0.49");

  const stream = commands.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(new TextEncoder().encode(pdf).length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = new TextEncoder().encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return pdf;
}

export function downloadPaymentReceipt(data: PaymentReceiptData): void {
  const blob = new Blob([buildPaymentReceiptPdf(data)], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `vitu-receipt-${data.transactionRef.replace(/[^a-zA-Z0-9-_]/g, "")}.pdf`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}