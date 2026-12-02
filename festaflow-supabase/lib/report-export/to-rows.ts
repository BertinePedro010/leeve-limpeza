// Converts each report-loaders/*.ts result into one format-agnostic shape
// (columns + rows + a short "Resumo" indicator list) consumed by BOTH the
// Excel builder (lib/report-xlsx/engine.ts) and the XML builder
// (lib/report-xml/engine.ts) - written once per report type here instead
// of twice (once per output format). Field choices mirror
// lib/report-pdf/builders.ts exactly (same columns, same labels) so the
// PDF, Excel and XML exports of the same report never disagree about what
// a column means. Never invents a field that isn't already present in the
// loader's own return value.
import { reportStatusLabel, reportPaymentLabel, paymentMethodLabels } from "@/lib/report-labels";
import type { EmployeesReport } from "@/lib/report-loaders/employees";
import type { EmployeeReport } from "@/lib/report-loaders/employee";
import type { ServicesReport } from "@/lib/report-loaders/services";
import type { AppointmentsReport } from "@/lib/report-loaders/appointments";
import type { OsReport } from "@/lib/report-loaders/os";
import type { CancellationsReport } from "@/lib/report-loaders/cancellations";
import type { ClientsReport } from "@/lib/report-loaders/clients";
import type { FinanceReport } from "@/lib/report-loaders/finance";

export type ExportCellType = "text" | "number" | "money" | "date" | "datetime";
export interface ExportColumn {
  key: string;
  header: string;
  type: ExportCellType;
  width?: number;
}
export interface SummaryItem {
  label: string;
  value: unknown;
  type: ExportCellType;
}
export interface ExportDef {
  /** Report type label, e.g. "Ordens de Servico" - sheet title / XML <Tipo>. */
  title: string;
  /** Singular XML element name for one row, e.g. "OrdemDeServico". */
  recordTag: string;
  summary: SummaryItem[];
  columns: ExportColumn[];
  rows: Array<Record<string, unknown>>;
}

export function employeesToExport(report: EmployeesReport): ExportDef {
  return {
    title: "Funcionarios",
    recordTag: "Funcionario",
    summary: [{ label: "Total de registros", value: report.data.length, type: "number" }],
    columns: [
      { key: "nome", header: "Nome", type: "text", width: 30 },
      { key: "filial", header: "Filial", type: "text", width: 20 },
      { key: "cargo", header: "Cargo", type: "text", width: 16 },
      { key: "total", header: "Total", type: "number", width: 10 },
      { key: "realizado", header: "Realizado", type: "number", width: 12 },
      { key: "cancelado", header: "Cancelado", type: "number", width: 12 },
      { key: "agendado", header: "Agendado", type: "number", width: 12 },
    ],
    rows: report.data.map((e) => ({ nome: e.name, filial: e.branch, cargo: e.role, total: e.totalAppointments, realizado: e.realizado, cancelado: e.cancelado, agendado: e.agendado })),
  };
}

export function employeeToExport(report: EmployeeReport): ExportDef {
  return {
    title: "Funcionario individual",
    recordTag: "Atendimento",
    summary: [
      { label: "Atendimentos", value: report.summary.total, type: "number" },
      { label: "Realizados", value: report.summary.realizado, type: "number" },
      { label: "Cancelados", value: report.summary.cancelado, type: "number" },
      { label: "Agendados", value: report.summary.agendado, type: "number" },
      { label: `Valor (${report.summary.orderCount} OS)`, value: report.summary.totalValue, type: "money" },
    ],
    columns: [
      { key: "data", header: "Data", type: "date", width: 12 },
      { key: "horario", header: "Horario", type: "text", width: 16 },
      { key: "cliente", header: "Cliente", type: "text", width: 28 },
      { key: "os", header: "OS", type: "text", width: 16 },
      { key: "status", header: "Status", type: "text", width: 14 },
    ],
    rows: report.appointments.map((a) => ({
      data: a.date,
      horario: `${a.startTime} - ${a.endTime}`,
      cliente: a.order?.client?.name ?? null,
      os: a.order?.code ?? null,
      status: reportStatusLabel(a.status),
    })),
  };
}

