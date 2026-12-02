// Shared by app/api/reports/appointments/route.ts (JSON, on-screen table),
// .../pdf/route.ts and .../xlsx/route.ts (XML reuses this too, unchanged).
//
// One row per Appointment (one per occurrence - a recurring OS's 3
// occurrences are 3 rows, never collapsed into 1), additionally grouped by
// orderId into `groups` for the PDF's "principal + sub-lines" layout.
//
// Recurrence in this schema is NOT a parent-OS/child-OS relationship -
// RecurringSchedule.orderId is @unique (see prisma/schema.prisma), so a
// recurring OS is a SINGLE ServiceOrder whose Appointments all carry a
// non-null recurringScheduleId. `isRecurring` is therefore computed from
// that field, never from "this order has more than one appointment in the
// period" - a manually multi-dated OS (components/SaasApp.tsx's "Datas
// adicionais") also has >1 appointment but is not a recurrence, and must
// never show occurrence sub-lines/numbering.
//
// Faturamento realizado/previsto are summed by APPOINTMENT status (each
// occurrence's own agendado/realizado), never by ServiceOrder.status - see
// app/api/appointments/[id]/complete/route.ts: the OS only flips to
// "realizado" once EVERY one of its appointments is realizado, so a
// recurring OS with 1 of 3 occurrences done still has order.status =
// "agendado" while that 1 occurrence's value must already count as
// realizado. Cancelled appointments (cancelledAt set) are excluded from the
// base query entirely - they never appear in `rows`/`groups` and so never
// contribute to any count or sum.
import { prisma } from "@/lib/prisma";
import { requireAuth, requireModule } from "@/lib/authz";
import { resolvePeriod, resolveReportBranchFilter } from "@/lib/reports";

export interface AppointmentReportRow {
  id: string;
  orderId: string;
  orderCode: string;
  date: Date;
  clientName: string;
  serviceName: string | null;
  branchName: string | null;
  paymentMethod: string | null;
  paymentMethodLegacy: string | null;
  status: string;
  value: number;
  isRecurring: boolean;
  /** 1-based position of this occurrence among this order's occurrences WITHIN THE FILTERED PERIOD - null when not recurring. */
  occurrenceIndex: number | null;
  /** Total occurrences of this order WITHIN THE FILTERED PERIOD - null when not recurring. */
  occurrenceTotal: number | null;
}

export interface AppointmentOrderGroup {
  orderId: string;
  orderCode: string;
  /** ServiceOrder.status - only flips to "realizado" once every appointment of the order is realizado (see file header). */
  orderStatus: string;
  clientName: string;
  branchName: string | null;
  paymentMethod: string | null;
  paymentMethodLegacy: string | null;
  /** order.totalAmount - the OS's own per-occurrence base price, shown as "Valor unit." regardless of any individual priceOverride. */
  unitValue: number;
  isRecurring: boolean;
  /** This order's occurrences within the filtered period, sorted by date. */
  rows: AppointmentReportRow[];
  count: number;
  totalValue: number;
  realizadoCount: number;
  realizadoValue: number;
  agendadoCount: number;
  agendadoValue: number;
}

export interface AppointmentsReportSummary {
  totalOrders: number;
  totalAppointments: number;
  realizadoValue: number;
  previstoValue: number;
  totalValue: number;
}

