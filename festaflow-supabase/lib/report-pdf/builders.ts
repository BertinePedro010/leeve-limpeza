// One PDF builder per Relatorios type, each consuming the EXACT same object
// its JSON sibling returns (see lib/report-loaders/*.ts) - never a second,
// possibly-divergent query. Landscape is used for anything with 6+ columns
// (employees, appointments, os, cancellations); the narrower reports
// (employee, services, clients) stay portrait. Every status/payment label
// here reproduces exactly what ReportsView's renderRow shows on screen
// (components/ReportsView.tsx), so the PDF and the on-screen table never
// read differently for the same data.
import { reportStatusLabel as statusLabel, reportPaymentLabel as paymentLabel } from "@/lib/report-labels";
import type { EmployeesReport } from "@/lib/report-loaders/employees";
import type { EmployeeReport } from "@/lib/report-loaders/employee";
import type { ServicesReport } from "@/lib/report-loaders/services";
import type { AppointmentsReport, AppointmentOrderGroup } from "@/lib/report-loaders/appointments";
import type { OsReport } from "@/lib/report-loaders/os";
import type { CancellationsReport } from "@/lib/report-loaders/cancellations";
import type { ClientsReport } from "@/lib/report-loaders/clients";
import {
  createReportDoc,
  contentBounds,
  drawReportHeader,
  drawSummaryLines,
  layoutColumns,
  drawTable,
  drawAppointmentGroups,
  finalizeReportPdf,
  money,
  dateOnlyLabel,
  dateTimeLabel,
  cellText,
  type ReportPdfMeta,
  type ColumnSpec,
  type AppointmentPdfGroup,
} from "@/lib/report-pdf/engine";

export async function buildEmployeesReportPdf(report: EmployeesReport, meta: ReportPdfMeta): Promise<Buffer> {
  const { doc, done } = createReportDoc(true);
  drawReportHeader(doc, meta);
  drawSummaryLines(doc, [`Total de registros: ${report.data.length}`]);
  const cols = layoutColumns(doc, [
    { label: "Nome", weight: 3 },
    { label: "Filial", weight: 1.3 },
    { label: "Cargo", weight: 1.3 },
    { label: "Total", weight: 0.9, align: "right" },
    { label: "Realizado", weight: 1, align: "right" },
    { label: "Cancelado", weight: 1, align: "right" },
    { label: "Agendado", weight: 1, align: "right" },
  ]);
  const rows = report.data.map((e) => [e.name, e.branch, e.role, String(e.totalAppointments), String(e.realizado), String(e.cancelado), String(e.agendado)]);
  drawTable(doc, cols, rows);
  finalizeReportPdf(doc, `LeeveLimpeza - ${meta.title}`);
  return done;
}

export async function buildEmployeeReportPdf(report: EmployeeReport, meta: ReportPdfMeta): Promise<Buffer> {
  const { doc, done } = createReportDoc(false);
  drawReportHeader(doc, meta);
  drawSummaryLines(doc, [
    `Atendimentos: ${report.summary.total}`,
    `Realizados: ${report.summary.realizado}`,
    `Cancelados: ${report.summary.cancelado}`,
    `Agendados: ${report.summary.agendado}`,
    `Valor (${report.summary.orderCount} OS): ${money(report.summary.totalValue)}`,
  ]);
  const cols = layoutColumns(doc, [
    { label: "Data", weight: 1 },
    { label: "Horario", weight: 1.3 },
    { label: "Cliente", weight: 2.2 },
    { label: "OS", weight: 1.1 },
    { label: "Status", weight: 1.1 },
  ]);
  const rows = report.appointments.map((a) => [
    dateOnlyLabel(a.date),
    `${a.startTime} - ${a.endTime}`,
    cellText(a.order?.client?.name),
    cellText(a.order?.code),
    statusLabel(a.status),
  ]);
  drawTable(doc, cols, rows);
  finalizeReportPdf(doc, `LeeveLimpeza - ${meta.title}`);
  return done;
}

export async function buildServicesReportPdf(report: ServicesReport, meta: ReportPdfMeta): Promise<Buffer> {
  const { doc, done } = createReportDoc(false);
  drawReportHeader(doc, meta);
  drawSummaryLines(doc, [`Total de registros: ${report.data.length}`]);
  const cols = layoutColumns(doc, [
    { label: "Servico", weight: 2.3 },
    { label: "OS", weight: 1 },
    { label: "Cliente", weight: 2 },
    { label: "Filial", weight: 1.3 },
  ]);
  const rows = report.data.map((item) => [
    cellText(item.service?.name),
    cellText(item.order?.code),
    cellText(item.order?.client?.name),
    cellText(item.order?.branch?.name),
  ]);
  drawTable(doc, cols, rows);
  finalizeReportPdf(doc, `LeeveLimpeza - ${meta.title}`);
  return done;
}

