// Builds a well-formed, UTF-8 XML document from the format-agnostic
// ExportDef (lib/report-export/to-rows.ts). Uses xmlbuilder2's element/text
// API throughout - every value goes through .txt(), which escapes XML
// special characters automatically, so this file never concatenates raw
// strings into markup (the exact "unsafe hand-rolled XML" the feature
// request calls out to avoid).
import { create } from "xmlbuilder2";
import type { XMLBuilder } from "xmlbuilder2/lib/interfaces";
import type { ExportCellType, ExportDef } from "@/lib/report-export/to-rows";

export interface XmlMeta {
  title: string;
  /** "Label: value" lines, same ones shown in the PDF/Excel header - split back into a Filial/Periodo/Filtros block below. */
  filterLines: string[];
}

// Column headers are human sentences ("Total de registros", "Valor
// unit.") - XML element names must start with a letter/underscore and
// contain only name characters, so this splits on word boundaries and
// rejoins as PascalCase ("TotalDeRegistros", "ValorUnit") instead of just
// stripping the separators (which would collapse into an unreadable run
// like "Totalderegistros").
function sanitizeTag(name: string): string {
  const words = name.match(/[A-Za-z0-9]+/g) ?? [];
  if (words.length === 0) return "Campo";
  const pascal = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
  return /^[0-9]/.test(pascal) ? `_${pascal}` : pascal;
}

function formatValue(type: ExportCellType, value: unknown): string | null {
  if (value == null) return null;
  if (type === "date") return new Date(value as string).toISOString().slice(0, 10);
  if (type === "datetime") return new Date(value as string).toISOString();
  if (type === "money") return Number(value).toFixed(2);
  if (type === "number") return String(Number(value));
  return String(value);
}

function appendValueField(parent: XMLBuilder, tag: string, type: ExportCellType, value: unknown): void {
  const formatted = formatValue(type, value);
  const el = parent.ele(sanitizeTag(tag));
  if (formatted == null) {
    el.att("nil", "true");
  } else {
    el.txt(formatted);
  }
}

export function buildReportXml(def: ExportDef, meta: XmlMeta): string {
  const root = create({ version: "1.0", encoding: "UTF-8" }).ele("Relatorio");

  const identificacao = root.ele("Identificacao");
  identificacao.ele("Sistema").txt("LeeveLimpeza");
  identificacao.ele("Tipo").txt(def.title);
  identificacao.ele("DataGeracao").txt(new Date().toISOString());
  if (meta.filterLines.length > 0) {
    const filtros = identificacao.ele("Filtros");
    for (const line of meta.filterLines) {
      const sep = line.indexOf(":");
      const label = sep === -1 ? line : line.slice(0, sep).trim();
      const value = sep === -1 ? "" : line.slice(sep + 1).trim();
      filtros.ele("Filtro").att("nome", label).txt(value);
    }
  }

  const resumo = root.ele("Resumo");
  for (const item of def.summary) {
    appendValueField(resumo, item.label, item.type, item.value);
  }

  const registros = root.ele("Registros");
  registros.att("total", String(def.rows.length));
  for (const row of def.rows) {
    const record = registros.ele(def.recordTag);
    for (const col of def.columns) {
      appendValueField(record, col.header, col.type, row[col.key]);
    }
  }

  return root.end({ prettyPrint: true });
}
