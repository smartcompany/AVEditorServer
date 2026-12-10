/** Aggregates server-recorded auto captions calls for the dashboard. */

export type CaptionRow = {
  created_at: string;
  install_id: string;
  props: Record<string, unknown> | null;
};

type CaptionBucket = {
  calls: number;
  seconds: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  /** Credits charged (calls paid with credits instead of an ad). */
  credits: number;
  creditCalls: number;
};

/**
 * Auto captions Gemini usage. Totals and daily rows include debug-build calls
 * (developer tests cost real money too); `debug` is the debug-only share.
 */
export function summarizeCaptions(rows: CaptionRow[]) {
  const empty = (): CaptionBucket => ({
    calls: 0,
    seconds: 0,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: 0,
    credits: 0,
    creditCalls: 0,
  });
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const total = empty();
  const debug = empty();
  const installs = new Set<string>();
  const byDay = new Map<string, CaptionBucket>();
  for (const row of rows) {
    const p = row.props ?? {};
    const add = (b: CaptionBucket) => {
      b.calls += 1;
      b.seconds += num(p.seconds);
      b.inputTokens += num(p.input_tokens);
      b.outputTokens += num(p.output_tokens);
      b.costUsd += num(p.cost_usd);
      b.credits += num(p.credits);
      if (p.paid === "credits") b.creditCalls += 1;
    };
    add(total);
    if (p.debug === true) add(debug);
    installs.add(row.install_id);
    const day = row.created_at.slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, empty());
    add(byDay.get(day)!);
  }
  return {
    ...total,
    installs: installs.size,
    debug,
    truncated: rows.length >= 20000,
    daily: [...byDay.entries()]
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .map(([day, b]) => ({ day, ...b })),
  };
}
