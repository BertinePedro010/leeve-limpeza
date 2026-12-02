// Builds a professional, two-sheet .xlsx workbook ("Resumo" + "Dados") from
// the format-agnostic ExportDef (lib/report-export/to-rows.ts) - read-only
// by construction: this file only ever reads the already-fetched report
// data and writes cells, it never touches Prisma or any mutable state.
import ExcelJS from "exceljs";
import type { ExportCellType, ExportColumn, ExportDef, SummaryItem } from "@/lib/report-export/to-rows";

export interface XlsxMeta {
  title: string;
  filterLines: string[];
}

const BRAND_FONT = { name: "Calibri", color: { argb: "FF0F172A" } };
const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
const HEADER_FONT: Partial<ExcelJS.Font> = { name: "Calibri", bold: true, color: { argb: "FFFFFFFF" } };
const ALT_ROW_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFE2E8F0" } },
  bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
  left: { style: "thin", color: { argb: "FFE2E8F0" } },
  right: { style: "thin", color: { argb: "FFE2E8F0" } },
};

function numFmtFor(type: ExportCellType): string | undefined {
  switch (type) {
    case "money": return '"R$" #,##0.00';
    case "date": return "dd/mm/yyyy";
    case "datetime": return "dd/mm/yyyy hh:mm";
    default: return undefined;
  }
}

function cellValue(type: ExportCellType, value: unknown): unknown {
  if (value == null) return null;
  if (type === "date" || type === "datetime") return new Date(value as string | number | Date);
  if (type === "money" || type === "number") return Number(value);
  return String(value);
}

function addBrandHeader(ws: ExcelJS.Worksheet, meta: XlsxMeta, lastCol: number): number {
  let row = 1;
  ws.mergeCells(row, 1, row, lastCol);
  const brand = ws.getCell(row, 1);
  brand.value = "LEVVE Limpeza";
  brand.font = { ...BRAND_FONT, bold: true, size: 16 };
  row++;

  ws.mergeCells(row, 1, row, lastCol);
  const titleCell = ws.getCell(row, 1);
  titleCell.value = `Relatorio: ${meta.title}`;
  titleCell.font = { ...BRAND_FONT, size: 11 };
  row++;

  ws.mergeCells(row, 1, row, lastCol);
  const generatedCell = ws.getCell(row, 1);
  generatedCell.value = `Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`;
  generatedCell.font = { name: "Calibri", italic: true, size: 9, color: { argb: "FF64748B" } };
  row++;
  row++; // blank spacer row

  for (const line of meta.filterLines) {
    ws.mergeCells(row, 1, row, lastCol);
    const cell = ws.getCell(row, 1);
    cell.value = line;
    cell.font = { name: "Calibri", size: 10, color: { argb: "FF334155" } };
    row++;
  }
  row++; // blank spacer row
  return row;
}

function buildResumoSheet(wb: ExcelJS.Workbook, meta: XlsxMeta, summary: SummaryItem[]): void {
  const ws = wb.addWorksheet("Resumo", { properties: { defaultColWidth: 22 } });
  ws.getColumn(1).width = 34;
  ws.getColumn(2).width = 24;
  let row = addBrandHeader(ws, meta, 2);
  if (summary.length === 0) return;

  const headerRow = ws.getRow(row);
  headerRow.getCell(1).value = "Indicador";
  headerRow.getCell(2).value = "Valor";
  for (let c = 1; c <= 2; c++) {
    const cell = headerRow.getCell(c);
    cell.font = HEADER_FONT;
    cell.fill = HEADER_FILL;
    cell.border = THIN_BORDER;
  }
  row++;

  summary.forEach((item, i) => {
    const r = ws.getRow(row);
    const labelCell = r.getCell(1);
    const valueCell = r.getCell(2);
    labelCell.value = item.label;
    labelCell.font = { name: "Calibri", bold: true };
    valueCell.value = cellValue(item.type, item.value) as ExcelJS.CellValue;
    valueCell.font = { name: "Calibri", bold: true };
    const fmt = numFmtFor(item.type);
    if (fmt) valueCell.numFmt = fmt;
    valueCell.alignment = { horizontal: item.type === "money" || item.type === "number" ? "right" : "left" };
    if (i % 2 === 1) { labelCell.fill = ALT_ROW_FILL; valueCell.fill = ALT_ROW_FILL; }
    labelCell.border = THIN_BORDER;
    valueCell.border = THIN_BORDER;
    row++;
  });
}

function buildDadosSheet(wb: ExcelJS.Workbook, meta: XlsxMeta, columns: ExportColumn[], rows: Array<Record<string, unknown>>): void {
  const ws = wb.addWorksheet("Dados");
  const headerRowIndex = addBrandHeader(ws, meta, columns.length);

  columns.forEach((col, i) => {
    ws.getColumn(i + 1).width = col.width ?? Math.max(col.header.length + 4, 12);
  });

  const headerRow = ws.getRow(headerRowIndex);
  columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = HEADER_FONT;
    cell.fill = HEADER_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: "middle" };
  });

  if (rows.length === 0) {
    const msgRow = ws.getRow(headerRowIndex + 1);
    ws.mergeCells(headerRowIndex + 1, 1, headerRowIndex + 1, columns.length);
    msgRow.getCell(1).value = "Nenhum registro encontrado para os filtros selecionados.";
    msgRow.getCell(1).font = { name: "Calibri", italic: true, color: { argb: "FF64748B" } };
  } else {
    rows.forEach((row, rIdx) => {
      const sheetRow = ws.getRow(headerRowIndex + 1 + rIdx);
      columns.forEach((col, cIdx) => {
        const cell = sheetRow.getCell(cIdx + 1);
        cell.value = cellValue(col.type, row[col.key]) as ExcelJS.CellValue;
        const fmt = numFmtFor(col.type);
        if (fmt) cell.numFmt = fmt;
        cell.alignment = { horizontal: col.type === "money" || col.type === "number" ? "right" : "left", vertical: "top", wrapText: col.type === "text" };
        cell.border = THIN_BORDER;
        if (rIdx % 2 === 1) cell.fill = ALT_ROW_FILL;
      });
    });
  }

  // Freeze everything up to and including the header row, and let the user
  // filter/sort every column - exactly the two interactions a real
  // business spreadsheet needs, neither available in the PDF. The filter
  // range must extend through the LAST DATA ROW (not just the header row)
  // for Excel to build a real `_xlnm._FilterDatabase` over the data - a
  // header-only range shows the dropdown arrows but doesn't reliably filter
  // the rows beneath it.
  ws.views = [{ state: "frozen", ySplit: headerRowIndex }];
  if (rows.length > 0) {
    ws.autoFilter = { from: { row: headerRowIndex, column: 1 }, to: { row: headerRowIndex + rows.length, column: columns.length } };
  }
}

export async function buildReportWorkbook(def: ExportDef, meta: XlsxMeta): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "LeeveLimpeza";
  wb.created = new Date();
  // "Dados" first so it's the sheet that's active/visible when the file
  // opens (ExcelJS/Excel default to the first-added sheet) - "Resumo" is
  // a reference the user flips to, not the first thing they need to see.
  buildDadosSheet(wb, meta, def.columns, def.rows);
  buildResumoSheet(wb, meta, def.summary);
  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
