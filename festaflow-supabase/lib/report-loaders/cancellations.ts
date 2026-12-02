// Shared by app/api/reports/cancellations/route.ts (JSON) and
// app/api/reports/cancellations/pdf/route.ts (PDF).
import { prisma } from "@/lib/prisma";
import { requireAuth, requireModule } from "@/lib/authz";
import { resolvePeriod, resolveReportBranchFilter } from "@/lib/reports";

export async function loadCancellationsReport(url: URL) {
  const auth = await requireAuth();
  requireModule(auth, "reports");
  const branchFilter = await resolveReportBranchFilter(auth, url.searchParams.get("branchId"));
  const { from, to } = resolvePeriod(url);

  // Cancellation is tracked via cancelledAt, not a status value (see
  // lib/order-status.ts) - a NULL cancelledAt never matches this range
  // comparison, so this already implicitly excludes non-cancelled rows.
  const cancelled = await prisma.appointment.findMany({
    // A soft-deleted OS (deletedAt set) must not linger in this report,
    // same rule app/api/calendar and app/api/dashboard already enforce -
    // see SECURITY-AUDIT finding F3.
    where: { branchId: branchFilter, cancelledAt: { gte: from, lte: to }, order: { deletedAt: null } },
    include: {
      order: { select: { code: true, cancelledAt: true, client: { select: { name: true } } } },
      employee: { select: { name: true } },
      branch: { select: { name: true } },
    },
    orderBy: { cancelledAt: "desc" },
  });

  // Whole-OS cancellations cascade-cancel every open appointment with the
  // same fixed reason ("OS cancelada.") - that's how the two cases are
  // told apart here, instead of a separate cancellation-type column.
  const data = cancelled.map((a) => ({
    orderCode: a.order.code,
    client: a.order.client.name,
    branch: a.branch.name,
    employee: a.employee?.name ?? null,
    appointmentDate: a.date,
    cancelledAt: a.cancelledAt,
    reason: a.cancellationReason,
    type: a.order.cancelledAt !== null && a.cancellationReason === "OS cancelada." ? "os_inteira" : "atendimento_individual",
  }));

  return { period: { from, to }, data };
}

export type CancellationsReport = Awaited<ReturnType<typeof loadCancellationsReport>>;
