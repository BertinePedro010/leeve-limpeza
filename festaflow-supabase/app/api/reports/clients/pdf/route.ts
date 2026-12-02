import { loadClientsReport } from "@/lib/report-loaders/clients";
import { buildClientsReportPdf } from "@/lib/report-pdf/builders";
import { filterLinesFromUrl } from "@/lib/report-pdf/engine";
import { handleAuthzError } from "@/lib/authz";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadClientsReport(url);
    const buffer = await buildClientsReportPdf(data, { title: "Por Cliente", filterLines: filterLinesFromUrl(url) });
    return new Response(new Uint8Array(buffer), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="relatorio-clientes.pdf"', "Content-Length": String(buffer.length) },
    });
  } catch (error) {
    return handleAuthzError(error);
  }
}