export async function loadAppointmentsReport(url: URL) {
  const auth = await requireAuth();
  requireModule(auth, "reports");
  const branchFilter = await resolveReportBranchFilter(auth, url.searchParams.get("branchId"));
  const { from, to } = resolvePeriod(url);
  const status = url.searchParams.get("status");
  const serviceId = url.searchParams.get("serviceId");
  // Same "all"/"none"/enum sentinel convention as the Ordens de Servico
  // report (see lib/report-loaders/os.ts) - "all" means no restriction,
  // "none" means paymentMethod AND paymentMethodLegacy both unset. Payment
  // is a ServiceOrder-level field (shared by every occurrence of that OS),
  // so it is matched through the `order` relation, not on Appointment
  // itself.
  const rawPaymentMethod = url.searchParams.get("paymentMethod");
  const paymentMethod = rawPaymentMethod === "all" ? null : rawPaymentMethod;
  const paymentMethodWhere =
    paymentMethod === "none"
      ? { paymentMethod: null, paymentMethodLegacy: null }
      : paymentMethod
        ? { paymentMethod: paymentMethod as never }
        : {};

  const appointments = await prisma.appointment.findMany({
    where: {
      branchId: branchFilter,
      date: { gte: from, lte: to },
      cancelledAt: null,
      order: {
        deletedAt: null,
        ...(serviceId ? { items: { some: { serviceId } } } : {}),
        ...paymentMethodWhere,
      },
      ...(status ? { status: status as never } : {}),
    },
    include: {
      order: {
        select: {
          id: true,
          code: true,
          status: true,
          totalAmount: true,
          paymentMethod: true,
          paymentMethodLegacy: true,
          client: { select: { name: true } },
          // Only ever reads items[0]?.service?.name - same limitation the
          // previous version of this report already had (first item only).
          items: { select: { service: { select: { name: true } } } },
        },
      },
      branch: { select: { name: true } },
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });

  type AppointmentWithOrder = (typeof appointments)[number];
  const byOrder = new Map<string, AppointmentWithOrder[]>();
  for (const a of appointments) {
    const list = byOrder.get(a.orderId);
    if (list) list.push(a);
    else byOrder.set(a.orderId, [a]);
  }

  const rows: AppointmentReportRow[] = [];
  const groups: AppointmentOrderGroup[] = [];

  for (const list of byOrder.values()) {
    const order = list[0].order;
    const isRecurring = list.some((a) => a.recurringScheduleId != null);
    const sorted = [...list].sort((a, b) => a.date.getTime() - b.date.getTime());

    const groupRows: AppointmentReportRow[] = sorted.map((a, idx) => {
      const value = a.priceOverride != null ? Number(a.priceOverride) : Number(order.totalAmount);
      const row: AppointmentReportRow = {
        id: a.id,
        orderId: a.orderId,
        orderCode: order.code,
        date: a.date,
        clientName: order.client.name,
        serviceName: order.items[0]?.service?.name ?? null,
        branchName: a.branch?.name ?? null,
        paymentMethod: order.paymentMethod,
        paymentMethodLegacy: order.paymentMethodLegacy,
        status: a.status,
        value,
        isRecurring,
        occurrenceIndex: isRecurring ? idx + 1 : null,
        occurrenceTotal: isRecurring ? sorted.length : null,
      };
      rows.push(row);
      return row;
    });

    const realizado = groupRows.filter((r) => r.status === "realizado");
    const agendado = groupRows.filter((r) => r.status === "agendado");

    groups.push({
      orderId: order.id,
      orderCode: order.code,
      orderStatus: order.status,
      clientName: order.client.name,
      branchName: groupRows[0]?.branchName ?? null,
      paymentMethod: order.paymentMethod,
      paymentMethodLegacy: order.paymentMethodLegacy,
      unitValue: Number(order.totalAmount),
      isRecurring,
      rows: groupRows,
      count: groupRows.length,
      totalValue: groupRows.reduce((sum, r) => sum + r.value, 0),
      realizadoCount: realizado.length,
      realizadoValue: realizado.reduce((sum, r) => sum + r.value, 0),
      agendadoCount: agendado.length,
      agendadoValue: agendado.reduce((sum, r) => sum + r.value, 0),
    });
  }

  rows.sort((a, b) => a.date.getTime() - b.date.getTime());
  groups.sort((a, b) => a.rows[0].date.getTime() - b.rows[0].date.getTime());

  const realizadoValue = rows.filter((r) => r.status === "realizado").reduce((sum, r) => sum + r.value, 0);
  const previstoValue = rows.filter((r) => r.status === "agendado").reduce((sum, r) => sum + r.value, 0);
  const summary: AppointmentsReportSummary = {
    totalOrders: groups.length,
    totalAppointments: rows.length,
    realizadoValue,
    previstoValue,
    totalValue: realizadoValue + previstoValue,
  };

  return { period: { from, to }, rows, groups, summary };
}

export type AppointmentsReport = Awaited<ReturnType<typeof loadAppointmentsReport>>;
