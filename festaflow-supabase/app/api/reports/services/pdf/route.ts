import { loadServicesReport } from "@/lib/report-loaders/services";
import { buildServicesReportPdf } from "@/lib/report-pdf/builders";
import { filterLinesFromUrl } from "@/lib/report-pdf/engine";
import { handleAuthzError } from "@/lib/authz";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadServicesReport(url);
    const buffer = await buildServicesReportPdf(data, { title: "Servicos prestados", filterLines: filterLinesFromUrl(url) });
    return new Response(new Uint8Array(buffer), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="relatorio-servicos.pdf"', "Content-Length": String(buffer.length) },
    });
  } catch (error) {
    return handleAuthzError(error);
  }
}