export function servicesToExport(report: ServicesReport): ExportDef {
  return {
    title: "Servicos prestados",
    recordTag: "Servico",
    summary: [{ label: "Total de registros", value: report.data.length, type: "number" }],
    columns: [
      { key: "servico", header: "Servico", type: "text", width: 30 },
      { key: "os", header: "OS", type: "text", width: 16 },
      { key: "cliente", header: "Cliente", type: "text", width: 26 },
      { key: "filial", header: "Filial", type: "text", width: 20 },
    ],
    rows: report.data.map((item) => ({
      servico: item.service?.name ?? null,
      os: item.order?.code ?? null,
      cliente: item.order?.client?.name ?? null,
      filial: item.order?.branch?.name ?? null,
    })),
  };
}

// One row per occurrence (Appointment), never per OS - a recurring OS's 3
// occurrences are 3 rows here, each with its own "Ocorrencia" position
// (computed within the filtered period only - see lib/report-loaders/
// appointments.ts). "OS principal" is deliberately NOT a separate column:
// in this schema a recurring OS has no distinct child-OS code, so it would
// always equal "Codigo OS" - redundant.
export function appointmentsToExport(report: AppointmentsReport): ExportDef {
  return {
    title: "Atendimentos",
    recordTag: "Atendimento",
    summary: [
      { label: "Total de OS", value: report.summary.totalOrders, type: "number" },
      { label: "Total de atendimentos", value: report.summary.totalAppointments, type: "number" },
      { label: "Faturamento realizado no periodo", value: report.summary.realizadoValue, type: "money" },
      { label: "Faturamento previsto no periodo", value: report.summary.previstoValue, type: "money" },
      { label: "Faturamento total do periodo", value: report.summary.totalValue, type: "money" },
    ],
    columns: [
      { key: "codigoOS", header: "Codigo OS", type: "text", width: 16 },
      { key: "data", header: "Data", type: "date", width: 12 },
      { key: "cliente", header: "Cliente", type: "text", width: 26 },
      { key: "servico", header: "Servico", type: "text", width: 26 },
      { key: "pagamento", header: "Pagamento", type: "text", width: 16 },
      { key: "status", header: "Status", type: "text", width: 14 },
      { key: "valor", header: "Valor", type: "money", width: 14 },
      { key: "recorrente", header: "Recorrente", type: "text", width: 12 },
      { key: "ocorrencia", header: "Ocorrencia", type: "text", width: 12 },
    ],
    rows: report.rows.map((r) => ({
      codigoOS: r.orderCode,
      data: r.date,
      cliente: r.clientName,
      servico: r.serviceName,
      pagamento: reportPaymentLabel(r),
      status: reportStatusLabel(r.status),
      valor: r.value,
      recorrente: r.isRecurring ? "Sim" : "Nao",
      ocorrencia: r.isRecurring ? `${r.occurrenceIndex}/${r.occurrenceTotal}` : null,
    })),
  };
}

export function osToExport(report: OsReport): ExportDef {
  const summary: SummaryItem[] = [{ label: "Total de registros", value: report.data.length, type: "number" }];
  if (report.faturamento != null) summary.push({ label: "Faturamento realizado no periodo", value: report.faturamento, type: "money" });
  return {
    title: "Ordens de Servico",
    recordTag: "OrdemDeServico",
    summary,
    columns: [
      { key: "codigo", header: "Codigo", type: "text", width: 16 },
      { key: "cliente", header: "Cliente", type: "text", width: 26 },
      { key: "filial", header: "Filial", type: "text", width: 18 },
      { key: "atendimentos", header: "Atendimentos", type: "number", width: 14 },
      { key: "pagamento", header: "Pagamento", type: "text", width: 18 },
      { key: "status", header: "Status", type: "text", width: 14 },
      { key: "valorUnitario", header: "Valor unit.", type: "money", width: 14 },
      { key: "total", header: "Total", type: "money", width: 14 },
    ],
    rows: report.data.map((o) => ({
      codigo: o.code,
      cliente: o.client,
      filial: o.branch,
      atendimentos: o.appointmentCount,
      pagamento: reportPaymentLabel(o),
      status: reportStatusLabel(o.status),
      valorUnitario: o.totalAmount,
      total: o.total,
    })),
  };
}

