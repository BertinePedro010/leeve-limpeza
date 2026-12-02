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
