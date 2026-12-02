import { loadEmployeeReport } from "@/lib/report-loaders/employee";
import { employeeToExport } from "@/lib/report-export/to-rows";
import { buildReportWorkbook } from "@/lib/report-xlsx/engine";
import { filterLinesFromUrl } from "@/lib/report-filters";
import { handleAuthzError } from "@/lib/authz";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const url = new URL(request.url);
    const data = await loadEmployeeReport(id, url);
    const def = employeeToExport(data);
    const buffer = await buildReportWorkbook(def, { title: def.title, filterLines: filterLinesFromUrl(url) });
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="relatorio-funcionario.xlsx"',
        "Content-Length": String(buffer.length),
      },
    });
  } catch (error) {
    return handleAuthzError(error);
  }
}
