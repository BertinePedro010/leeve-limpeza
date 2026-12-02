import { loadEmployeeReport } from "@/lib/report-loaders/employee";
import { handleAuthzError } from "@/lib/authz";
import { ok, serialize } from "@/lib/json";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const url = new URL(request.url);
    const data = await loadEmployeeReport(id, url);
    return ok(serialize(data));
  } catch (error) {
    return handleAuthzError(error);
  }
}
