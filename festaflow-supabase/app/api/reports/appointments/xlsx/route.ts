import { loadAppointmentsReport } from "@/lib/report-loaders/appointments";
import { appointmentsToExport } from "@/lib/report-export/to-rows";
import { buildReportWorkbook } from "@/lib/report-xlsx/engine";
import { filterLinesFromUrl, withResolvedPeriod } from "@/lib/report-filters";
import { handleAuthzError } from "@/lib/authz";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadAppointmentsReport(url);
    const def = appointmentsToExport(data);
    const filterLines = withResolvedPeriod(filterLinesFromUrl(url), data.period.from, data.period.to);
    const buffer = await buildReportWorkbook(def, { title: def.title, filterLines });
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="relatorio-atendimentos.xlsx"',
        "Content-Length": String(buffer.length),
      },
    });
  } catch (error) {
    return handleAuthzError(error);
  }
}
