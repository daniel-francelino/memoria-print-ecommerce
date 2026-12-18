import logoUrl from "@/assets/shared/logo-memoria-transparent.png";
import { SITE_URL } from "@/lib/shared/contact";
import { formatDate, formatMoney } from "@/lib/shared/format";
import type { AccountOrder } from "@/lib/site/shop/account/account-orders-types";
import {
  addressLines,
  countryNameOf,
  paymentDetail,
  paymentMethodLabel,
  showTax,
} from "@/lib/site/shop/account/order-detail-view";
import type { ShopTexts } from "@/lib/site/shop/shop-texts";

type Rgb = [number, number, number];

const INK: Rgb = [70, 48, 31];
const INK_SOFT: Rgb = [138, 108, 82];
const ACCENT: Rgb = [217, 65, 46];
const SAND: Rgb = [245, 239, 231];
const SAND_LIGHT: Rgb = [251, 247, 240];
const BORDER: Rgb = [228, 216, 198];
const WHITE: Rgb = [255, 255, 255];

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 16;
const RIGHT = PAGE_WIDTH - MARGIN;
const COLUMN_GAP = 8;
const COLUMN_WIDTH = (PAGE_WIDTH - MARGIN * 2 - COLUMN_GAP) / 2;
const SUMMARY_WIDTH = 82;
const SUMMARY_ROW_HEIGHT = 7;
const SUMMARY_TOP_PADDING = 9;
const FOOTER_TEXT = SITE_URL.replace(/^https?:\/\//, "");
const AUTHOR = "Memoria Print";
const FILE_PREFIX = "order";

const NBSP = new RegExp(`[${String.fromCharCode(160, 8239)}]`, "g");
const plain = (text: string) => text.replace(NBSP, " ");

type DetailTexts = ShopTexts["account"]["orderDetail"];

const loadLogo = async () => {
  try {
    const response = await fetch(logoUrl);
    const blob = await response.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => reject(new Error("logo"));
      image.src = dataUrl;
    });
    return { dataUrl, ...size };
  } catch {
    return null;
  }
};

export const orderDetailsFileName = (code: string) =>
  `${FILE_PREFIX}-${code.replace(/[^A-Za-z0-9_-]/g, "")}.pdf`;

