// Shared by app/api/reports/services/route.ts (JSON) and
// app/api/reports/services/pdf/route.ts (PDF).
import { prisma } from "@/lib/prisma";
import { requireAuth, requireModule } from "@/lib/authz";
import { resolvePeriod, resolveReportBranchFilter } from "@/lib/reports";

export async function loadServicesReport(url: URL) {
  const auth = await requireAuth();
  requireModule(auth, "reports");
  const branchFilter = await resolveReportBranchFilter(auth, url.searchParams.get("branchId"));
  const { from, to } = resolvePeriod(url);
  const serviceId = url.searchParams.get("serviceId");
  const employeeId = url.searchParams.get("employeeId");
  const status = url.searchParams.get("status");

  const items = await prisma.serviceOrderItem.findMany({
    where: {
      service: { branchId: branchFilter, ...(serviceId ? { id: serviceId } : {}) },
      order: {
        // A soft-deleted OS (deletedAt set) must not linger in this
        // report, same rule app/api/calendar and app/api/dashboard
        // already enforce - see SECURITY-AUDIT finding F3.
        deletedAt: null,
        appointments: {
          some: {
            date: { gte: from, lte: to },
            // Cancelled appointments are tracked separately (cancelledAt)
            // and are never part of "Todos"/Agendado/Realizado here - see
            // lib/order-status.ts.
            cancelledAt: null,
            ...(employeeId ? { employeeId } : {}),
            ...(status ? { status: status as never } : {}),
          },
        },
      },
    },
    include: {
      service: { select: { id: true, name: true, category: true } },
      order: {
        select: {
          code: true,
          client: { select: { name: true } },
          branch: { select: { name: true } },
          appointments: { where: { date: { gte: from, lte: to } }, select: { date: true, status: true, employee: { select: { name: true } } } },
        },
      },
    },
  });

  return { period: { from, to }, data: items };
}

export type ServicesReport = Awaited<ReturnType<typeof loadServicesReport>>;
