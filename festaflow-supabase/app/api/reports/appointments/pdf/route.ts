import { loadAppointmentsReport } from "@/lib/report-loaders/appointments";
import { buildAppointmentsReportPdf } from "@/lib/report-pdf/builders";
import { filterLinesFromUrl, withResolvedPeriod } from "@/lib/report-filters";
import { handleAuthzError } from "@/lib/authz";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadAppointmentsReport(url);
    const filterLines = withResolvedPeriod(filterLinesFromUrl(url), data.period.from, data.period.to);
    const buffer = await buildAppointmentsReportPdf(data, { title: "Atendimentos", filterLines });
    return new Response(new Uint8Array(buffer), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="relatorio-atendimentos.pdf"', "Content-Length": String(buffer.length) },
    });
  } catch (error) {
    return handleAuthzError(error);
  }
}
