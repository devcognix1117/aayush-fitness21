// All money is stored as integer PAISE. Convert only at the edges (UI / payment gateway).

export const rupeesToPaise = (rupees: number): number => Math.round(rupees * 100);
export const paiseToRupees = (paise: number): number => paise / 100;

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

export function formatINR(paise: number | null | undefined): string {
  return inr.format((paise ?? 0) / 100);
}