export const buildOrderDetailsPdf = async (
  order: AccountOrder,
  texts: DetailTexts,
  language: string,
): Promise<{ blob: Blob; fileName: string }> => {
  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    loadLogo(),
  ]);

  const money = (cents: number) => plain(formatMoney(cents, order.currency));
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const heading = texts.pdf.title;
  doc.setProperties({ title: `${heading} ${order.code}`, author: AUTHOR, subject: heading });

  if (logo) {
    const height = 15;
    doc.addImage(logo.dataUrl, "PNG", MARGIN, 12, (logo.width / logo.height) * height, height);
  } else {
    doc
      .setFont("times", "bold")
      .setFontSize(16)
      .setTextColor(...INK);
    doc.text(AUTHOR, MARGIN, 22);
  }
  doc
    .setFont("times", "bold")
    .setFontSize(20)
    .setTextColor(...INK);
  doc.text(heading, RIGHT, 20, { align: "right" });
  doc
    .setFont("helvetica", "normal")
    .setFontSize(9)
    .setTextColor(...INK_SOFT);
  doc.text(plain(texts.orderNumber(order.code)), RIGHT, 26, { align: "right" });
  doc.text(plain(texts.placedOn(formatDate(order.createdAt))), RIGHT, 31, { align: "right" });
  doc.setDrawColor(...ACCENT).setLineWidth(0.7);
  doc.line(MARGIN, 36, RIGHT, 36);

  const blockTitle = (label: string, x: number, y: number) => {
    doc
      .setFont("helvetica", "bold")
      .setFontSize(8.5)
      .setTextColor(...INK_SOFT);
    doc.text(label.toUpperCase(), x, y);
  };
  const blockLines = (lines: string[], x: number, y: number) => {
    doc
      .setFont("helvetica", "normal")
      .setFontSize(10)
      .setTextColor(...INK);
    const wrapped = lines.flatMap((line) => doc.splitTextToSize(plain(line), COLUMN_WIDTH));
    wrapped.forEach((line, index) => doc.text(String(line), x, y + index * 5));
    return y + wrapped.length * 5;
  };

  const top = 46;
  const rightX = MARGIN + COLUMN_WIDTH + COLUMN_GAP;
  blockTitle(texts.shipTo, MARGIN, top);
  const shipEnd = order.deliveryAddress
    ? blockLines(
        addressLines(order.deliveryAddress, countryNameOf(order.deliveryAddress.country, language)),
        MARGIN,
        top + 6,
      )
    : top + 6;
  let paymentEnd = top + 6;
  if (order.payment) {
    blockTitle(texts.payment, rightX, top);
    const detail = paymentDetail(order.payment, texts);
    paymentEnd = blockLines(
      [paymentMethodLabel(order.payment.method, texts), ...(detail ? [detail] : [])],
      rightX,
      top + 6,
    );
  }

  let tableEnd = 0;
  autoTable(doc, {
    startY: Math.max(shipEnd, paymentEnd) + 6,
    margin: { left: MARGIN, right: MARGIN, bottom: 22 },
    head: [[texts.pdf.item, texts.pdf.quantity, texts.pdf.unitPrice, texts.pdf.lineTotal]],
    body: order.lines.map((line) => [
      line.sizeLabel ? `${line.name}\n${line.sizeLabel}` : line.name,
      String(line.quantity),
      money(line.unitCents),
      money(line.lineCents),
    ]),
    theme: "plain",
    styles: {
      font: "helvetica",
      fontSize: 9.5,
      textColor: INK,
      cellPadding: { top: 3.2, bottom: 3.2, left: 3, right: 3 },
      lineWidth: 0,
      valign: "top",
    },
    headStyles: { fillColor: ACCENT, textColor: WHITE, fontStyle: "bold", fontSize: 9 },
    alternateRowStyles: { fillColor: SAND_LIGHT },
    columnStyles: {
      0: { cellWidth: "auto" },
      1: { halign: "right", cellWidth: 18 },
      2: { halign: "right", cellWidth: 30 },
      3: { halign: "right", cellWidth: 30, fontStyle: "bold" },
    },
    didParseCell: (cell) => {
      if (cell.section === "head" && cell.column.index > 0) cell.cell.styles.halign = "right";
    },
    didDrawPage: (data) => {
      tableEnd = data.cursor?.y ?? tableEnd;
    },
    didDrawCell: (cell) => {
      if (cell.section === "body") {
        doc.setDrawColor(...BORDER).setLineWidth(0.2);
        doc.line(
          cell.cell.x,
          cell.cell.y + cell.cell.height,
          cell.cell.x + cell.cell.width,
          cell.cell.y + cell.cell.height,
        );
      }
    },
  });

  const rows: { label: string; value: string; strong: boolean }[] = [
    { label: texts.subtotal, value: money(order.subtotalCents), strong: false },
    { label: texts.shipping, value: money(order.shippingCents), strong: false },
    ...(showTax(order.taxCents)
      ? [{ label: texts.tax, value: money(order.taxCents), strong: false }]
      : []),
    { label: texts.total, value: money(order.totalCents), strong: true },
  ];
  const boxHeight = rows.length * SUMMARY_ROW_HEIGHT + SUMMARY_TOP_PADDING;
  let y = tableEnd + 10;
  if (y + boxHeight > PAGE_HEIGHT - 24) {
    doc.addPage();
    y = 24;
  }
  const boxX = RIGHT - SUMMARY_WIDTH;
  doc
    .setFillColor(...SAND)
    .setDrawColor(...BORDER)
    .setLineWidth(0.2);
  doc.roundedRect(boxX, y, SUMMARY_WIDTH, boxHeight, 2, 2, "FD");
  rows.forEach((row, index) => {
    const rowY = y + 8 + index * SUMMARY_ROW_HEIGHT;
    doc
      .setFont(row.strong ? "times" : "helvetica", row.strong ? "bold" : "normal")
      .setFontSize(row.strong ? 13 : 10)
      .setTextColor(...(row.strong ? INK : INK_SOFT));
    doc.text(plain(row.label), boxX + 4, rowY);
    doc.setTextColor(...(row.strong ? ACCENT : INK));
    doc.text(row.value, RIGHT - 4, rowY, { align: "right" });
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...BORDER).setLineWidth(0.2);
    doc.line(MARGIN, PAGE_HEIGHT - 16, RIGHT, PAGE_HEIGHT - 16);
    doc
      .setFont("helvetica", "normal")
      .setFontSize(8.5)
      .setTextColor(...INK_SOFT);
    doc.text(`${AUTHOR} · ${FOOTER_TEXT}`, MARGIN, PAGE_HEIGHT - 10);
    doc.text(`${page} / ${pages}`, RIGHT, PAGE_HEIGHT - 10, { align: "right" });
  }

  return { blob: doc.output("blob"), fileName: orderDetailsFileName(order.code) };
};
