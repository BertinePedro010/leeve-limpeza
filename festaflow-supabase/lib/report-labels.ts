// Single source for the small label lookups shared by every Relatorios
// export surface (PDF, Excel, XML) - status/payment-method text must read
// identically everywhere the same row is shown, whether on screen
// (components/ReportsView.tsx renderRow), in the PDF (lib/report-pdf), or
// in Excel/XML (lib/report-export). Moved out of lib/report-pdf/builders.ts
// once a second consumer (lib/report-export/to-rows.ts) needed the exact
// same two helpers - three independent copies would have been one too many.
import { displayStatusLabels } from "@/lib/order-status";

export const paymentMethodLabels: Record<string, string> = {
  pix: "PIX",
  credit_card: "Cartao de credito",
  debit_card: "Cartao de debito",
  cash: "Dinheiro",
  boleto: "Boleto",
};

export function reportStatusLabel(status: string): string {
  return displayStatusLabels[status as keyof typeof displayStatusLabels] ?? status;
}

export function reportPaymentLabel(row: { paymentMethod?: string | null; paymentMethodLegacy?: string | null }): string {
  if (row.paymentMethod) return paymentMethodLabels[row.paymentMethod] || row.paymentMethod;
  if (row.paymentMethodLegacy) return `${row.paymentMethodLegacy} (legado)`;
  return "-";
}
