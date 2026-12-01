export function calculateNextBillingPeriodEnd(date: Date, interval: "monthly" | "yearly", count = 1): Date {
  if (!Number.isFinite(date.getTime()) || !Number.isInteger(count) || count < 1 || count > 24) {
    throw new Error("Invalid billing period input");
  }
  const next = new Date(date);
  const originalDay = next.getUTCDate();
  if (interval === "monthly") {
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + count);
  } else {
    next.setUTCDate(1);
    next.setUTCFullYear(next.getUTCFullYear() + count);
  }
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(originalDay, lastDay));
  return next;
}
