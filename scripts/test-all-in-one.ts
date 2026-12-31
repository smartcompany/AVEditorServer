/** What the AI all-in-one makes of a model's answer (no network):
 * npm run test:all-in-one */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

import {
  type AllInOneRequest,
  buildPrompt,
  CLOSING_BACKGROUNDS,
  fitLength,
  joinShort,
  readMoments,
  readPlan,
  readShots,
  transitionsOf,
} from "@/lib/all-in-one-ai";
import { buildPrompt as buildCaptionPrompt, parseCues, spokenOnly } from "@/lib/captions";
import { AUTO_CUT_THEME_SEED, type AutoCutThemeItem } from "@/lib/auto-cut-themes";
import { VIDEO_EFFECTS } from "@/lib/video-effects";
import { BACKGROUND_SEED_ITEMS } from "@/lib/backgrounds";
import { PREMIUM_TRANSITION_IDS, TRANSITION_CATALOG } from "@/lib/transitions";
import { issueRunToken, issueTextsToken, verifyRunToken } from "@/lib/narration";
import { soundLooksOf } from "@/lib/sound-words";

process.env.GEMINI_API_KEY = "test";

const theme = { id: "travel", titles: { ko: "여행", en: "Travel" }, musicGenre: "travel", transitionIds: ["slowpush", "dissolve", "no-such"] } as unknown as AutoCutThemeItem;
const clips = [
  { photo: false, start: 0, end: 60 },
  { photo: true, start: 60, end: 64 },
  { photo: false, start: 64, end: 120 },
];
const speech = [{ start: 10, end: 14, text: "여기 진짜 좋다" }];
const request: AllInOneRequest = {
  seconds: 120,
  frameSeconds: 2,
  language: "ko",
  clips,
  speech,
  themes: [theme],
  effects: VIDEO_EFFECTS.filter((e) => e.id !== "snow"),
  length: 30,
  captions: true,
  soundWords: true,
  closing: true,
  wish: "음식 위주로",
};
const total = (shots: { start: number; end: number }[]) =>
  shots.reduce((sum, s) => sum + s.end - s.start, 0);

