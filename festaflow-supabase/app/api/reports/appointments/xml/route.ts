import { loadAppointmentsReport } from "@/lib/report-loaders/appointments";
import { appointmentsToExport } from "@/lib/report-export/to-rows";
import { buildReportXml } from "@/lib/report-xml/engine";
import { filterLinesFromUrl } from "@/lib/report-filters";
import { handleAuthzError } from "@/lib/authz";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadAppointmentsReport(url);
    const def = appointmentsToExport(data);
    const xml = buildReportXml(def, { title: def.title, filterLines: filterLinesFromUrl(url) });
    return new Response(xml, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Content-Disposition": 'attachment; filename="relatorio-atendimentos.xml"',
      },
    });
  } catch (error) {
    return handleAuthzError(error);
  }
}
