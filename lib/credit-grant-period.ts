/**
 * Billing-period keys for the monthly credit allotment.
 *
 * Credits follow each subscription's own billing cycle instead of the
 * calendar: one allotment per paid month, counted back from the period's
 * expiry. A monthly plan therefore gets one per renewal; an annual plan gets
 * twelve over its year. The key is stored in
 * aveditor_credit_accounts.last_credit_grant_ym (text), which used to hold a
 * calendar month like "2026-12".
 */

/** Old calendar-month key ("2026-12"), written before billing-cycle grants. */
const CALENDAR_KEY = /^\d{4}-\d{2}$/;

/** Annual plans need 12; the cap only guards against odd expiry dates. */
const MAX_MONTHS_LEFT = 24;

export function calendarGrantKey(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function isCalendarGrantKey(key: string | null | undefined): boolean {
  return !!key && CALENDAR_KEY.test(key);
}

/** Same day and time [months] later (or earlier), clamped to month length. */
export function addMonthsUtc(date: Date, months: number): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      y,
      m,
      Math.min(date.getUTCDate(), lastDay),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
}

/**
 * Key of the paid month [now] falls in for one subscription period.
 * Renewals move [expiresAt], so each renewal starts new keys; within an
 * annual period the month index counts down 11 → 0.
 */
export function subscriptionGrantKey(
  subscriptionId: string,
  expiresAt: string | null,
  now = new Date(),
): string {
  if (!expiresAt) {
    // Active without an expiry (rare store data): fall back to the calendar.
    return `sub:${subscriptionId}:none:${calendarGrantKey(now)}`;
  }
  const expiry = new Date(expiresAt);
  let monthsLeft = 0;
  while (
    monthsLeft < MAX_MONTHS_LEFT &&
    addMonthsUtc(expiry, -(monthsLeft + 1)).getTime() > now.getTime()
  ) {
    monthsLeft++;
  }
  return `sub:${subscriptionId}:${expiry.toISOString()}:${monthsLeft}`;
}
