import { loadClientsReport } from "@/lib/report-loaders/clients";
import { handleAuthzError } from "@/lib/authz";
import { ok, serialize } from "@/lib/json";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const data = await loadClientsReport(url);
    return ok(serialize(data));
  } catch (error) {
    return handleAuthzError(error);
  }
}
