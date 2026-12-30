/** `npm run -s test:gemini` — the retries of generateJson, without Google. */
import assert from "node:assert/strict";

import { CaptionError, generateJson } from "../lib/gemini";

process.env.GEMINI_API_KEY = "test";
console.error = () => {};

type Reply = "hang" | { status: number; finish?: string; text?: string };
let bodies: { generationConfig: { temperature: number } }[] = [];

function answer(replies: Reply[]) {
  bodies = [];
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(init.body as string));
    const reply = replies[bodies.length - 1];
    if (reply === "hang") {
      return new Promise((_, reject) => {
        const signal = init.signal!;
        // Keeps node awake: the timeout of a signal alone does not.
        const alive = setInterval(() => {}, 1_000);
        signal.addEventListener("abort", () => {
          clearInterval(alive);
          reject(signal.reason);
        });
      });
    }
    return new Response(
      JSON.stringify({
        candidates: [
          {
            finishReason: reply.finish ?? "STOP",
            content: { parts: [{ text: reply.text ?? '{"ok":true}' }] },
          },
        ],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
      }),
      { status: reply.status },
    );
  }) as typeof fetch;
}

const ask = () =>
  generateJson({
    tag: "test",
    model: "m",
    media: Buffer.from("x"),
    mimeType: "audio/mp4",
    prompt: "p",
    schema: {},
    temperature: 0,
    maxOutputTokens: 100,
    firstTryMs: 5_000,
  });
const temperatures = () => bodies.map((b) => b.generationConfig.temperature);
const code = (want: string) => (e: unknown) =>
  e instanceof CaptionError && e.code === want;

async function main() {
  answer([{ status: 200 }]);
  assert.deepEqual((await ask()).json, { ok: true });
  assert.deepEqual(temperatures(), [0]);

  // Caught in a loop: once more, less strictly.
  answer([{ status: 200, finish: "MAX_TOKENS", text: '{"a' }, { status: 200 }]);
  const looped = await ask();
  assert.deepEqual(looped.json, { ok: true });
  assert.deepEqual(temperatures(), [0, 0.5]);
  // Both answers are paid for.
  assert.deepEqual([looped.usage.inputTokens, looped.usage.outputTokens], [20, 10]);

  answer([
    { status: 200, finish: "MAX_TOKENS" },
    { status: 200, finish: "MAX_TOKENS" },
  ]);
  await assert.rejects(ask, code("upstream_too_long"));

  answer(["hang", { status: 200 }]);
  assert.deepEqual((await ask()).json, { ok: true });
  assert.deepEqual(temperatures(), [0, 0.5]);

  // Busy for a moment: the same question again.
  answer([{ status: 503 }, { status: 200 }]);
  assert.deepEqual((await ask()).json, { ok: true });
  assert.deepEqual(temperatures(), [0, 0]);

  answer([{ status: 400 }]);
  await assert.rejects(ask, code("upstream_failed"));
  assert.equal(bodies.length, 1);
  console.log("ok");
}

void main();
