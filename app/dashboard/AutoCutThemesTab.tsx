"use client";

import { useMemo, useState, type CSSProperties } from "react";
import {
  AUTO_CUT_THEME_SEED,
  CLIP_MS_RANGE,
  REPEAT_TO_MS_RANGE,
  THEME_LANGUAGES,
  TRANSITION_MS_RANGE,
  autoCutThemeProblem,
  type AutoCutThemeCatalog,
  type AutoCutThemeItem,
} from "@/lib/auto-cut-themes";
import type { TransitionItemDto } from "@/lib/transitions";
import { VIDEO_EFFECTS, VIDEO_LOOKS, TIER_LABELS, type EffectTiers } from "@/lib/video-effects";
import AutoCutPreview from "./AutoCutPreview";
import { SortableList, reorderById } from "./SortableList";
import { ui } from "./ui";

export type ThemeChoice = { id: string; label: string };

type Props = {
  /** Null when the saved list could not be read. */
  initialCatalog: AutoCutThemeCatalog | null;
  genres: ThemeChoice[];
  /** Free transitions only: the app skips paid ones. */
  transitions: ThemeChoice[];
  /** How each transition moves, for the preview. */
  transitionItems: TransitionItemDto[];
  /** Saved plans of the effects: saving a cut with a paid one asks for the plan or an ad. */
  effectTiers: EffectTiers;
};

const LANGUAGE_LABELS = { ko: "한국어", en: "영어", ja: "일본어", zh: "중국어" } as const;

export default function AutoCutThemesTab({ initialCatalog, ...choices }: Props) {
  if (!initialCatalog) {
    return (
      <p style={ui.status}>
        저장된 테마 목록을 읽지 못했어요. 덮어쓰지 않도록 편집을 막아 두었어요. 새로고침해 주세요.
      </p>
    );
  }
  return <Editor initialCatalog={initialCatalog} {...choices} />;
}

