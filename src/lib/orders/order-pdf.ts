import logoUrl from "@/assets/logo-memoria-transparent.png";
import { formatDate, formatMoney } from "@/lib/format";
import {
  deliveryMethodLabels,
  lineTotalCents,
  OrderStatus,
  paymentTermsLabels,
  type OrderDetail,
} from "@/lib/orders/types";

export type OrderDocumentKind = "quote" | "order";

export const documentKindLabels: Record<OrderDocumentKind, string> = {
  quote: "Orçamento",
  order: "Pedido",
};

type Rgb = [number, number, number];

// Brand colours (docs/brand_book), as the PDF needs them: red, green, blue.
const TINTA: Rgb = [70, 48, 31];
const TINTA_SUAVE: Rgb = [138, 108, 82];
const TERRACOTA: Rgb = [217, 65, 46];
const AREIA: Rgb = [245, 239, 231];
const AREIA_CLARA: Rgb = [251, 247, 240];
const BORDA: Rgb = [228, 216, 198];

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 16;
const RIGHT = PAGE_WIDTH - MARGIN;

/** Prices come out of `Intl` with non-breaking spaces, which the PDF fonts draw badly. */
const NBSP = new RegExp(`[${String.fromCharCode(160, 8239)}]`, "g");
const plain = (text: string) => text.replace(NBSP, " ");
const money = (cents: number) => plain(formatMoney(cents));

/** The logo as a data URL with its size, so it keeps its proportions on the page. */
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

/**
 * The quote or the order as a PDF ready to send: logo, who it is for, the lines with their values,
 * the totals and a free note. Costs and internal notes are never part of it. The PDF libraries load
 * only when a file is made, so the rest of the page does not carry them.
 */
