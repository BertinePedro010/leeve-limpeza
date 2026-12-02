import { loadServicesReport } from "@/lib/report-loaders/services";
import { handleAuthzError } from "@/lib/authz";
import { ok, serialize } from "@/lib/json";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadServicesReport(url);
    return ok(serialize(data));
  } catch (error) {
    return handleAuthzError(error);
  }
}
