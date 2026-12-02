import { loadEmployeesReport } from "@/lib/report-loaders/employees";
import { employeesToExport } from "@/lib/report-export/to-rows";
import { buildReportXml } from "@/lib/report-xml/engine";
import { filterLinesFromUrl } from "@/lib/report-filters";
import { handleAuthzError } from "@/lib/authz";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadEmployeesReport(url);
    const def = employeesToExport(data);
    const xml = buildReportXml(def, { title: def.title, filterLines: filterLinesFromUrl(url) });
    return new Response(xml, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Content-Disposition": 'attachment; filename="relatorio-funcionarios.xml"',
      },
    });
  } catch (error) {
    return handleAuthzError(error);
  }
}
