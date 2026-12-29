import { jsPDF } from "jspdf";

import { loadTransferPdfBranding } from "@/app/lib/generateTransferPdf";
import { amountToArabicWords } from "@/app/lib/numberToArabicWords";

import { formatOnePayAmount } from "../onepay/formatters";
import { formatLyPayAmount } from "../lypay/formatters";
import type { ExternalTransfer, Provider } from "./useTransferFeedback";

const GREEN = "#137843";
const YELLOW = "#fdd835";
const INK = "#183327";
const MUTED = "#466054";
const BORDER = "#b3c3b8";
const WHITE = "#ffffff";
const MARGIN = 10;
const LINE_HEIGHT = 1.3;

const libyaDate = new Intl.DateTimeFormat("en-GB", {
  year: "numeric",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Africa/Tripoli",
});

function formatReceiptDate(value: string | null): string | null {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? libyaDate.format(date) : null;
}

type TextStyle = {
  size?: number;
  bold?: boolean;
  color?: string;
  align?: "left" | "center" | "right";
};

export async function saveReceiptPdf(provider: Provider, transfer: ExternalTransfer) {
  const name = provider === "onepay" ? "OnePay" : "LY Pay";
  const arabicName = provider === "onepay" ? "ون باي" : "إل واي باي";
  const formatAmount = provider === "onepay" ? formatOnePayAmount : formatLyPayAmount;
  if (transfer.status !== "completed") {
    throw new Error("Only completed transfers have a receipt.");
  }

  const { logo, footer } = await loadTransferPdfBranding();
  const doc = new jsPDF({ putOnlyUsedFonts: true, compress: true });
  doc.setProperties({ title: `${name} Transfer Receipt` });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const width = pageWidth - 2 * MARGIN;
  const right = pageWidth - MARGIN;
  const center = pageWidth / 2;
  const half = width / 2;

  const selectFont = (value: string, { size = 10, bold = false }: TextStyle) => {
    const isArabic = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/.test(value);
    doc.setFont(isArabic ? "Amiri" : "Helvetica", !isArabic && bold ? "bold" : "normal");
    doc.setFontSize(size);
  };

  const text = (value: string, x: number, y: number, style: TextStyle = {}) => {
    selectFont(value, style);
    doc.setTextColor(style.color ?? INK);
    doc.text(value, x, y, { align: style.align ?? "left" });
  };

  const block = (value: string | null, maxWidth: number, style: TextStyle = {}) => {
    const content = value?.replace(/\s+/g, " ").trim() || "-";
    selectFont(content, style);
    const lines: string[] = doc.splitTextToSize(content, maxWidth);
    const lineHeight = (style.size ?? 10) * LINE_HEIGHT / doc.internal.scaleFactor;
    return {
      height: lines.length * lineHeight,
      draw: (x: number, y: number) => {
        selectFont(content, style);
        doc.setTextColor(style.color ?? INK);
        doc.text(lines, x, y, { align: style.align ?? "left", lineHeightFactor: LINE_HEIGHT });
      },
    };
  };

  const box = (x: number, y: number, w: number, h: number, fill = WHITE, stroke = BORDER) => {
    doc.setDrawColor(stroke).setFillColor(fill).setLineWidth(0.2);
    doc.rect(x, y, w, h, "FD");
  };

  const line = (x: number, y: number, h: number) => {
    doc.setDrawColor(BORDER).setLineWidth(0.2).line(x, y, x, y + h);
  };

  const image = (data: string | null, y: number, imageWidth: number) => {
    if (!data?.startsWith("data:image/png")) return false;
    const { width: sourceWidth, height: sourceHeight } = doc.getImageProperties(data);
    doc.addImage(data, "PNG", MARGIN, y, imageWidth, imageWidth * sourceHeight / sourceWidth);
    return true;
  };

  const drawBranding = () => {
    if (!image(logo, MARGIN, 70)) {
      text("Bank of Commerce & Development", MARGIN, 15, { bold: true, color: GREEN });
    }
    image(footer, pageHeight - 30, width);
  };

  let y = 31;
  drawBranding();

  const ensureSpace = (height: number) => {
    if (y + height <= pageHeight - 36) return;
    doc.addPage();
    drawBranding();
    text(`${name} Transfer Receipt`, MARGIN, 31, { bold: true, color: GREEN });
    text(transfer.referenceNo, right, 31, { align: "right", size: 8.5 });
    y = 36;
  };

  const heading = (english: string, arabic: string, x: number, top: number, w: number) => {
    box(x, top, w, 9, GREEN, GREEN);
    text(english, x + 4, top + 6, { bold: true, color: WHITE });
    text(arabic, x + w - 4, top + 6, { size: 12, color: WHITE, align: "right" });
  };

  const detail = (english: string, arabic: string, value: string | null, style: TextStyle = {}) => {
    const labelWidth = 47;
    const valueBlock = block(value, width - 2 * labelWidth - 8, { ...style, align: "center" });
    const height = Math.max(10, valueBlock.height + 5);
    ensureSpace(height);
    box(MARGIN, y, width, height);
    line(MARGIN + labelWidth, y, height);
    line(right - labelWidth, y, height);
    text(english, MARGIN + 4, y + 6, { size: 9, color: MUTED });
    valueBlock.draw(center, y + 6);
    text(arabic, right - 4, y + 6, { size: 11, color: MUTED, align: "right" });
    y += height;
  };

  const titleWidth = 83;
  const referenceX = MARGIN + titleWidth + 5;
  const referenceWidth = right - referenceX;
  const reference = block(transfer.referenceNo, referenceWidth - 8, { bold: true, size: 12, align: "center" });
  const titleHeight = Math.max(18, 12 + reference.height);
  box(MARGIN, y, titleWidth, titleHeight, GREEN, GREEN);
  text(`${name} Transfer Receipt`, MARGIN + titleWidth / 2, y + 8,
    { size: 15, bold: true, color: WHITE, align: "center" });
  text(`إيصال تحويل ${arabicName}`, MARGIN + titleWidth / 2, y + 14,
    { size: 13, color: WHITE, align: "center" });
  box(referenceX, y, referenceWidth, titleHeight);
  text(`${name} reference`, referenceX + 4, y + 6, { size: 9, color: MUTED });
  text(`الرقم المرجعي ل${arabicName}`, right - 4, y + 6, { size: 11, color: MUTED, align: "right" });
  reference.draw(referenceX + referenceWidth / 2, y + 13);
  y += titleHeight + 5;

  heading("Transfer details", "بيانات التحويل", MARGIN, y, width);
  y += 9;
  detail("Status", "الحالة", "Completed", { color: GREEN, bold: true });
  const completedAt = formatReceiptDate(transfer.completedAt);
  detail("Completed at", "وقت اكتمال التحويل", completedAt ? `${completedAt} (Libya time)` : null);
  detail("Bank reference", "الرقم المرجعي للمصرف", transfer.bankReferenceNo);
  y += 6;

  const accounts = [
    { x: MARGIN, en: "Sender", ar: "المرسل", name: transfer.fromAccountName, account: transfer.fromAccount },
    { x: center, en: "Beneficiary", ar: "المستفيد", name: transfer.toAccountName, account: transfer.toAccount },
  ].map((account) => ({
    ...account,
    nameBlock: block(account.name, half - 8, { size: 11, bold: true }),
    accountBlock: block(account.account, half - 8),
  }));
  const namesHeight = Math.max(...accounts.map(({ nameBlock }) => nameBlock.height));
  const accountHeight = Math.max(...accounts.map(({ accountBlock }) => accountBlock.height));
  const accountsHeight = 19 + namesHeight + accountHeight;
  ensureSpace(9 + accountsHeight);
  for (const { x, en, ar, nameBlock, accountBlock } of accounts) {
    heading(en, ar, x, y, half);
    box(x, y + 9, half, accountsHeight);
    text("Account holder", x + 4, y + 15, { size: 9, color: MUTED });
    text("صاحب الحساب", x + half - 4, y + 15, { size: 11, color: MUTED, align: "right" });
    nameBlock.draw(x + 4, y + 21);
    text("Account number", x + 4, y + 23 + namesHeight, { size: 9, color: MUTED });
    text("رقم الحساب", x + half - 4, y + 23 + namesHeight, { size: 11, color: MUTED, align: "right" });
    accountBlock.draw(x + 4, y + 29 + namesHeight);
  }
  y += 9 + accountsHeight;
  detail("Beneficiary bank", "مصرف المستفيد", transfer.toInstitutionName);
  y += 6;

  const purpose = block(transfer.description, width - 8);
  const purposeHeight = purpose.height + 8;
  ensureSpace(9 + purposeHeight);
  heading("Payment purpose", "الغرض من التحويل", MARGIN, y, width);
  box(MARGIN, y + 9, width, purposeHeight);
  purpose.draw(MARGIN + 4, y + 16);
  y += 9 + purposeHeight + 5;

  // Only spell out amounts that can be represented exactly in dinars and dirhams.
  const amountInWords = transfer.currency === "LYD" && Number(transfer.amount.toFixed(3)) === transfer.amount
    ? amountToArabicWords(transfer.amount)
    : "";
  const amountHeight = amountInWords ? 19 : 13;
  ensureSpace(amountHeight);
  box(MARGIN, y, width, amountHeight, YELLOW, "#cab039");
  text("Transfer amount", MARGIN + 4, y + 8, { bold: true });
  text("مبلغ التحويل", right - 4, y + 8, { size: 12, align: "right" });
  text(`${formatAmount(transfer.amount, "en-GB")} ${transfer.currency}`, center, y + 9,
    { size: 17, bold: true, align: "center" });
  if (amountInWords) text(amountInWords, center, y + 15, { size: 11, align: "center" });
  y += amountHeight + 6;

  const executedAt = formatReceiptDate(transfer.executedAt);
  const audit = [
    { x: MARGIN, en: "Created by", ar: "أنشأه", name: transfer.createdByName, date: formatReceiptDate(transfer.createdAt) },
    { x: center, en: "Approved by", ar: "اعتمده", name: transfer.approvedByName, date: executedAt ? `Executed at ${executedAt}` : null },
  ].map((actor) => ({ ...actor, nameBlock: block(actor.name, half - 8, { bold: true, size: 10.5 }) }));
  const auditNameHeight = Math.max(...audit.map(({ nameBlock }) => nameBlock.height));
  const auditHeight = auditNameHeight + 12;
  ensureSpace(9 + auditHeight);
  for (const { x, en, ar, nameBlock, date } of audit) {
    heading(en, ar, x, y, half);
    box(x, y + 9, half, auditHeight, "#f2f6f2");
    nameBlock.draw(x + 4, y + 16);
    text(date ?? "-", x + 4, y + 16 + auditNameHeight, { size: 9, color: MUTED });
  }

  const filenameReference = transfer.referenceNo.replace(/[^A-Za-z0-9_-]/g, "-") || transfer.id;
  doc.save(`${provider}_receipt_${filenameReference}.pdf`);
}
