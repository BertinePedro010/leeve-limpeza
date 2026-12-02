import { loadCancellationsReport } from "@/lib/report-loaders/cancellations";
import { cancellationsToExport } from "@/lib/report-export/to-rows";
import { buildReportWorkbook } from "@/lib/report-xlsx/engine";
import { filterLinesFromUrl } from "@/lib/report-filters";
import { handleAuthzError } from "@/lib/authz";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadCancellationsReport(url);
    const def = cancellationsToExport(data);
    const buffer = await buildReportWorkbook(def, { title: def.title, filterLines: filterLinesFromUrl(url) });
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="relatorio-cancelamentos.xlsx"',
        "Content-Length": String(buffer.length),
      },
    });
  } catch (error) {
    return handleAuthzError(error);
  }
}