// "Status" on the principal/aggregated row is order.status (same rule as
// buildOsReportPdf) - it only reads "Realizado" once EVERY occurrence of
// that OS is done (see app/api/appointments/[id]/complete/route.ts), so a
// recurring OS with mixed occurrence statuses within the period still
// shows the OS's own (not-yet-"realizado") status, with the in-period
// progress appended for clarity - e.g. "Agendado (1/3 realiz.)". Never
// shown when every in-period occurrence already agrees with order.status
// (nothing mixed to clarify).
function appointmentPrincipalStatusLabel(group: AppointmentOrderGroup): string {
  const base = statusLabel(group.orderStatus);
  const mixed = group.isRecurring && group.realizadoCount > 0 && group.realizadoCount < group.count;
  return mixed ? `${base} (${group.realizadoCount}/${group.count} realiz.)` : base;
}

export async function buildAppointmentsReportPdf(report: AppointmentsReport, meta: ReportPdfMeta): Promise<Buffer> {
  const { doc, done } = createReportDoc(true);
  drawReportHeader(doc, meta);
  drawSummaryLines(doc, [
    `Total de OS: ${report.summary.totalOrders}`,
    `Total de atendimentos: ${report.summary.totalAppointments}`,
    `Faturamento realizado no periodo: ${money(report.summary.realizadoValue)}`,
    `Faturamento previsto no periodo: ${money(report.summary.previstoValue)}`,
  ]);
  const cols = layoutColumns(doc, [
    { label: "Codigo", weight: 1 },
    { label: "Data", weight: 0.9 },
    { label: "Cliente", weight: 1.8 },
    { label: "Filial", weight: 1.2 },
    { label: "Atend.", weight: 0.8, align: "right" },
    { label: "Pagamento", weight: 1.3 },
    { label: "Status", weight: 1.3 },
    { label: "Valor unit.", weight: 1.1, align: "right" },
    { label: "Total", weight: 1.1, align: "right" },
  ]);
  // One group per OS: the principal row aggregates every occurrence this
  // OS has WITHIN THE FILTERED PERIOD (Atend./Total never include
  // occurrences outside the period, and never double-count - "Total" is
  // the sum of the exact same per-occurrence values the sub-lines show).
  // Sub-lines only exist when isRecurring - a non-recurring, manually
  // multi-dated OS (see lib/report-loaders/appointments.ts) still
  // aggregates into one principal row, just without occurrence sub-lines.
  const groups: AppointmentPdfGroup[] = report.groups.map((g) => ({
    principal: [
      cellText(g.orderCode),
      dateOnlyLabel(g.rows[0].date),
      cellText(g.clientName),
      cellText(g.branchName),
      String(g.count),
      paymentLabel(g),
      appointmentPrincipalStatusLabel(g),
      money(g.unitValue),
      money(g.totalValue),
    ],
    subRows: g.isRecurring
      ? g.rows.map((r) => [
          // "-" not "↳": pdfkit's standard 14 fonts only have WinAnsi
          // encoding, which has no arrow glyphs - U+21B3 rendered as a
          // broken "!3"-looking glyph when actually tested against a real
          // PDF reader. "-" plus the smaller/gray sub-row styling already
          // signals "indented under the principal row" without needing a
          // special character outside WinAnsi's range.
          `- ${g.orderCode} • ${r.occurrenceIndex}/${r.occurrenceTotal}`,
          dateOnlyLabel(r.date),
          "",
          "",
          "",
          "",
          statusLabel(r.status),
          "",
          money(r.value),
        ])
      : [],
    continuationLabel: `${g.orderCode} (cont.)`,
  }));
  drawAppointmentGroups(doc, cols, groups);
  finalizeReportPdf(doc, `LeeveLimpeza - ${meta.title}`);
  return done;
}

