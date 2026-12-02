import { loadOsReport } from "@/lib/report-loaders/os";
import { buildOsReportPdf } from "@/lib/report-pdf/builders";
import { filterLinesFromUrl } from "@/lib/report-pdf/engine";
import { handleAuthzError } from "@/lib/authz";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadOsReport(url);
    const buffer = await buildOsReportPdf(data, { title: "Ordens de Servico", filterLines: filterLinesFromUrl(url) });
    return new Response(new Uint8Array(buffer), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="relatorio-os.pdf"', "Content-Length": String(buffer.length) },
    });
  } catch (error) {
    return handleAuthzError(error);
  }
}
