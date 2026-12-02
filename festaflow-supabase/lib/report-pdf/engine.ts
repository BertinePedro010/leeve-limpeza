// Generic, reusable PDF engine for the Relatorios module - built on pdfkit
// (already a project dependency, see lib/pdf.ts which builds the single-OS
// PDF the same way). This is deliberately NOT a screenshot/print of the
// on-screen table: every page is laid out from measured text, with the
// table header repeated on each page and rows never split across a page
// break (see pageBreakIfNeeded + measureRowHeight below).
//
// Mirrors lib/pdf.ts's own patterns (bufferPages + a final pass over
// bufferedPageRange() to stamp "Pagina X de N", explicit `height` on the
// footer text call to stop PDFKit's LineWrapper from treating it as
// overflowing content and silently adding a blank trailing page) so both
// PDF generators behave identically under the same library quirks.
import PDFDocument from "pdfkit";

export const PAGE_MARGIN = 50;
const HEADER_FONT_SIZE = 9;
const ROW_FONT_SIZE = 9;
const ROW_PADDING = 6;
const MIN_ROW_HEIGHT = 16;

export type Align = "left" | "right" | "center";
export interface ColumnSpec {
  label: string;
  weight: number;
  align?: Align;
}
export interface LaidOutColumn extends ColumnSpec {
  x: number;
  width: number;
}

export interface ReportPdfMeta {
  title: string;
  filterLines: string[];
}

/** The frontend sends the exact same filter labels it shows on screen (ReportsView's printFilters) as one newline-joined `filterSummary` param - display-only, never used for the actual query, so the PDF header text always matches what the user selected without a second set of label-lookup queries. */
export function filterLinesFromUrl(url: URL): string[] {
  const raw = url.searchParams.get("filterSummary");
  return raw ? raw.split("\n").filter(Boolean) : [];
}

/** Creates the document and wires up buffering immediately - callers draw into `doc`, then await `done` after finalizeReportPdf(). */
export function createReportDoc(landscape: boolean): { doc: PDFKit.PDFDocument; done: Promise<Buffer> } {
  const doc = new PDFDocument({ size: "A4", layout: landscape ? "landscape" : "portrait", margin: PAGE_MARGIN, bufferPages: true });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  return { doc, done };
}

export function contentBounds(doc: PDFKit.PDFDocument): { left: number; right: number; width: number } {
  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  return { left, right, width: right - left };
}

export function drawReportHeader(doc: PDFKit.PDFDocument, meta: ReportPdfMeta): void {
  const { left, width } = contentBounds(doc);
  doc.font("Helvetica-Bold").fontSize(18).fillColor("#000").text("LeeveLimpeza", left, doc.y, { width });
  doc.font("Helvetica").fontSize(10).fillColor("#555").text(`Relatorio: ${meta.title}`, { width });
  doc.font("Helvetica").fontSize(8).fillColor("#888").text(`Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`, { width });
  doc.fillColor("#000");
  doc.moveDown(0.6);
  doc.font("Helvetica").fontSize(9).fillColor("#333");
  for (const line of meta.filterLines) doc.text(line, { width });
  doc.fillColor("#000");
  doc.moveDown(0.4);
  const { right } = contentBounds(doc);
  doc.moveTo(left, doc.y).lineTo(right, doc.y).strokeColor("#ddd").stroke();
  doc.moveDown(0.6);
}

/** Highlighted key figures ("Resumo financeiro") drawn right under the header, before the data table - skipped entirely when `lines` is empty (not every report type has one). */
export function drawSummaryLines(doc: PDFKit.PDFDocument, lines: string[]): void {
  if (lines.length === 0) return;
  const { left, width } = contentBounds(doc);
  doc.font("Helvetica-Bold").fontSize(10).fillColor("#0f172a");
  for (const line of lines) doc.text(line, left, doc.y, { width });
  doc.fillColor("#000");
  doc.moveDown(0.6);
}

// A fixed gutter between every column, subtracted from the usable width
// before it is divided by weight - without it, a right-aligned column
// (e.g. a count) sits flush against the left-aligned column right after it
// with zero gap, so their text visually touches ("3-" for a count of 3 next
// to a "-" payment label, headers reading "Atend.Pagamento"). Independent of
// which columns are left/right-aligned, this guarantees real whitespace
// between any two adjacent columns.
const COLUMN_GUTTER = 10;

export function layoutColumns(doc: PDFKit.PDFDocument, columns: ColumnSpec[]): LaidOutColumn[] {
  const { left, width } = contentBounds(doc);
  const totalWeight = columns.reduce((sum, c) => sum + c.weight, 0);
  const usableWidth = width - COLUMN_GUTTER * (columns.length - 1);
  let x = left;
  return columns.map((c) => {
    const colWidth = (c.weight / totalWeight) * usableWidth;
    const laid: LaidOutColumn = { ...c, x, width: colWidth };
    x += colWidth + COLUMN_GUTTER;
    return laid;
  });
}