export function cancellationsToExport(report: CancellationsReport): ExportDef {
  return {
    title: "Cancelamentos",
    recordTag: "Cancelamento",
    summary: [{ label: "Total de registros", value: report.data.length, type: "number" }],
    columns: [
      { key: "os", header: "OS", type: "text", width: 16 },
      { key: "cliente", header: "Cliente", type: "text", width: 24 },
      { key: "atendimento", header: "Atendimento", type: "date", width: 14 },
      { key: "canceladoEm", header: "Cancelado em", type: "datetime", width: 18 },
      { key: "tipo", header: "Tipo", type: "text", width: 20 },
      { key: "motivo", header: "Motivo", type: "text", width: 40 },
    ],
    rows: report.data.map((c) => ({
      os: c.orderCode,
      cliente: c.client,
      atendimento: c.appointmentDate,
      canceladoEm: c.cancelledAt,
      tipo: c.type === "os_inteira" ? "OS inteira" : "Atendimento individual",
      motivo: c.reason,
    })),
  };
}

// Flattened to one row per (cliente, servico) pair - a spreadsheet/XML
// reader benefits from a flat, filterable/sortable table far more than a
// reproduction of the PDF's nested per-client blocks (see
// lib/report-pdf/builders.ts buildClientsReportPdf for that grouped
// layout, which stays print-specific).
export function clientsToExport(report: ClientsReport): ExportDef {
  return {
    title: "Por Cliente",
    recordTag: "ClienteServico",
    summary: [
      { label: "Total geral de servicos", value: report.totals.services, type: "number" },
      { label: "Total geral em valor", value: report.totals.value, type: "money" },
    ],
    columns: [
      { key: "cliente", header: "Cliente", type: "text", width: 28 },
      { key: "totalOS", header: "Total OS", type: "number", width: 10 },
      { key: "agendado", header: "Agendado", type: "number", width: 12 },
      { key: "realizado", header: "Realizado", type: "number", width: 12 },
      { key: "servico", header: "Servico", type: "text", width: 28 },
      { key: "quantidade", header: "Quantidade", type: "number", width: 12 },
      { key: "valorServico", header: "Valor do servico", type: "money", width: 16 },
    ],
    rows: report.data.flatMap((c) =>
      c.services.map((s) => ({
        cliente: c.client,
        totalOS: c.totalOrders,
        agendado: c.agendado,
        realizado: c.realizado,
        servico: s.service,
        quantidade: s.quantity,
        valorServico: s.value,
      }))
    ),
  };
}

// Same totals formula as components/SaasApp.tsx FinanceView (`totals`
// useMemo) - paid-only, split by type - so the exported Resumo can never
// drift from what the Financeiro screen itself shows for Entradas/Saidas.
export function financeToExport(report: FinanceReport): ExportDef {
  const revenue = report.data.filter((t) => t.type === "receita" && t.status === "pago").reduce((s, t) => s + Number(t.amount), 0);
  const expenses = report.data.filter((t) => t.type === "despesa" && t.status === "pago").reduce((s, t) => s + Number(t.amount), 0);
  return {
    title: "Financeiro",
    recordTag: "Lancamento",
    summary: [
      { label: "Entradas", value: revenue, type: "money" },
      { label: "Saidas", value: expenses, type: "money" },
      { label: "Lucro", value: revenue - expenses, type: "money" },
      { label: "Total de registros", value: report.data.length, type: "number" },
    ],
    columns: [
      { key: "data", header: "Data", type: "date", width: 12 },
      { key: "tipo", header: "Tipo", type: "text", width: 12 },
      { key: "categoria", header: "Categoria", type: "text", width: 18 },
      { key: "descricao", header: "Descricao", type: "text", width: 30 },
      { key: "os", header: "OS", type: "text", width: 16 },
      { key: "formaPagamento", header: "Forma de pagamento", type: "text", width: 18 },
      { key: "valor", header: "Valor", type: "money", width: 14 },
      { key: "status", header: "Status", type: "text", width: 12 },
    ],
    rows: report.data.map((t) => ({
      data: t.dueDate,
      tipo: t.type === "receita" ? "Receita" : "Despesa",
      categoria: t.category,
      descricao: t.description,
      os: t.orderId ? report.orderCodeByOrderId.get(t.orderId) ?? null : null,
      formaPagamento: t.paymentMethod ? paymentMethodLabels[t.paymentMethod] || t.paymentMethod : "-",
      valor: Number(t.amount),
      status: t.status === "pago" ? "Pago" : "Pendente",
    })),
  };
}
