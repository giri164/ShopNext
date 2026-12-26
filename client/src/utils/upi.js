/**
 * UPI ID check for the sandbox payment screen (same rules as the server's paymentController).
 */
export const UPI_HANDLES = {
  okaxis: "Google Pay",
  okhdfcbank: "Google Pay",
  okicici: "Google Pay",
  oksbi: "Google Pay (SBI)",
  ybl: "PhonePe",
  ibl: "PhonePe",
  axl: "PhonePe",
  paytm: "Paytm",
  apl: "Amazon Pay",
  upi: "BHIM",
  sbi: "BHIM (SBI)",
  hdfcbank: "HDFC Bank",
  icici: "ICICI Bank",
  axisbank: "Axis Bank",
  nestpay: "NestPay test bank",
};

const VPA_PATTERN = /^[a-z0-9][a-z0-9._-]{1,39}@[a-z][a-z0-9]{1,19}$/;

export function checkVpa(value) {
  const vpa = String(value || "").trim().toLowerCase();
  if (!VPA_PATTERN.test(vpa)) {
    return { valid: false, vpa, message: "Enter a valid UPI ID, for example name@okaxis" };
  }
  const app = UPI_HANDLES[vpa.split("@")[1]];
  if (!app) return { valid: false, vpa, message: "We could not verify this UPI handle. Check the part after @." };
  return { valid: true, vpa, app };
}