/** Adds a page when `neededHeight` would overflow the current page. Returns true if it broke. */
export function pageBreakIfNeeded(doc: PDFKit.PDFDocument, neededHeight: number): boolean {
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + neededHeight <= bottom) return false;
  doc.addPage();
  return true;
}

function drawTableHeader(doc: PDFKit.PDFDocument, cols: LaidOutColumn[]): void {
  const { left, right } = contentBounds(doc);
  const y = doc.y;
  doc.font("Helvetica-Bold").fontSize(HEADER_FONT_SIZE).fillColor("#000");
  for (const col of cols) doc.text(col.label, col.x, y, { width: col.width, align: col.align ?? "left" });
  doc.y = y + MIN_ROW_HEIGHT;
  doc.moveTo(left, doc.y).lineTo(right, doc.y).strokeColor("#999").stroke();
  doc.moveDown(0.3);
}

/** Full height this row's wrapped text actually needs - the row is never drawn shorter than this, so no column's text can get clipped. */
function measureRowHeight(doc: PDFKit.PDFDocument, cols: LaidOutColumn[], values: string[]): number {
  doc.font("Helvetica").fontSize(ROW_FONT_SIZE);
  let maxHeight = 0;
  cols.forEach((col, i) => {
    const h = doc.heightOfString(values[i] ?? "-", { width: col.width });
    if (h > maxHeight) maxHeight = h;
  });
  return Math.max(maxHeight, MIN_ROW_HEIGHT) + ROW_PADDING;
}

function drawTableRow(doc: PDFKit.PDFDocument, cols: LaidOutColumn[], values: string[], rowHeight: number, muted: boolean): void {
  const y = doc.y;
  doc.font("Helvetica").fontSize(ROW_FONT_SIZE).fillColor(muted ? "#999" : "#000");
  cols.forEach((col, i) => {
    doc.text(values[i] ?? "-", col.x, y, { width: col.width, align: col.align ?? "left" });
  });
  doc.fillColor("#000");
  doc.y = y + rowHeight;
}

/**
 * Draws the full data table: header + every row, breaking pages as needed
 * and re-drawing the header on each new page. `rows[i]` must align 1:1 with
 * `cols` (same length/order). Never truncates - every row in `rows` is drawn,
 * however many pages that takes (see each report-pdf builder: the rows array
 * is always the SAME array the JSON report returns, never a sliced/limited
 * copy).
 */
export function drawTable(doc: PDFKit.PDFDocument, cols: LaidOutColumn[], rows: string[][], opts?: { rowMuted?: (index: number) => boolean }): void {
  if (rows.length === 0) {
    doc.font("Helvetica").fontSize(10).fillColor("#888").text("Nenhum registro encontrado para os filtros selecionados.", { width: contentBounds(doc).width });
    doc.fillColor("#000");
    doc.moveDown(0.5);
    return;
  }
  drawTableHeader(doc, cols);
  rows.forEach((values, index) => {
    const rowHeight = measureRowHeight(doc, cols, values);
    if (pageBreakIfNeeded(doc, rowHeight)) drawTableHeader(doc, cols);
    drawTableRow(doc, cols, values, rowHeight, opts?.rowMuted?.(index) ?? false);
  });
  doc.moveDown(0.4);
}

/** Stamps "Pagina X de N" + a running header on every page, then ends the stream. Must be the very last call before awaiting `done`. */
export function finalizeReportPdf(doc: PDFKit.PDFDocument, runningHeader: string): void {
  const { left, width } = contentBounds(doc);
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const pageNumber = i - range.start + 1;
    if (pageNumber > 1) {
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#555").text(runningHeader, left, 20, { width, height: 16, lineBreak: false });
      doc.fillColor("#000");
    }
    doc.font("Helvetica").fontSize(8).fillColor("#888").text(
      `${runningHeader}  -  Pagina ${pageNumber} de ${range.count}`,
      left,
      doc.page.height - 30,
      { width, height: 16, align: "center", lineBreak: false }
    );
    doc.fillColor("#000");
  }
  doc.end();
}

export function money(value: number | string | null | undefined): string {
  if (value == null) return "-";
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Date-only fields (e.g. Appointment.date) are stored as UTC midnight with no time component - must be read back with timeZone:"UTC" or the calendar day shifts back a day for any timezone behind UTC (same rule as components/ui.tsx's dateOnlyLabel). */
export function dateOnlyLabel(value: Date | string | null | undefined): string {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

/** Real timestamps (createdAt, cancelledAt...) carry a genuine instant - formatted explicitly in the Brazil timezone so a server running in UTC (Vercel) never prints a time 3h off from what the user expects. */
export function dateTimeLabel(value: Date | string | null | undefined): string {
  if (!value) return "-";
  return new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export function cellText(value: unknown): string {
  return value == null || value === "" ? "-" : String(value);
}