// A shot over two files becomes two; order and overlaps are put right.
{
  const shots = readShots(
    [
      { start: "01:10.0", end: "01:20.0", transition: "slowpush" },
      { start: "00:55.0", end: "01:04.0", transition: "none" },
      { start: "00:50.0", end: "00:57.0", transition: "whipleft" },
      { start: "x", end: "00:03.0" },
    ],
    clips,
    [],
    ["slowpush"],
  );
  assert.deepEqual(
    shots.map((s) => [s.clip, s.start, s.end]),
    [[0, 50, 57], [0, 57, 60], [1, 60, 64], [2, 70, 80]],
  );
  // One of another theme still marks a new scene; the app picks for it.
  assert.deepEqual(
    shots.map((s) => [s.newScene, s.transition]),
    [[true, null], [false, null], [true, null], [true, "slowpush"]],
  );
}
// Sentences stay whole or go.
{
  const [a, b] = readShots(
    [
      { start: "00:05.0", end: "00:13.0" },
      { start: "00:13.5", end: "00:20.0" },
    ],
    clips,
    speech,
    [],
  );
  assert.deepEqual([a.start, a.end, b.start, b.end], [5, 14, 14, 20]);
  assert.equal(readShots([{ start: "00:05.0", end: "00:11.0" }], clips, speech, [])[0].end, 10);
}
// Only clear talk is left, and only this feature asks for the kind.
{
  const cues = [
    { start: 1, end: 2, text: "안녕", kind: "talk", lang: "ko" },
    { start: 3, end: 4, text: "sadece aşk", kind: "song" },
    { start: 4, end: 5, text: "buongiorno", kind: "background" },
    { start: 5, end: 6, text: "또 봐", kind: "talk", lang: "ko-KR" },
    { start: 8, end: 9, text: "see you", kind: "talk", lang: "en" },
    { start: 6, end: 7, text: "شكرا", kind: "unclear" },
  ];
  assert.deepEqual(parseCues(spokenOnly(cues, ["ko"]), 10).map((c) => c.text), ["안녕", "또 봐"]);
  assert.deepEqual(parseCues(spokenOnly(cues, []), 10).map((c) => c.text), ["안녕", "또 봐", "see you"]);
  assert.deepEqual(parseCues(spokenOnly(null, ["ko"]), 10), []);
  assert.ok(buildCaptionPrompt(null, true).includes("set kind"));
  assert.ok(!buildCaptionPrompt("ko").includes("set kind"));
}
// Near the wanted length, from both sides, without losing the talk.
{
  const shot = (start: number, end: number, clip = 0) => ({ clip, start, end, newScene: false, transition: null });
  const long = fitLength([shot(0, 20), shot(22, 58), shot(64, 118, 2)], 30, clips, speech);
  assert.ok(total(long) >= 25 && total(long) <= 34.6, `${total(long)}`);
  assert.deepEqual([long[0].start, long[0].end], [0, 20]);
  const many = Array.from({ length: 50 }, (_, i) => shot(64 + i, 65 + i, 2));
  const fewer = fitLength(many, 30, clips, []);
  assert.ok(total(fewer) <= 34.6 && fewer[0].start === 64 && fewer.at(-1)!.start > 100);
  const grown = fitLength([shot(0, 3), shot(30, 32), shot(64, 66, 2)], 30, clips, speech);
  assert.ok(total(grown) >= 20.9, `${total(grown)}`);
  for (const [i, s] of grown.entries()) assert.ok(s.end <= (grown[i + 1]?.start ?? 120));
  assert.ok(!grown.some((s) => s.end > 10 && s.end < 14));
}
// Footage no longer than wanted stays whole, whatever the model left out.
{
  const short = {
    ...request,
    seconds: 32,
    length: 180 as const,
    wish: "",
    clips: [
      { photo: false, start: 0, end: 28 },
      { photo: true, start: 28, end: 32 },
    ],
  };
  const answer = {
    theme: "travel",
    title: "a",
    shots: [
      { start: "00:03.0", end: "00:07.0", transition: "none" },
      { start: "00:09.0", end: "00:12.5", transition: "slowpush" },
      { start: "00:20.0", end: "00:26.0", transition: "none" },
    ],
  };
  const { shots } = readPlan(answer, short)!;
  assert.deepEqual(
    shots.map((s) => [s.clip, s.start, s.end, s.newScene, s.transition]),
    [
      [0, 0, 9, false, null],
      [0, 9, 20, true, "slowpush"],
      [0, 20, 28, false, null],
      [1, 28, 32, true, null],
    ],
  );
  // They may have asked for something to go.
  assert.ok(total(readPlan(answer, { ...short, wish: "앞부분은 빼줘" })!.shots) < 32);
  assert.ok(buildPrompt(short).includes("빠짐없이"));
}
// A whole answer.
{
  const plan = readPlan(
    {
      theme: "travel",
      title: "제주에서 보낸 하루 🌊",
      shots: [{ start: "00:00.0", end: "00:20.0", transition: "none" }, { start: "01:04.0", end: "01:14.0", transition: "dissolve" }],
      captions: [
        { text: "드디어 도착!", start: "00:01.0", end: "00:20.0" },
        { text: "드디어 도착!", start: "00:05.0", end: "00:08.0" },
        { text: "바다가 보여요", start: "01:05.0", end: "01:08.0" },
      ],
      soundWords: [{ text: "철썩", at: "01:06.0", side: "left", feel: "loud" }, { text: "", at: "00:01.0" }],
    },
    request,
  )!;
  assert.equal(plan.shots.at(-1)!.transition, "dissolve");
  assert.equal(plan.title, "제주에서 보낸 하루");
  assert.deepEqual(plan.captions.map((c) => [c.text, c.start]), [["드디어 도착!", 1], ["바다가 보여요", 65]]);
  assert.ok(plan.captions[0].end < 5);
  assert.deepEqual(
    plan.soundWords.map(({ look, ...word }) => [word, look.pack, look.font]),
    [[{ text: "철썩", at: 66, side: "left" }, "effect_retro", "blackHanSans"]],
  );
  const looks = soundLooksOf(["loud", "loud", "calm", "loud", "nonsense", undefined], "ko", 0);
  assert.deepEqual(looks.map((l) => l.pack), [
    "effect_retro",
    "effect_outline",
    "effect_minimal",
    "effect_sunset",
    "effect_bubblegum",
    "effect_sticker",
  ]);
  for (const [i, look] of looks.entries()) assert.notEqual(look.y, looks[i + 1]?.y);
  assert.ok(soundLooksOf(["loud"], "ja", 7).every((l) => !("font" in l)));
  assert.equal(readPlan({ theme: "nope", shots: [] }, request), null);
}
// Shots over in a blink join their neighbour, unless something is between.
{
  const shot = (start: number, end: number, clip = 0, transition: string | null = null) =>
    ({ clip, start, end, newScene: transition !== null, transition });
  const spans = (shots: ReturnType<typeof joinShort>) =>
    shots.map((s) => [s.clip, s.start, s.end, s.transition]);
  assert.deepEqual(
    spans(joinShort([shot(0, 6), shot(6, 27, 0, "slowpush"), shot(27, 28, 0, "flash")])),
    [[0, 0, 6, null], [0, 6, 28, "slowpush"]],
  );
  assert.deepEqual(
    spans(joinShort([shot(0, 1), shot(1, 2, 0, "flash"), shot(2, 9), shot(9, 12, 0, "flash")])),
    [[0, 0, 2, null], [0, 2, 9, null], [0, 9, 12, "flash"]],
  );
  // Another file, or a part that was cut out.
  assert.equal(joinShort([shot(0, 9), shot(12, 13), shot(60, 61, 1)]).length, 3);
}
// The closing: known backgrounds, on what the app can show for free.
{
  const answer = { theme: "travel", shots: [{ start: "00:00.0", end: "00:30.0", transition: "none" }] };
  const read = (closing: unknown, opts = request) => readPlan({ ...answer, closing }, opts)!.closing;
  const words = { text: "바람도 좋았던 하루 🌊", background: "bg_motion_stars" };
  assert.deepEqual(read(words), { text: "바람도 좋았던 하루", background: "bg_motion_stars", transition: "dissolve" });
  assert.equal(read({ ...words, background: "bg_stars" }), null);
  assert.equal(read({ ...words, text: " " }), null);
  assert.equal(read(undefined), null);
  assert.equal(read(words, { ...request, closing: false }), null);
  assert.ok(!buildPrompt({ ...request, closing: false }).includes("closing:"));
  assert.ok(buildPrompt(request).includes("bg_motion_stars(은하수와 별똥별)"));
  assert.equal(read({ ...words, background: "bg_motion_blob" })!.color, "#4A2F33");
  // All of the moving ones and no others, each with its files.
  assert.deepEqual(
    Object.keys(CLOSING_BACKGROUNDS).sort(),
    BACKGROUND_SEED_ITEMS.filter((b) => b.animated).map((b) => b.id).sort(),
  );
  for (const item of BACKGROUND_SEED_ITEMS) {
    for (const file of [item.imageUrl, item.previewUrl!]) assert.ok(existsSync(`public/${file}`), file);
  }
  assert.ok(TRANSITION_CATALOG.items.some((t) => t.id === "dissolve") && !PREMIUM_TRANSITION_IDS.has("dissolve"));
}
// A zoom is not put into a transition.
{
  const plan = readPlan(
    {
      theme: "travel",
      shots: [
        { start: "00:00.0", end: "00:15.0", transition: "none" },
        { start: "00:20.0", end: "00:35.0", transition: "slowpush" },
      ],
      zooms: ["00:14.5", "00:20.4", "00:08.0", "00:25.0"],
    },
    request,
  )!;
  assert.deepEqual(plan.hits.map((h) => h.at), [8, 25]);
}
// Effects and zooms: a few, apart, known ones only.
{
  const answer = {
    theme: "travel",
    shots: [{ start: "00:00.0", end: "00:30.0", transition: "none" }],
    effects: [
      { effect: "bokeh", start: "00:20.0", end: "00:23.0" },
      { effect: "light_leak", start: "00:01.0", end: "01:50.0" },
      { effect: "hearts", start: "00:05.0", end: "00:09.0" },
      { effect: "snow", start: "00:10.0", end: "00:13.0" },
      { effect: "bubbles", start: "00:15.0", end: "00:15.5" },
      { effect: "petals", start: "x", end: "00:19.0" },
      { effect: "confetti", start: "00:30.0", end: "00:33.0" },
      { effect: "hearts", start: "00:40.0", end: "00:43.0" },
    ],
    zooms: ["00:09.0", "00:03.0", "00:04.0", "x", "09:00.0"],
  };
  const plan = readPlan(answer, request)!;
  assert.deepEqual(plan.effects, [
    { effect: "light_leak", start: 1, end: 7 },
    { effect: "bokeh", start: 20, end: 23 },
    { effect: "confetti", start: 30, end: 33 },
  ]);
  assert.deepEqual(plan.hits, [
    { kind: "zoom", at: 3, strength: 0.6 },
    { kind: "zoom", at: 9, strength: 0.6 },
  ]);
  const none = readPlan({ ...answer, effects: undefined, zooms: null }, request)!;
  assert.deepEqual([none.effects, none.hits], [[], []]);
  assert.ok(!buildPrompt({ ...request, effects: [] }).includes("effects:"));
}
// Only what was asked for is in the prompt.
{
  const prompt = buildPrompt(request);
  for (const part of ["여기 진짜 좋다", "음식 위주로", "captions:", "확실하지 않으면 이름을 쓰지 마", "soundWords:", "loud(크고 강한 소리)", "slowpush(천천히 밀기)", "bokeh(빛망울)", "zooms:", "00:00.0-01:00.0", "30초"]) {
    assert.ok(prompt.includes(part), part);
  }
  const plain = buildPrompt({ ...request, captions: false, soundWords: false, speech: [], wish: "", length: 180 });
  for (const part of ["captions:", "soundWords:", "요청", "사람이 하는 말"]) assert.ok(!plain.includes(part), part);
}
// No length from the app: the AI decides, within what Shorts take.
{
  const auto = { ...request, length: null, wish: "", speech: [] };
  const at = (start: number, end: number) => ({ start: `00:${start}`, end: `00:${end}`, transition: "none" });
  const made = (shots: object[], opts: AllInOneRequest, wishedSeconds = 0) =>
    total(readPlan({ theme: "travel", title: "t", shots, wishedSeconds }, opts)!.shots);
  const secs = (from: number, to: number) => ({
    start: `0${Math.floor(from / 60)}:${from % 60}`,
    end: `0${Math.floor(to / 60)}:${to % 60}`,
    transition: "none",
  });
  // What it kept of long footage stays as it is.
  assert.equal(made([secs(0, 20), secs(30, 45), secs(70, 80)], auto), 45);
  // Almost nothing kept is a bad answer.
  assert.ok(made([secs(0, 5)], auto) >= 29);
  // Room is left for the closing words.
  const long = { ...auto, seconds: 180, clips: [{ photo: false, start: 0, end: 180 }] };
  assert.ok(made([secs(0, 90), secs(90, 180)], long) <= 170.1);
  // Up to a minute everything stays, also when a wish says nothing about it.
  const short = { ...auto, seconds: 50, clips: [{ photo: false, start: 0, end: 50 }] };
  assert.equal(made([at(10, 20)], short), 50);
  assert.ok(made([at(10, 20)], { ...short, wish: "신나게" }) >= 42);
  // A length in the person's own words is kept to.
  const wish = { ...auto, wish: "30초로 만들어 줘" };
  const asked = made([secs(0, 50), secs(64, 118)], wish, 30);
  assert.ok(asked > 25 && asked < 35, `${asked}`);
  assert.ok(made([at(10, 20)], { ...short, wish: "15초로" }, 15) < 18);
  assert.ok(made([secs(0, 90), secs(90, 180)], { ...long, wish: "10분으로" }, 600) <= 170.1);
  assert.ok(buildPrompt(wish).includes("wishedSeconds:"));
  for (const opts of [auto, request]) assert.ok(!buildPrompt(opts).includes("wishedSeconds:"));
  assert.ok(buildPrompt(auto).includes("쇼츠"));
  assert.ok(buildPrompt(short).includes("빠짐없이"));
}
// Every theme has something to join scenes with.
for (const item of AUTO_CUT_THEME_SEED.items) {
  assert.ok(transitionsOf(item).length > 0, item.id);
}
// The voice token covers the run's captions and nothing else.
{
  const token = issueTextsToken(["하나", "둘", "셋"]);
  assert.ok(verifyRunToken(token, "female_calm", ["하나", "셋"]));
  assert.ok(!verifyRunToken(token, "female_calm", ["하나", "넷"]));
  assert.ok(!verifyRunToken(token, "female_calm", ["하나", "하나"]));
  assert.ok(!verifyRunToken(token, "female_calm", ["하나"], Date.now() + 2 * 3600_000));
  assert.ok(!verifyRunToken(`${token}x`, "female_calm", ["하나"]));
  const run = issueRunToken("male_firm", ["하나", "하나"]);
  assert.ok(verifyRunToken(run, "male_firm", ["하나", "하나"]));
  assert.ok(!verifyRunToken(run, "male_calm", ["하나", "하나"]));
}
// Long footage: the pictures named, each once and inside the video.
{
  const opts = { pictures: 90, wanted: 3, frameSeconds: 2 as const, wish: "" };
  assert.deepEqual(readMoments(["01:01.0", "00:02.0", "00:03.9", "09:00.0", "x", "00:00.0"], opts), [0, 1, 30]);
  assert.deepEqual(readMoments(null, opts), []);
}
console.log("all-in-one ok");
