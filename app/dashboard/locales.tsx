"use client";

export type Locale = "en" | "ko" | "ja" | "zh";
export type LocaleMap = Record<Locale, string>;

const LOCALES: Locale[] = ["ko", "en", "ja", "zh"];

export const emptyLocale = (): LocaleMap => ({ en: "", ko: "", ja: "", zh: "" });

/** Translates the title and body written in [from] into the other languages. */
export async function fillOtherLocales(
  from: Locale,
  titles: LocaleMap,
  bodies: LocaleMap,
): Promise<{ titles: LocaleMap; bodies: LocaleMap }> {
  const texts = [titles[from].trim(), bodies[from].trim()];
  if (texts.every((text) => !text)) {
    throw new Error(`${from.toUpperCase()} 제목이나 본문을 먼저 써 주세요.`);
  }
  const to = LOCALES.filter((l) => l !== from);
  const res = await fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, texts }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`번역 실패: ${json.message || json.error || res.status}`);
  const next = { titles: { ...titles }, bodies: { ...bodies } };
  for (const locale of to) {
    const [title, body] = (json.translations?.[locale] ?? []) as string[];
    if (texts[0] && title) next.titles[locale] = title;
    if (texts[1] && body) next.bodies[locale] = body;
  }
  return next;
}

export function LocaleTabs({
  value,
  onChange,
}: {
  value: Locale;
  onChange: (locale: Locale) => void;
}) {
  return (
    <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
      {LOCALES.map((locale) => {
        const active = locale === value;
        return (
          <button
            key={locale}
            type="button"
            onClick={() => onChange(locale)}
            style={{
              background: active ? "#ff6b6b" : "transparent",
              color: active ? "#0b0d12" : "#8b93a7",
              border: `1px solid ${active ? "#ff6b6b" : "#2a3142"}`,
              borderRadius: 8,
              padding: "6px 10px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {locale.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
