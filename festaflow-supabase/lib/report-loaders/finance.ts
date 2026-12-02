// Dedicated to the Excel/XML export of the Financeiro tab (components/
// SaasApp.tsx FinanceView) - deliberately NOT shared with/wired into
// app/api/transactions/route.ts's GET. That route returns a bare
// Transaction[] (no wrapper object) straight to FinanceView; reusing this
// loader there would mean either changing that response shape (breaking
// the screen that already consumes it) or forcing this export-only loader
// to match that exact bare-array shape (awkward, since this loader also
// needs to return the batched order-code lookup below). Duplicating the
// ~3-line where-clause here is far cheaper than risking a regression on a
// live, actively-used endpoint - same branch scoping, same "finance"
// module gate, same deletedAt filter as that route.
//
// FinanceView has no period filter today (date range is not part of its
// UI or this query) - the export intentionally mirrors that: every
// non-deleted transaction for the resolved branch, same as what the
// screen already shows, nothing added or narrowed.
import { prisma } from "@/lib/prisma";
import { requireAuth, requireModule, resolveBranchFilter } from "@/lib/authz";

export async function loadFinanceReport(url: URL) {
  const auth = await requireAuth();
  requireModule(auth, "finance");
  const branchId = url.searchParams.get("branchId");
  const data = await prisma.transaction.findMany({
    where: { deletedAt: null, branchId: resolveBranchFilter(auth, branchId) },
    orderBy: { dueDate: "desc" },
  });

  // One batched lookup for every linked OS code (never per-row) - same
  // "OS" column FinanceView's own table already shows via its separately
  // loaded `orders` list (ordersById.get(t.orderId)?.code).
  const orderIds = [...new Set(data.map((t) => t.orderId).filter((id): id is string => id != null))];
  const orders = orderIds.length === 0 ? [] : await prisma.serviceOrder.findMany({ where: { id: { in: orderIds } }, select: { id: true, code: true } });
  const orderCodeByOrderId = new Map(orders.map((o) => [o.id, o.code]));

  return { data, orderCodeByOrderId };
}

export type FinanceReport = Awaited<ReturnType<typeof loadFinanceReport>>;
