import { loadEmployeesReport } from "@/lib/report-loaders/employees";
import { handleAuthzError } from "@/lib/authz";
import { ok, serialize } from "@/lib/json";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadEmployeesReport(url);
    return ok(serialize(data));
  } catch (error) {
    return handleAuthzError(error);
  }
}
