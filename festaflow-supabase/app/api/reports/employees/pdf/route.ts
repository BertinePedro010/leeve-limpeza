import { loadEmployeesReport } from "@/lib/report-loaders/employees";
import { buildEmployeesReportPdf } from "@/lib/report-pdf/builders";
import { filterLinesFromUrl } from "@/lib/report-pdf/engine";
import { handleAuthzError } from "@/lib/authz";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadEmployeesReport(url);
    const buffer = await buildEmployeesReportPdf(data, { title: "Funcionarios", filterLines: filterLinesFromUrl(url) });
    return new Response(new Uint8Array(buffer), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="relatorio-funcionarios.pdf"', "Content-Length": String(buffer.length) },
    });
  } catch (error) {
    return handleAuthzError(error);
  }
}
