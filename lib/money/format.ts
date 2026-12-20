/** Round to paise so float noise never reaches the UI or the copilot. */
export function rupees(x: number): number {
  return Math.round(x * 100) / 100;
}

/**
 * The single formatter for money shown to people and to the copilot.
 * "₹1,299" for whole rupees, "₹49.50" otherwise. The copilot validator
 * parses amounts back with parseRupeeAmounts(), so keep the two in step.
 */
export function formatINR(x: number): string {
  const v = rupees(Math.abs(x));
  const whole = Number.isInteger(v);
  return (
    (x < 0 && v !== 0 ? "-₹" : "₹") +
    v.toLocaleString("en-IN", {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    })
  );
}
