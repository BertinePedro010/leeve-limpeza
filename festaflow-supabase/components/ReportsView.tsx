"use client";

import { useEffect, useState } from "react";
import { useBranch } from "@/lib/branch-context";
import { api, ApiError, money, Badge, Select, Input, Stat, paymentMethodLabels } from "@/components/ui";
import type { Employee, Service } from "@/components/SaasApp";
import { ORDER_STATUS_VALUES, orderStatusLabels } from "@/lib/order-status";

type ReportType = "employees" | "employee" | "services" | "appointments" | "os" | "cancellations" | "clients";
type Period = "hoje" | "ontem" | "semana" | "mes" | "mes_anterior" | "personalizado";

const reportTypes: Array<[ReportType, string]> = [
  ["employees", "Funcionarios"],
  ["employee", "Funcionario individual"],
  ["services", "Servicos prestados"],
  ["appointments", "Atendimentos"],
  ["os", "Ordens de Servico"],
  ["cancellations", "Cancelamentos"],
  ["clients", "Por Cliente"],
];
const periods: Array<[Period, string]> = [["hoje", "Hoje"], ["ontem", "Ontem"], ["semana", "Esta semana"], ["mes", "Este mes"], ["mes_anterior", "Mes anterior"], ["personalizado", "Personalizado"]];
const statuses = [["", "Todos"], ...ORDER_STATUS_VALUES.map((s) => [s, orderStatusLabels[s]])];
// Dedicated to the Relatorios filter (not shared with the OS form's
// paymentMethodOptions in components/ui.tsx): "all" is a distinct sentinel
// from "" so it can mean "no restriction" without colliding with "none"
// (Nao informado), which must filter for orders with neither paymentMethod
// nor the legacy free-text field set. "all" is never sent to the API or
// written to the database - the request simply omits paymentMethod.
const paymentMethodFilterOptions: Array<[string, string]> = [
  ["all", "Todos"],
  ["none", "Nao informado"],
  ["pix", "PIX"],
  ["credit_card", "Cartao de credito"],
  ["debit_card", "Cartao de debito"],
  ["cash", "Dinheiro"],
  ["boleto", "Boleto"],
];

function endpointFor(type: ReportType, employeeId: string): string {
  if (type === "employee") return `/api/reports/employees/${employeeId}`;
  if (type === "employees") return "/api/reports/employees";
  if (type === "services") return "/api/reports/services";
  if (type === "appointments") return "/api/reports/appointments";
  if (type === "os") return "/api/reports/os";
  if (type === "clients") return "/api/reports/clients";
  return "/api/reports/cancellations";
}

// Same type -> endpoint mapping as endpointFor, with "/pdf" appended - a real
// server-generated PDF (see lib/report-pdf), never a screenshot of this
// screen. Kept as a separate function (not endpointFor + a suffix) so the two
// families of routes stay easy to grep independently.
function pdfEndpointFor(type: ReportType, employeeId: string): string {
  if (type === "employee") return `/api/reports/employees/${employeeId}/pdf`;
  if (type === "employees") return "/api/reports/employees/pdf";
  if (type === "services") return "/api/reports/services/pdf";
  if (type === "appointments") return "/api/reports/appointments/pdf";
  if (type === "os") return "/api/reports/os/pdf";
  if (type === "clients") return "/api/reports/clients/pdf";
  return "/api/reports/cancellations/pdf";
}

type ExportFormat = "pdf" | "xlsx" | "xml";

function exportEndpointFor(format: ExportFormat, type: ReportType, employeeId: string): string {
  if (format === "pdf") return pdfEndpointFor(type, employeeId);
  if (type === "employee") return `/api/reports/employees/${employeeId}/${format}`;
  if (type === "employees") return `/api/reports/employees/${format}`;
  if (type === "services") return `/api/reports/services/${format}`;
  if (type === "appointments") return `/api/reports/appointments/${format}`;
  if (type === "os") return `/api/reports/os/${format}`;
  if (type === "clients") return `/api/reports/clients/${format}`;
  return `/api/reports/cancellations/${format}`;
}