export const buildOrderPdf = async (
  order: OrderDetail,
  options: { kind: OrderDocumentKind; notes: string },
): Promise<{ blob: Blob; fileName: string }> => {
  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    loadLogo(),
  ]);

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const title = `${documentKindLabels[options.kind]} ${order.number}`;
  doc.setProperties({ title, author: "Memoria Print", subject: title });

  // Header ------------------------------------------------------------------
  if (logo) {
    const height = 15;
    doc.addImage(logo.dataUrl, "PNG", MARGIN, 12, (logo.width / logo.height) * height, height);
  } else {
    doc
      .setFont("times", "bold")
      .setFontSize(16)
      .setTextColor(...TINTA);
    doc.text("Memoria Print", MARGIN, 22);
  }
  doc
    .setFont("times", "bold")
    .setFontSize(21)
    .setTextColor(...TINTA);
  doc.text(title, RIGHT, 21, { align: "right" });
  doc
    .setFont("helvetica", "normal")
    .setFontSize(9)
    .setTextColor(...TINTA_SUAVE);
  doc.text(`Emitido em ${plain(formatDate(new Date()))}`, RIGHT, 27, { align: "right" });
  doc.setDrawColor(...TERRACOTA).setLineWidth(0.7);
  doc.line(MARGIN, 33, RIGHT, 33);

  // Who and when ---------------------------------------------------------------
  const info: [string, string][] = [
    ["Cliente", order.customer?.name ?? "—"],
    ["Prazo", order.dueDate ? plain(formatDate(order.dueDate)) : "a combinar"],
    ["Entrega", deliveryMethodLabels[order.deliveryMethod]],
    ["Pagamento", order.paymentTerms ? paymentTermsLabels[order.paymentTerms] : "a combinar"],
  ];
  info.forEach(([label, value], index) => {
    const x = index % 2 === 0 ? MARGIN : PAGE_WIDTH / 2 + 4;
    const y = 42 + Math.floor(index / 2) * 12;
    doc
      .setFont("helvetica", "normal")
      .setFontSize(8.5)
      .setTextColor(...TINTA_SUAVE);
    doc.text(label.toUpperCase(), x, y);
    doc
      .setFont("helvetica", "bold")
      .setFontSize(11)
      .setTextColor(...TINTA);
    doc.text(doc.splitTextToSize(value, 80) as string[], x, y + 5.5);
  });

  // Lines ---------------------------------------------------------------------
  const lines = order.lines.filter((line) => line.quantity > line.cancelled);
  autoTable(doc, {
    startY: 68,
    margin: { left: MARGIN, right: MARGIN, bottom: 22 },
    head: [["Item", "Qtd.", "Unitário", "Desconto", "Total"]],
    body: lines.map((line) => [
      `${line.productName}\n${line.description}`,
      String(line.quantity - line.cancelled),
      money(line.unitPriceCents),
      line.discountCents > 0 ? money(line.discountCents) : "—",
      money(lineTotalCents(line)),
    ]),
    theme: "plain",
    styles: {
      font: "helvetica",
      fontSize: 9.5,
      textColor: TINTA,
      cellPadding: { top: 3.2, bottom: 3.2, left: 3, right: 3 },
      lineColor: BORDA,
      lineWidth: 0,
      valign: "top",
    },
    headStyles: {
      fillColor: TERRACOTA,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 9,
    },
    alternateRowStyles: { fillColor: AREIA_CLARA },
    columnStyles: {
      0: { cellWidth: "auto" },
      1: { halign: "right", cellWidth: 16 },
      2: { halign: "right", cellWidth: 28 },
      3: { halign: "right", cellWidth: 28 },
      4: { halign: "right", cellWidth: 28, fontStyle: "bold" },
    },
    didParseCell: (cell) => {
      if (cell.section === "head" && cell.column.index > 0) cell.cell.styles.halign = "right";
    },
    didDrawCell: (cell) => {
      // A thin line under each row, like the table on the page.
      if (cell.section === "body") {
        doc.setDrawColor(...BORDA).setLineWidth(0.2);
        doc.line(
          cell.cell.x,
          cell.cell.y + cell.cell.height,
          cell.cell.x + cell.cell.width,
          cell.cell.y + cell.cell.height,
        );
      }
    },
  });

  // Totals ----------------------------------------------------------------------
  const table = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
  let y = (table?.finalY ?? 90) + 10;
  if (y > PAGE_HEIGHT - 70) {
    doc.addPage();
    y = 24;
  }

  const total = order.status === OrderStatus.Draft ? order.agreedCents : order.currentCents;
  doc
    .setFillColor(...AREIA)
    .setDrawColor(...BORDA)
    .setLineWidth(0.2);
  const boxHeight = order.depositCents > 0 ? 24 : 15;
  doc.roundedRect(RIGHT - 78, y - 6, 78, boxHeight, 2, 2, "FD");
  doc
    .setFont("times", "bold")
    .setFontSize(14)
    .setTextColor(...TINTA);
  doc.text("Total", RIGHT - 74, y + 2);
  doc.setTextColor(...TERRACOTA);
  doc.text(money(total), RIGHT - 4, y + 2, { align: "right" });
  if (order.depositCents > 0) {
    doc
      .setFont("helvetica", "normal")
      .setFontSize(10)
      .setTextColor(...TINTA_SUAVE);
    doc.text("Sinal combinado", RIGHT - 74, y + 11);
    doc.setFont("helvetica", "bold").setTextColor(...TINTA);
    doc.text(money(order.depositCents), RIGHT - 4, y + 11, { align: "right" });
  }
  y += boxHeight + 6;

  // Free note -------------------------------------------------------------------------
  const notes = options.notes.trim();
  if (notes) {
    doc
      .setFont("helvetica", "normal")
      .setFontSize(10)
      .setTextColor(...TINTA);
    const wrapped = doc.splitTextToSize(notes, RIGHT - MARGIN - 10) as string[];
    const height = wrapped.length * 4.8 + 14;
    if (y + height > PAGE_HEIGHT - 24) {
      doc.addPage();
      y = 24;
    }
    doc
      .setFillColor(...AREIA_CLARA)
      .setDrawColor(...BORDA)
      .setLineWidth(0.2);
    doc.roundedRect(MARGIN, y, RIGHT - MARGIN, height, 2, 2, "FD");
    doc
      .setFont("helvetica", "bold")
      .setFontSize(8.5)
      .setTextColor(...TINTA_SUAVE);
    doc.text("OBSERVAÇÕES", MARGIN + 5, y + 7);
    doc
      .setFont("helvetica", "normal")
      .setFontSize(10)
      .setTextColor(...TINTA);
    doc.text(wrapped, MARGIN + 5, y + 13);
  }

  // Footer on every page ---------------------------------------------------------------
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...BORDA).setLineWidth(0.2);
    doc.line(MARGIN, PAGE_HEIGHT - 16, RIGHT, PAGE_HEIGHT - 16);
    doc
      .setFont("helvetica", "normal")
      .setFontSize(8.5)
      .setTextColor(...TINTA_SUAVE);
    doc.text("Memoria Print · memoriaprint.pt", MARGIN, PAGE_HEIGHT - 10);
    doc.text(`${page} / ${pages}`, RIGHT, PAGE_HEIGHT - 10, { align: "right" });
  }

  return {
    blob: doc.output("blob"),
    fileName: `${options.kind === "quote" ? "orcamento" : "pedido"}-${order.number}.pdf`,
  };
};
