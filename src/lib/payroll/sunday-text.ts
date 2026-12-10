import { round2 } from "./hours";

/**
 * How Sunday and holiday work is written everywhere: the normal figure, times
 * two, equals what is paid (the office's request, 2026-12-09). Only the duty
 * doubles, so hours past it follow as their own plain overtime figure.
 */
const rupees = (value: number) => `Rs ${Math.round(value).toLocaleString("en-PK")}`;
const figure = (value: number) => String(round2(value));

export function sundayHoursText(dutyHours: number, overtimeHours = 0): string {
  const parts: string[] = [];
  if (dutyHours > 0) {
    parts.push(`${figure(dutyHours)} x 2 = ${figure(dutyHours * 2)}`);
  }
  if (overtimeHours > 0) parts.push(`${figure(overtimeHours)} OT`);
  return parts.join(" + ");
}

export function sundayPayText(normalPay: number, overtimePay = 0, paidOffPay = 0): string {
  const parts: string[] = [];
  if (normalPay > 0) parts.push(`${rupees(normalPay)} x 2 = ${rupees(normalPay * 2)}`);
  if (overtimePay > 0) parts.push(`OT ${rupees(overtimePay)}`);
  // An off Sunday spent at home is paid once: "Rs 1,815 x 1".
  if (paidOffPay > 0) parts.push(`${rupees(paidOffPay)} x 1`);
  return parts.join(" + ");
}

/**
 * The payslip's one-line form, short enough to print whole in its column:
 * the normal pay x 2, with the hours x 2 beside it.
 */
export function sundayLineLabel(sunday: {
  dutyHours: number;
  overtimeHours: number;
  normalAmount: number;
  overtimeAmount: number;
}): string {
  const { dutyHours, overtimeHours, normalAmount, overtimeAmount } = sunday;
  if (overtimeHours > 0) {
    return `Sunday ${rupees(normalAmount)} x2 + OT ${rupees(overtimeAmount)} (${figure(dutyHours)}hx2+${figure(overtimeHours)}h)`;
  }
  return `Sunday: ${rupees(normalAmount)} x 2 (${figure(dutyHours)} h x 2)`;
}
