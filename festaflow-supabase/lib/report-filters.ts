// Shared by every Relatorios export route (PDF, Excel, XML): the frontend
// sends the exact same filter labels it already shows on screen
// (ReportsView's printFilters / FinanceView's own labels) as one
// newline-joined `filterSummary` query param - display-only, never used
// for the actual query, so every export's header text always matches what
// the user selected without a second set of label-lookup queries.
export function filterLinesFromUrl(url: URL): string[] {
  const raw = url.searchParams.get("filterSummary");
  return raw ? raw.split("\n").filter(Boolean) : [];
}

// `from`/`to` are resolvePeriod's resolved Date objects (lib/reports.ts) -
// constructed with plain `new Date(y, m, d)`, i.e. local-midnight in
// whatever timezone the server process runs in. Formatting with
// timeZone:"UTC" is correct here (not a mismatch with the UTC-date-only
// convention used elsewhere) ONLY because the same assumption already
// underpins every period-filtered report: resolvePeriod's dates are
// compared directly against Appointment.date (stored UTC-midnight) via
// Prisma's gte/lte, which only lines up correctly if the server's local
// timezone is UTC (true on Vercel) - if that ever stopped holding, every
// report's date-range filtering would already be broken, not just this
// display line.
function dateOnlyLabelUTC(d: Date): string {
  return d.toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

/**
 * Replaces (or appends) the "Periodo: ..." line with the real resolved
 * date range - e.g. "Periodo: Mes anterior (01/11/2026 a 30/11/2026)".
 * The frontend only ever sends the preset's human name ("Mes anterior"),
 * which isn't precise enough on its own (see the Atendimentos report,
 * the first consumer of this).
 */
export function withResolvedPeriod(filterLines: string[], from: Date, to: Date): string[] {
  const range = `${dateOnlyLabelUTC(from)} a ${dateOnlyLabelUTC(to)}`;
  let replaced = false;
  const updated = filterLines.map((line) => {
    if (line.startsWith("Periodo:")) {
      replaced = true;
      return `${line} (${range})`;
    }
    return line;
  });
  return replaced ? updated : [...updated, `Periodo: ${range}`];
}