// Strips accents/spaces for a filesystem-friendly filename fragment, e.g.
// "Mes anterior" -> "mes-anterior".
function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-+|-+$)/g, "") || "todos";
}

export default function ReportsView({ employees, services, isGlobalAdmin }: { employees: Employee[]; services: Service[]; isGlobalAdmin: boolean }) {
  const { branches, activeBranchId } = useBranch();
  const [type, setType] = useState<ReportType>("appointments");
  const [period, setPeriod] = useState<Period>("mes");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [branchId, setBranchId] = useState(activeBranchId ?? "");
  const [clientId, setClientId] = useState("");
  const [clientOptions, setClientOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [status, setStatus] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("all");
  const [result, setResult] = useState<unknown>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState<ExportFormat | null>(null);

  // The CLIENTE picker is scoped to the selected FILIAL and only relevant for
  // the "Por Cliente" report. Re-fetched whenever the branch changes; if the
  // currently selected client is not in the new branch's list it is reset to
  // "Todos os clientes" so an invalid FILIAL x CLIENTE pair can never be sent.
  useEffect(() => {
    if (type !== "clients") return;
    let cancelled = false;
    api<Array<{ id: string; name: string }>>(`/api/reports/clients/options?branchId=${encodeURIComponent(branchId)}`)
      .then((opts) => {
        if (cancelled) return;
        setClientOptions(opts);
        setClientId((current) => (current && opts.some((o) => o.id === current) ? current : ""));
      })
      .catch(() => {
        if (cancelled) return;
        setClientOptions([]);
        setClientId("");
      });
    return () => { cancelled = true; };
  }, [type, branchId]);

  // Shared by generate() (JSON, on-screen) and downloadPdf() (PDF) so both
  // ever send the EXACT same filters for the same on-screen selection - the
  // PDF can never show different data than the report just generated on
  // screen (see lib/report-loaders: the PDF route calls the identical
  // loader function the JSON route does).
  function buildParams(): URLSearchParams {
    const params = new URLSearchParams();
    if (type !== "employee") params.set("branchId", branchId);
    params.set("period", period);
    if (period === "personalizado") { params.set("from", from); params.set("to", to); }
    // "appointments" dropped its Funcionario filter (the column it drove -
    // "Equipe da OS" for every row - was never useful, see
    // lib/report-loaders/appointments.ts) in favor of Pagamento, which the
    // OS-level paymentMethod field actually supports.
    if (employeeId && type !== "employee" && type !== "appointments") params.set("employeeId", employeeId);
    if (clientId && type === "clients") params.set("clientId", clientId);
    if (serviceId) params.set("serviceId", serviceId);
    if (status) params.set("status", status);
    if (paymentMethod && paymentMethod !== "all" && (type === "os" || type === "appointments")) params.set("paymentMethod", paymentMethod);
    return params;
  }

  async function generate() {
    setError(""); setLoading(true); setResult(null);
    try {
      if (type === "employee" && !employeeId) throw new Error("Selecione um funcionario.");
      const data = await api(`${endpointFor(type, employeeId)}?${buildParams().toString()}`);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao gerar relatorio.");
    } finally {
      setLoading(false);
    }
  }

  const printFilters = {
    periodLabel: periods.find(([p]) => p === period)?.[1] ?? period,
    branchLabel: branchId === "all" ? "Todas" : branches.find((b) => b.id === branchId)?.name ?? branchId,
    clientLabel: clientId ? clientOptions.find((c) => c.id === clientId)?.name ?? clientId : "Todos os clientes",
    employeeLabel: employeeId ? employees.find((e) => e.id === employeeId)?.name ?? employeeId : "Todos",
    serviceLabel: serviceId ? services.find((s) => s.id === serviceId)?.name ?? serviceId : "Todos",
    paymentLabel: paymentMethodFilterOptions.find(([v]) => v === paymentMethod)?.[1] ?? "Todos",
    status,
  };

  // Display-only labels for the PDF header - exactly what is already shown
  // on screen for the current selection (same lookups as printFilters
  // above), never used server-side for filtering. One line per filter
  // actually relevant to this report type, mirroring which filters are
  // even rendered in the form above.
  function filterSummaryLines(): string[] {
    const lines = [`Filial: ${printFilters.branchLabel}`, `Periodo: ${printFilters.periodLabel}`];
    if (type === "clients") lines.push(`Cliente: ${printFilters.clientLabel}`);
    if (type === "services" || type === "employees" || type === "clients") lines.push(`Funcionario: ${printFilters.employeeLabel}`);
    if (type === "appointments" || type === "services" || type === "clients") lines.push(`Servico: ${printFilters.serviceLabel}`);
    if (type === "appointments" || type === "os" || type === "clients") lines.push(`Status: ${printFilters.status || "Todos"}`);
    if (type === "os" || type === "appointments") lines.push(`Pagamento: ${printFilters.paymentLabel}`);
    return lines;
  }

  const exportLabels: Record<ExportFormat, string> = { pdf: "PDF", xlsx: "Excel", xml: "XML" };

  // Shared by the PDF/Excel/XML buttons below - same params + same
  // filterSummary as downloadPdf used before this was generalized, just
  // parameterized by format/endpoint/extension. A click is a no-op while
  // that SAME format is already generating (its own button is disabled),
  // but the three formats can generate independently/concurrently since
  // each is a separate request with no shared mutable state besides the
  // (last-write-wins) error banner.
  async function downloadExport(format: ExportFormat) {
    setError(""); setExportLoading(format);
    try {
      if (type === "employee" && !employeeId) throw new Error("Selecione um funcionario.");
      const params = buildParams();
      params.set("filterSummary", filterSummaryLines().join("\n"));
      const res = await fetch(`${exportEndpointFor(format, type, employeeId)}?${params.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new ApiError(body?.message || `Nao foi possivel gerar o ${exportLabels[format]} agora. Tente novamente.`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `relatorio-${type}-${slugify(printFilters.branchLabel)}-${slugify(printFilters.periodLabel)}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Erro ao gerar ${exportLabels[format]}.`);
    } finally {
      setExportLoading(null);
    }
  }

  return <div className="space-y-6">
    <div className="rounded-2xl border bg-white p-6 shadow-sm">
      <h3 className="font-black">Relatorios</h3>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {type !== "employee" && <label className="grid gap-1 text-xs font-black uppercase text-slate-500">Filial<Select value={branchId} set={setBranchId} options={[...branches.map((b) => [b.id, b.name]), ...(isGlobalAdmin ? [["all", "Todas"]] : [])]} /></label>}
        {type === "employee" && <label className="grid gap-1 text-xs font-black uppercase text-slate-500">Funcionario<Select value={employeeId} set={setEmployeeId} options={employees.map((e) => [e.id, e.name])} /></label>}
        {type === "clients" && <label className="grid gap-1 text-xs font-black uppercase text-slate-500">Cliente<Select value={clientId} set={setClientId} options={[["", "Todos os clientes"], ...clientOptions.map((c) => [c.id, c.name])]} /></label>}
        <label className="grid gap-1 text-xs font-black uppercase text-slate-500">Tipo<Select value={type} set={(v) => setType(v as ReportType)} options={reportTypes} /></label>
        <label className="grid gap-1 text-xs font-black uppercase text-slate-500">Periodo<Select value={period} set={(v) => setPeriod(v as Period)} options={periods} /></label>
        {(type === "services" || type === "employees" || type === "clients") && <label className="grid gap-1 text-xs font-black uppercase text-slate-500">Funcionario<Select value={employeeId} set={setEmployeeId} options={[["", "Todos"], ...employees.map((e) => [e.id, e.name])]} /></label>}
        {(type === "appointments" || type === "services" || type === "clients") && <label className="grid gap-1 text-xs font-black uppercase text-slate-500">Servico<Select value={serviceId} set={setServiceId} options={[["", "Todos"], ...services.map((s) => [s.id, s.name])]} /></label>}
        {(type === "appointments" || type === "os" || type === "clients") && <label className="grid gap-1 text-xs font-black uppercase text-slate-500">Status<Select value={status} set={setStatus} options={statuses} /></label>}
        {(type === "os" || type === "appointments") && <label className="grid gap-1 text-xs font-black uppercase text-slate-500">Pagamento<Select value={paymentMethod} set={setPaymentMethod} options={paymentMethodFilterOptions} /></label>}
      </div>
      {period === "personalizado" && <div className="mt-3 grid gap-3 md:grid-cols-2"><Input type="date" label="De" value={from} set={setFrom} /><Input type="date" label="Ate" value={to} set={setTo} /></div>}
      {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-600">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={generate} disabled={loading} className="rounded-xl bg-indigo-600 px-4 py-2 font-black text-white disabled:opacity-60">{loading ? "Gerando..." : "Gerar Relatorio"}</button>
        {result != null && <button onClick={() => downloadExport("pdf")} disabled={exportLoading === "pdf"} className="rounded-xl bg-slate-950 px-4 py-2 font-black text-white disabled:opacity-60">{exportLoading === "pdf" ? "Gerando PDF..." : "Gerar PDF"}</button>}
        {result != null && <button onClick={() => downloadExport("xlsx")} disabled={exportLoading === "xlsx"} className="rounded-xl border border-emerald-600 bg-white px-4 py-2 font-black text-emerald-700 disabled:opacity-60">{exportLoading === "xlsx" ? "Gerando Excel..." : "Excel"}</button>}
        {result != null && <button onClick={() => downloadExport("xml")} disabled={exportLoading === "xml"} className="rounded-xl border border-slate-400 bg-white px-4 py-2 font-black text-slate-700 disabled:opacity-60">{exportLoading === "xml" ? "Gerando XML..." : "XML"}</button>}
      </div>
    </div>
    {result != null && type === "clients" && <ClientsReport result={result} />}
    {result != null && type !== "clients" && <ReportSummary type={type} result={result} />}
    {result != null && type !== "clients" && <ReportTable type={type} result={result} />}
  </div>;
}

// Faturamento (os) and per-employee totals (employee) - both computed
// server-side from the same shared rule as Dashboard/Financeiro (see
// lib/billing.ts sumRevenue), never recomputed here from the row data.
function ReportSummary({ type, result }: { type: ReportType; result: unknown }) {
  if (type === "os") {
    const r = result as { faturamento?: number };
    if (r.faturamento == null) return null;
    return <div className="grid gap-4 md:grid-cols-3"><Stat label="Faturamento realizado no periodo" value={money(r.faturamento)} tone="emerald" /></div>;
  }
  if (type === "employee") {
    const r = result as { summary?: { total: number; realizado: number; cancelado: number; agendado: number; totalValue: number; orderCount: number } };
    if (!r.summary) return null;
    return <div className="grid gap-4 md:grid-cols-4"><Stat label="Atendimentos" value={r.summary.total} /><Stat label="Realizados" value={r.summary.realizado} tone="emerald" /><Stat label="Cancelados" value={r.summary.cancelado} tone="rose" /><Stat label={`Valor (${r.summary.orderCount} OS)`} value={money(r.summary.totalValue)} tone="amber" /></div>;
  }
  if (type === "appointments") {
    // Realizado/previsto are summed by each OCCURRENCE's own status, never
    // by the OS's status (a recurring OS only reads "realizado" once every
    // occurrence is done - see lib/report-loaders/appointments.ts), so a
    // recurring OS with 1 of 3 occurrences done already counts that 1
    // toward "realizado" here.
    const r = result as { summary?: { totalOrders: number; totalAppointments: number; realizadoValue: number; previstoValue: number } };
    if (!r.summary) return null;
    return <div className="grid gap-4 md:grid-cols-4"><Stat label="Total de OS" value={r.summary.totalOrders} /><Stat label="Total de atendimentos" value={r.summary.totalAppointments} /><Stat label="Faturamento realizado" value={money(r.summary.realizadoValue)} tone="emerald" /><Stat label="Faturamento previsto" value={money(r.summary.previstoValue)} tone="amber" /></div>;
  }
  return null;
}

function ReportTable({ type, result }: { type: ReportType; result: unknown }) {
  const rows = extractRows(type, result);
  if (rows.length === 0) return <div className="rounded-2xl border bg-white p-6 text-sm text-slate-500">Nenhum registro encontrado para os filtros selecionados.</div>;
  const columns = columnsFor(type);
  return <div className="overflow-x-auto rounded-2xl border bg-white"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr>{columns.map((c) => <th key={c} className="p-3">{c}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i} className="border-t">{renderRow(type, row)}</tr>)}</tbody></table></div>;
}

function extractRows(type: ReportType, result: unknown): Record<string, unknown>[] {
  const r = result as { data?: unknown[]; appointments?: unknown[]; rows?: unknown[] };
  if (type === "employee") return (r.appointments as Record<string, unknown>[]) ?? [];
  if (type === "appointments") return (r.rows as Record<string, unknown>[]) ?? [];
  return (r.data as Record<string, unknown>[]) ?? [];
}

function columnsFor(type: ReportType): string[] {
  switch (type) {
    case "employees": return ["Nome", "Filial", "Cargo", "Total", "Realizado", "Cancelado", "Agendado"];
    case "employee": return ["Data", "Horario", "Cliente", "OS", "Status"];
    case "services": return ["Servico", "OS", "Cliente", "Filial"];
    case "appointments": return ["Codigo OS", "Data", "Cliente", "Servico", "Pagamento", "Status", "Valor", "Recorrente", "Ocorrencia"];
    case "os": return ["Codigo", "Cliente", "Filial", "Atendimentos", "Pagamento", "Status", "Valor unit.", "Total"];
    case "cancellations": return ["OS", "Cliente", "Atendimento", "Cancelado em", "Tipo", "Motivo"];
    // "clients" renders its own grouped layout (ClientsReport), never the
    // flat table - ReportTable is not used for it.
    case "clients": return [];
  }
}

function renderRow(type: ReportType, row: Record<string, unknown>) {
  switch (type) {
    case "employees":
      return <>{cell(row.name)}{cell(row.branch)}{cell(row.role)}{cell(row.totalAppointments)}{cell(row.realizado)}{cell(row.cancelado)}{cell(row.agendado)}</>;
    case "employee": {
      const order = row.order as { code?: string; client?: { name?: string } } | undefined;
      return <>{cell(fmtDate(row.date as string))}{cell(`${row.startTime} - ${row.endTime}`)}{cell(order?.client?.name)}{cell(order?.code)}<td className="p-3"><Badge status={String(row.status)} /></td></>;
    }
    case "services": {
      const service = row.service as { name?: string } | undefined;
      const order = row.order as { code?: string; client?: { name?: string }; branch?: { name?: string } } | undefined;
      return <>{cell(service?.name)}{cell(order?.code)}{cell(order?.client?.name)}{cell(order?.branch?.name)}</>;
    }
    case "appointments": {
      // Flat shape from lib/report-loaders/appointments.ts: one row per
      // occurrence, already carrying its own orderCode/paymentMethod/value/
      // isRecurring/occurrenceIndex - no nested order/employee/branch to
      // drill into here (see renderRow("os") for the per-OS aggregated
      // shape, a different report).
      const paymentMethod = row.paymentMethod as string | null;
      const paymentMethodLegacy = row.paymentMethodLegacy as string | null;
      const paymentLabel = paymentMethod ? (paymentMethodLabels[paymentMethod] || paymentMethod) : paymentMethodLegacy ? `${paymentMethodLegacy} (legado)` : "-";
      const isRecurring = Boolean(row.isRecurring);
      const occurrence = isRecurring ? `${row.occurrenceIndex}/${row.occurrenceTotal}` : "";
      return <>{cell(row.orderCode)}{cell(fmtDate(row.date as string))}{cell(row.clientName)}{cell(row.serviceName)}{cell(paymentLabel)}<td className="p-3"><Badge status={String(row.status)} /></td>{cell(money(row.value as number))}{cell(isRecurring ? "Sim" : "Nao")}{cell(occurrence)}</>;
    }
    case "os": {
      const paymentMethod = row.paymentMethod as string | null;
      const paymentMethodLegacy = row.paymentMethodLegacy as string | null;
      const paymentLabel = paymentMethod ? (paymentMethodLabels[paymentMethod] || paymentMethod) : paymentMethodLegacy ? `${paymentMethodLegacy} (legado)` : "-";
      return <>{cell(row.code)}{cell(row.client)}{cell(row.branch)}{cell(row.appointmentCount)}{cell(paymentLabel)}<td className="p-3"><Badge status={String(row.status)} /></td>{cell(money(row.totalAmount as number))}{cell(money(row.total as number))}</>;
    }
    case "cancellations":
      return <>{cell(row.orderCode)}{cell(row.client)}{cell(fmtDate(row.appointmentDate as string))}{cell(fmtDate(row.cancelledAt as string, true))}{cell(row.type === "os_inteira" ? "OS inteira" : "Atendimento individual")}{cell(row.reason)}</>;
  }
}

function cell(value: unknown) {
  return <td className="p-3">{value == null || value === "" ? "-" : String(value)}</td>;
}
function fmtDate(iso?: string, withTime = false) {
  if (!iso) return "-";
  const d = new Date(iso);
  return withTime ? d.toLocaleString("pt-BR") : d.toLocaleDateString("pt-BR");
}

// "Por Cliente" - shape returned by /api/reports/clients.
type ClientServiceLine = { service: string; quantity: number; value: number };
type ClientReportRow = { clientId: string; client: string; totalOrders: number; agendado: number; realizado: number; totalServices: number; totalValue: number; services: ClientServiceLine[] };
type ClientsResult = { data?: ClientReportRow[]; totals?: { services: number; value: number; orders?: number; agendado?: number; realizado?: number } };

function ClientsReport({ result }: { result: unknown }) {
  const r = result as ClientsResult;
  const clients = r.data ?? [];
  const totals = r.totals ?? { services: 0, value: 0 };
  if (clients.length === 0) return <div className="rounded-2xl border bg-white p-6 text-sm text-slate-500">Nenhum registro encontrado para os filtros selecionados.</div>;
  return <div className="space-y-4">
    <div className="grid gap-4 md:grid-cols-2">
      <Stat label="Total geral de servicos" value={totals.services} />
      <Stat label="Total geral em valor" value={money(totals.value)} tone="emerald" />
    </div>
    {clients.map((c) => <div key={c.clientId} className="rounded-2xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-black">{c.client}</h4>
        <p className="text-sm font-bold text-slate-500">{c.totalServices} servico(s) &middot; {money(c.totalValue)}</p>
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-xs font-bold text-slate-500">
        <span>Total de OS: <span className="text-slate-800">{c.totalOrders}</span></span>
        <span>Agendado: <span className="text-blue-700">{c.agendado}</span></span>
        <span>Realizado: <span className="text-emerald-700">{c.realizado}</span></span>
      </div>
      <table className="mt-3 w-full text-sm">
        <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-1">Servico</th><th className="py-1">Quantidade</th><th className="py-1">Valor total</th></tr></thead>
        <tbody>
          {c.services.map((s) => <tr key={s.service} className="border-t"><td className="py-1">{s.service}</td><td className="py-1">{s.quantity}</td><td className="py-1">{money(s.value)}</td></tr>)}
          <tr className="border-t font-black"><td className="py-1">TOTAL</td><td className="py-1">{c.totalServices}</td><td className="py-1">{money(c.totalValue)}</td></tr>
        </tbody>
      </table>
    </div>)}
  </div>;
}