function Editor({
  initialCatalog,
  genres,
  transitions,
  transitionItems,
  effectTiers,
}: Props & { initialCatalog: AutoCutThemeCatalog }) {
  const [catalog, setCatalog] = useState(initialCatalog);
  const [selectedId, setSelectedId] = useState(initialCatalog.items[0]?.id);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const freeTransitions = useMemo(
    () => transitionItems.filter((item) => transitions.some(({ id }) => id === item.id)),
    [transitionItems, transitions],
  );
  const selected = catalog.items.find((item) => item.id === selectedId);

  const paidOnTimeline = VIDEO_EFFECTS.filter(
    ({ id }) => effectTiers[id] && selected?.timeline?.effects.some((span) => span.effectId === id),
  ).map((effect) => effect.titles.ko);

  const change = (items: AutoCutThemeItem[]) => {
    setCatalog((prev) => ({ ...prev, items }));
    setDirty(true);
    setStatus(null);
  };

  const patch = (values: Partial<AutoCutThemeItem>) =>
    change(
      catalog.items.map((item) => (item.id === selectedId ? { ...item, ...values } : item)),
    );

  /** New themes start as a copy: only what should differ needs changing. */
  const add = () => {
    const base = selected ?? catalog.items[0];
    if (!base) return;
    const id = window.prompt("새 테마 id (영문 소문자, 예: camping)")?.trim();
    if (!id) return;
    const theme: AutoCutThemeItem = {
      ...base,
      id,
      titles: { ko: "", en: "", ja: "", zh: "" },
      hidden: undefined,
    };
    // Names are still empty here; only the id is checked now.
    const problem = autoCutThemeProblem([...catalog.items, { ...theme, titles: base.titles }]);
    if (problem) {
      setStatus(problem);
      return;
    }
    change([...catalog.items, theme]);
    setSelectedId(id);
  };

  /** Themes that came with a later server version than the saved list. */
  const missing = AUTO_CUT_THEME_SEED.items.filter(
    ({ id }) => !catalog.items.some((item) => item.id === id),
  );
  const addMissing = () => {
    change([...catalog.items, ...missing]);
    setSelectedId(missing[0].id);
  };

  const remove = () => {
    if (!selected) return;
    if (!window.confirm(`"${selected.titles.ko || selected.id}" 테마를 지울까요?`)) return;
    const rest = catalog.items.filter((item) => item.id !== selected.id);
    change(rest);
    setSelectedId(rest[0]?.id);
  };

  const save = async () => {
    const problem = autoCutThemeProblem(catalog.items);
    if (problem) {
      setStatus(problem);
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/auto-cut/themes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(catalog),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.message ?? `HTTP ${res.status}`);
      const saved = body as AutoCutThemeCatalog;
      setCatalog(saved);
      setDirty(false);
      setStatus(`저장했어요 (v${saved.version}). 앱을 새로 켜면 보여요.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div style={ui.tabHeader}>
        <p style={ui.sub}>
          앱의 자동 컷 화면 아래에 이 순서대로 나와요. 맨 위 테마가 처음에 적용돼요. 보이는 테마가
          하나도 없으면 앱에서 자동 컷 버튼이 사라져요.
        </p>
        <div style={ui.actions}>
          {missing.length > 0 && (
            <button type="button" onClick={addMissing} disabled={saving} style={ui.btnGhost}>
              기본 테마 {missing.length}개 가져오기
            </button>
          )}
          <button type="button" onClick={add} disabled={saving} style={ui.btnGhost}>
            테마 추가
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!dirty || saving}
            style={ui.btnPrimary}
          >
            {saving ? "저장 중…" : dirty ? "저장" : "저장됨"}
          </button>
        </div>
      </div>
      {status && <p style={ui.status}>{status}</p>}

      {/* Locked while saving: the saved list replaces this one. */}
      <fieldset disabled={saving} style={styles.fieldset}>
        <div style={ui.split}>
          <aside style={ui.sidebar}>
            <SortableList
              items={catalog.items}
              onReorder={(from, to, edge) => change(reorderById(catalog.items, from, to, edge))}
              hint="드래그해서 순서를 바꿔요"
              renderItem={(item) => (
                <button
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  style={{
                    ...ui.listBtn,
                    ...(item.id === selectedId ? ui.listBtnActive : {}),
                    ...(item.hidden ? styles.hidden : {}),
                  }}
                >
                  <span style={ui.listTitle}>
                    {item.emoji} {item.titles.ko || "(이름 없음)"}
                    {item.hidden ? " · 숨김" : ""}
                  </span>
                  <span style={ui.listId}>{item.id}</span>
                </button>
              )}
            />
          </aside>

          {selected && (
            <section style={ui.panel}>
              <div style={styles.head}>
                <div
                  style={{
                    ...styles.tile,
                    background: `linear-gradient(135deg, ${selected.colors[0]}, ${selected.colors[1]})`,
                  }}
                >
                  {selected.emoji}
                </div>
                <div style={ui.actions}>
                  <label style={styles.check}>
                    <input
                      type="checkbox"
                      checked={selected.hidden === true}
                      onChange={(e) => patch({ hidden: e.target.checked || undefined })}
                    />
                    앱에서 숨기기
                  </label>
                  <button type="button" onClick={remove} style={ui.btnDanger}>
                    삭제
                  </button>
                </div>
              </div>

              <AutoCutPreview
                theme={selected}
                transitions={freeTransitions}
                onTimeline={(timeline) => patch({ timeline })}
              />

              <h3 style={ui.h3}>이름</h3>
              <div style={ui.fieldGrid}>
                {THEME_LANGUAGES.map((lang) => (
                  <label key={lang} style={ui.fieldLabel}>
                    {LANGUAGE_LABELS[lang]}
                    <input
                      value={selected.titles[lang]}
                      onChange={(e) =>
                        patch({ titles: { ...selected.titles, [lang]: e.target.value } })
                      }
                      style={ui.input}
                    />
                  </label>
                ))}
              </div>

              <h3 style={ui.h3}>모양</h3>
              <div style={ui.fieldGrid}>
                <label style={ui.fieldLabel}>
                  이모지
                  <input
                    value={selected.emoji}
                    onChange={(e) => patch({ emoji: e.target.value })}
                    style={ui.input}
                  />
                </label>
                {([0, 1] as const).map((index) => (
                  <label key={index} style={ui.fieldLabel}>
                    {index === 0 ? "시작 색" : "끝 색"}
                    <input
                      type="color"
                      value={selected.colors[index]}
                      onChange={(e) =>
                        patch({
                          colors:
                            index === 0
                              ? [e.target.value, selected.colors[1]]
                              : [selected.colors[0], e.target.value],
                        })
                      }
                      style={styles.color}
                    />
                  </label>
                ))}
              </div>

              <h3 style={ui.h3}>색감</h3>
              <select
                value={selected.lookId ?? ""}
                onChange={(e) => patch({ lookId: e.target.value || undefined })}
                style={ui.input}
              >
                <option value="">없음</option>
                {VIDEO_LOOKS.map((look) => (
                  <option key={look.id} value={look.id}>
                    {look.titles.ko}
                  </option>
                ))}
              </select>
              {paidOnTimeline.length > 0 && (
                <p style={ui.muted}>
                  타임라인에 유료 효과({paidOnTimeline.join(", ")})가 있어요. 앱에서 이 테마로 만든
                  영상을 저장할 때 구독이나 광고 안내가 나와요.
                </p>
              )}

              {/* The timeline replaces these; app versions without it still use them. */}
              <details open={!selected.timeline} style={styles.old}>
                <summary style={styles.summary}>
                  {selected.timeline ? "타임라인이 없는 이전 버전 앱에서 쓰는 설정" : "자동으로 자르기 설정"}
                </summary>
              <h3 style={ui.h3}>음악과 속도</h3>
              <div style={ui.fieldGrid}>
                <label style={ui.fieldLabel}>
                  음악 장르
                  <select
                    value={selected.musicGenre}
                    onChange={(e) => patch({ musicGenre: e.target.value })}
                    style={ui.input}
                  >
                    {genres.map((genre) => (
                      <option key={genre.id} value={genre.id}>
                        {genre.label}
                      </option>
                    ))}
                  </select>
                </label>
                <NumberField
                  label={`장면 길이(ms) ${CLIP_MS_RANGE.min}~${CLIP_MS_RANGE.max}`}
                  value={selected.clipMs}
                  step={100}
                  onChange={(clipMs) => patch({ clipMs })}
                />
                <NumberField
                  label={`전환 길이(ms) ${TRANSITION_MS_RANGE.min}~${TRANSITION_MS_RANGE.max}`}
                  value={selected.transitionMs}
                  step={50}
                  onChange={(transitionMs) => patch({ transitionMs })}
                />
                <NumberField
                  label="전환 간격 (1 = 장면마다, 2 = 두 번에 한 번)"
                  value={selected.transitionEvery}
                  step={1}
                  onChange={(transitionEvery) => patch({ transitionEvery })}
                />
              </div>

              <h3 style={ui.h3}>짧은 영상</h3>
              <label style={styles.check}>
                <input
                  type="checkbox"
                  checked={selected.repeatToMs !== undefined}
                  onChange={(e) => patch({ repeatToMs: e.target.checked ? 15000 : undefined })}
                />
                고른 영상이 짧으면 장면을 반복해서 채우기 (한 장면은 최대 6번)
              </label>
              {selected.repeatToMs !== undefined && (
                <div style={{ ...ui.fieldGrid, marginTop: 10 }}>
                  <NumberField
                    label={`채울 길이(ms) ${REPEAT_TO_MS_RANGE.min}~${REPEAT_TO_MS_RANGE.max}`}
                    value={selected.repeatToMs}
                    step={1000}
                    onChange={(repeatToMs) => patch({ repeatToMs })}
                  />
                </div>
              )}

              <h3 style={ui.h3}>동영상 효과</h3>
              <div style={ui.fieldGrid}>
                <label style={ui.fieldLabel}>
                  동영상 효과
                  <select
                    value={selected.effectId ?? ""}
                    onChange={(e) => patch({ effectId: e.target.value || undefined })}
                    style={ui.input}
                  >
                    <option value="">없음</option>
                    {VIDEO_EFFECTS.map((effect) => (
                      <option key={effect.id} value={effect.id}>
                        {effect.titles.ko}
                        {effectTiers[effect.id] ? ` (${TIER_LABELS[effectTiers[effect.id]]})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {selected.effectId && effectTiers[selected.effectId] && (
                <p style={ui.muted}>
                  유료 효과예요. 앱에서 이 테마로 만든 영상을 저장할 때 구독이나 광고 안내가 나와요.
                </p>
              )}

              <h3 style={ui.h3}>전환 효과 (누른 순서대로 돌아가며 사용)</h3>
              <div style={styles.chips}>
                {transitions.map((transition) => {
                  const at = selected.transitionIds.indexOf(transition.id);
                  return (
                    <button
                      key={transition.id}
                      type="button"
                      onClick={() =>
                        patch({
                          transitionIds:
                            at < 0
                              ? [...selected.transitionIds, transition.id]
                              : selected.transitionIds.filter((id) => id !== transition.id),
                        })
                      }
                      style={{ ...styles.chip, ...(at < 0 ? {} : styles.chipOn) }}
                    >
                      {at < 0 ? "" : `${at + 1}. `}
                      {transition.label}
                    </button>
                  );
                })}
              </div>
              <p style={ui.muted}>
                자동 컷에서 광고가 뜨지 않도록 무료 전환만 고를 수 있어요. 하나도 고르지 않으면 전환
                없이 바로 바뀌어요.
              </p>
              </details>
            </section>
          )}
        </div>
      </fieldset>
    </div>
  );
}

