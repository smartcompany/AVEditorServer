/**
 * The one Gemini call used by the caption features: media + prompt in, JSON
 * out, with the tokens and estimated cost of the call.
 */

/** USD per 1M tokens (Gemini API paid tier), an upper-bound estimate: one
 * input rate covers the whole prompt. Update when Google changes prices
 * (gemini-3.8-flash doubles on 2027-01-01) or a model changes. */
type Price = { input: number; output: number };

const PRICES: Record<string, Price> = {
  "gemini-3.1-flash-lite": { input: 0.5, output: 1.5 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  // Text in, audio out (audio tokens: 25 per second).
  "gemini-3.8-flash-lite-tts": { input: 0.5, output: 10 },
};
const FLASH_3_8_PRICE_2026: Price = { input: 0.75, output: 3.75 };
const FLASH_3_8_PRICE: Price = { input: 1.5, output: 7.5 };
const FLASH_3_8_PRICE_CHANGE = Date.UTC(2027, 0, 1);

function priceOf(model: string): Price {
  if (PRICES[model]) return PRICES[model];
  // gemini-3.8-flash, and unknown models (better over- than underestimated).
  return model === "gemini-3.8-flash" && Date.now() < FLASH_3_8_PRICE_CHANGE
    ? FLASH_3_8_PRICE_2026
    : FLASH_3_8_PRICE;
}

export type CaptionUsage = {
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** Estimated USD for this call. */
  costUsd: number;
  /** How long the answer took, with its retries. */
  ms?: number;
};

export function estimateUsage(
  model: string,
  meta: Record<string, unknown> | undefined,
): CaptionUsage {
  const num = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? v : 0;
  const inputTokens = num(meta?.promptTokenCount);
  // Thinking tokens are billed as output.
  const outputTokens =
    num(meta?.candidatesTokenCount) + num(meta?.thoughtsTokenCount);
  const price = priceOf(model);
  const costUsd =
    (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
  return { model, inputTokens, outputTokens, costUsd };
}

export class CaptionError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code);
  }
}

type GeminiAnswer = {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    finishReason?: string;
  }[];
  usageMetadata?: Record<string, unknown>;
};

/** For all tries together: the function itself ends after 60 s. */
const BUDGET_MS = 55_000;
/** Less than this is not worth another try. */
const MIN_RETRY_MS = 10_000;
/** Gets a model out of repeating itself. */
const LOOSER_TEMPERATURE = 0.5;

/** Sends [media] and [prompt], returns the parsed JSON answer. */
export async function generateJson(opts: {
  /** Log prefix, e.g. `captions`. */
  tag: string;
  model: string;
  media: Buffer;
  mimeType: string;
  prompt: string;
  schema: object;
  temperature: number;
  /** Limits hidden reasoning (billed as output, and slow). */
  thinkingLevel?: "low";
  /** Frames per second Gemini samples from a video (its default is 1). */
  fps?: number;
  /** Longest sensible answer. A model caught in a loop stops there and is
   * asked once more, a little less strictly. */
  maxOutputTokens?: number;
  /** Time the first try gets before it is asked once more. */
  firstTryMs?: number;
}): Promise<{ json: Record<string, unknown>; usage: CaptionUsage }> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new CaptionError("not_configured", 503);

  const payloadFor = (temperature: number) => JSON.stringify({
    contents: [
      {
        parts: [
          {
            inline_data: {
              mime_type: opts.mimeType,
              data: opts.media.toString("base64"),
            },
            ...(opts.fps ? { video_metadata: { fps: opts.fps } } : {}),
          },
          { text: opts.prompt },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: opts.schema,
      temperature,
      ...(opts.maxOutputTokens
        ? { maxOutputTokens: opts.maxOutputTokens }
        : {}),
      ...(opts.thinkingLevel
        ? { thinkingConfig: { thinkingLevel: opts.thinkingLevel } }
        : {}),
    },
  });

  // One retry for brief Gemini trouble (overload 503, rate limit 429, other
  // 5xx), only while there is time left in the 60 s function budget, so a
  // user who watched an ad isn't failed by a momentary spike.
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`;
  const startedAt = Date.now();
  let stuck = false;
  // An answer that was cut off is billed too.
  const wasted = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const left = () => BUDGET_MS - (Date.now() - startedAt);
  let data: GeminiAnswer;
  for (let attempt = 1; ; attempt++) {
    const last = attempt >= 2;
    const limit = last ? left() : Math.min(opts.firstTryMs ?? BUDGET_MS, left());
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: payloadFor(last && stuck ? LOOSER_TEMPERATURE : opts.temperature),
        signal: AbortSignal.timeout(Math.max(5_000, limit)),
        cache: "no-store",
      });
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 300);
        console.error(`[${opts.tag}] gemini ${res.status} (try ${attempt}): ${detail}`);
        const retryable = res.status === 429 || res.status >= 500;
        if (!retryable || last || Date.now() - startedAt > 20_000) {
          throw new CaptionError("upstream_failed", 502);
        }
        await new Promise((r) => setTimeout(r, 1_500));
        continue;
      }
      data = (await res.json()) as GeminiAnswer;
    } catch (e) {
      if (!(e instanceof Error) || e.name !== "TimeoutError") throw e;
      console.error(`[${opts.tag}] gemini gave no answer in ${limit} ms (try ${attempt})`);
      if (last || left() < MIN_RETRY_MS) throw new CaptionError("upstream_timeout", 504);
      stuck = true;
      continue;
    }
    if (data.candidates?.[0]?.finishReason !== "MAX_TOKENS") break;
    console.error(`[${opts.tag}] gemini answer too long (try ${attempt})`);
    if (last || left() < MIN_RETRY_MS) throw new CaptionError("upstream_too_long", 502);
    const cut = estimateUsage(opts.model, data.usageMetadata);
    wasted.inputTokens += cut.inputTokens;
    wasted.outputTokens += cut.outputTokens;
    wasted.costUsd += cut.costUsd;
    stuck = true;
  }
  const text = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("");
  if (!text) throw new CaptionError("upstream_empty", 502);

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new CaptionError("upstream_bad_json", 502);
  }
  if (!json || typeof json !== "object") {
    throw new CaptionError("upstream_bad_json", 502);
  }
  const usage = estimateUsage(opts.model, data.usageMetadata);
  return {
    json: json as Record<string, unknown>,
    usage: {
      model: opts.model,
      inputTokens: usage.inputTokens + wasted.inputTokens,
      outputTokens: usage.outputTokens + wasted.outputTokens,
      costUsd: usage.costUsd + wasted.costUsd,
      ms: Date.now() - startedAt,
    },
  };
}