export async function buildOsReportPdf(report: OsReport, meta: ReportPdfMeta): Promise<Buffer> {
  const { doc, done } = createReportDoc(true);
  drawReportHeader(doc, meta);
  const summaryLines = [`Total de registros: ${report.data.length}`];
  if (report.faturamento != null) summaryLines.push(`Faturamento realizado no periodo: ${money(report.faturamento)}`);
  drawSummaryLines(doc, summaryLines);
  const cols = layoutColumns(doc, [
    { label: "Codigo", weight: 1 },
    { label: "Cliente", weight: 1.8 },
    { label: "Filial", weight: 1.2 },
    { label: "Atend.", weight: 0.9, align: "right" },
    { label: "Pagamento", weight: 1.3 },
    { label: "Status", weight: 1 },
    { label: "Valor unit.", weight: 1.2, align: "right" },
    { label: "Total", weight: 1.2, align: "right" },
  ]);
  const rows = report.data.map((o) => [
    cellText(o.code),
    cellText(o.client),
    cellText(o.branch),
    String(o.appointmentCount),
    paymentLabel(o),
    statusLabel(o.status),
    money(o.totalAmount as number | null),
    money(o.total as number | null),
  ]);
  drawTable(doc, cols, rows);
  finalizeReportPdf(doc, `LeeveLimpeza - ${meta.title}`);
  return done;
}

export async function buildCancellationsReportPdf(report: CancellationsReport, meta: ReportPdfMeta): Promise<Buffer> {
  const { doc, done } = createReportDoc(true);
  drawReportHeader(doc, meta);
  drawSummaryLines(doc, [`Total de registros: ${report.data.length}`]);
  const cols = layoutColumns(doc, [
    { label: "OS", weight: 0.9 },
    { label: "Cliente", weight: 1.6 },
    { label: "Atendimento", weight: 1.2 },
    { label: "Cancelado em", weight: 1.4 },
    { label: "Tipo", weight: 1.3 },
    { label: "Motivo", weight: 2.7 },
  ]);
  const rows = report.data.map((c) => [
    cellText(c.orderCode),
    cellText(c.client),
    dateOnlyLabel(c.appointmentDate),
    dateTimeLabel(c.cancelledAt),
    c.type === "os_inteira" ? "OS inteira" : "Atendimento individual",
    cellText(c.reason),
  ]);
  drawTable(doc, cols, rows);
  finalizeReportPdf(doc, `LeeveLimpeza - ${meta.title}`);
  return done;
}

const CLIENT_SERVICE_COLS: ColumnSpec[] = [
  { label: "Servico", weight: 3 },
  { label: "Quantidade", weight: 1, align: "right" },
  { label: "Valor total", weight: 1.3, align: "right" },
];

export async function buildClientsReportPdf(report: ClientsReport, meta: ReportPdfMeta): Promise<Buffer> {
  const { doc, done } = createReportDoc(false);
  drawReportHeader(doc, meta);
  drawSummaryLines(doc, [
    `Total geral de servicos: ${report.totals.services}`,
    `Total geral em valor: ${money(report.totals.value)}`,
  ]);
  const cols = layoutColumns(doc, CLIENT_SERVICE_COLS);
  if (report.data.length === 0) {
    const { left, width } = contentBounds(doc);
    doc.font("Helvetica").fontSize(10).fillColor("#888").text("Nenhum registro encontrado para os filtros selecionados.", left, doc.y, { width });
    doc.fillColor("#000");
  }
  for (const client of report.data) {
    // Keeps the client's name + stats line from ever being orphaned alone
    // at the bottom of a page, separated from its own table - same
    // "no isolated/broken line between pages" rule the table rows get via
    // drawTable's own page-break check, applied here to the group header.
    const neededForHeader = 70;
    const bottom = doc.page.height - doc.page.margins.bottom;
    if (doc.y + neededForHeader > bottom) doc.addPage();
    // `left`/`width` are passed explicitly on every call below - drawTable
    // (just called for the PREVIOUS client, or about to be called for this
    // one) positions every cell with an explicit x, which leaves PDFKit's
    // own `doc.x` wherever the last column was (often far right). A plain
    // `doc.text(str)` with no x right after that would inherit that leftover
    // x and render the next client's name as a narrow, far-right, heavily
    // wrapped block instead of a normal full-width line at the page margin -
    // exactly the "squeezed/overlapping" look this whole rebuild exists to
    // get rid of.
    const { left, width } = contentBounds(doc);
    doc.font("Helvetica-Bold").fontSize(12).fillColor("#000").text(`CLIENTE: ${client.client.toUpperCase()}`, left, doc.y, { width });
    doc.font("Helvetica").fontSize(9).fillColor("#555").text(
      `Total de OS: ${client.totalOrders}  -  Agendado: ${client.agendado}  -  Realizado: ${client.realizado}  -  Servicos: ${client.totalServices}  -  Valor: ${money(client.totalValue)}`,
      left, doc.y, { width }
    );
    doc.fillColor("#000");
    doc.moveDown(0.3);
    const serviceRows = client.services.map((s) => [s.service, String(s.quantity), money(s.value)]);
    drawTable(doc, cols, serviceRows);
  }
  finalizeReportPdf(doc, `LeeveLimpeza - ${meta.title}`);
  return done;
}
