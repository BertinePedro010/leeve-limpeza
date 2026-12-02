import { loadEmployeeReport } from "@/lib/report-loaders/employee";
import { employeeToExport } from "@/lib/report-export/to-rows";
import { buildReportXml } from "@/lib/report-xml/engine";
import { filterLinesFromUrl } from "@/lib/report-filters";
import { handleAuthzError } from "@/lib/authz";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const url = new URL(request.url);
    const data = await loadEmployeeReport(id, url);
    const def = employeeToExport(data);
    const xml = buildReportXml(def, { title: def.title, filterLines: filterLinesFromUrl(url) });
    return new Response(xml, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Content-Disposition": 'attachment; filename="relatorio-funcionario.xml"',
      },
    });
  } catch (error) {
    return handleAuthzError(error);
  }
}