function NumberField({
  label,
  value,
  step,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label style={ui.fieldLabel}>
      {label}
      <input
        type="number"
        value={Number.isNaN(value) ? "" : value}
        step={step}
        onChange={(e) => onChange(e.target.valueAsNumber)}
        style={ui.input}
      />
    </label>
  );
}

const styles: Record<string, CSSProperties> = {
  fieldset: { border: "none", margin: 0, padding: 0, minWidth: 0 },
  hidden: { opacity: 0.5 },
  old: { marginTop: 20, borderTop: "1px solid #2a3142", paddingTop: 12 },
  summary: { cursor: "pointer", fontSize: 13, color: "#b7bfcf" },
  head: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 },
  tile: {
    width: 72,
    height: 72,
    borderRadius: 14,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 32,
  },
  check: { display: "flex", gap: 6, alignItems: "center", fontSize: 13 },
  color: { width: "100%", height: 32, background: "transparent", border: "none", padding: 0 },
  chips: { display: "flex", flexWrap: "wrap", gap: 6 },
  chip: {
    background: "transparent",
    color: "#b7bfcf",
    border: "1px solid #2a3142",
    borderRadius: 999,
    padding: "5px 11px",
    fontSize: 12,
    cursor: "pointer",
  },
  chipOn: { background: "#ff6b6b", borderColor: "#ff6b6b", color: "#0b0d12", fontWeight: 600 },
};
