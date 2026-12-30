"use client";

import { useEffect, useState } from "react";

import type { Counts, ExperimentAction, ExperimentView, GroupResult } from "@/lib/experiments";
import { MIN_PEOPLE } from "@/lib/experiment-rules";
import { pct, ui } from "./ui";

const URL = "/api/experiments/admin";

const when = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", {
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Which of two screens works better, and which one everyone gets. */
export default function ExperimentsTab() {
  const [items, setItems] = useState<ExperimentView[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setBusy(true);
    try {
      const res = await fetch(URL, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message ?? json.error ?? String(res.status));
      setItems(json.items as ExperimentView[]);
      setError(null);
    } catch (e) {
      setError(`불러오지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const act = async (action: ExperimentAction) => {
    setBusy(true);
    try {
      const res = await fetch(URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message ?? json.error ?? String(res.status));
    } catch (e) {
      setError(`저장하지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
      setBusy(false);
      return;
    }
    await load();
  };

  return (
    <section>
      <div style={ui.tabHeader}>
        <div>
          <h2 style={ui.h1}>A/B 테스트</h2>
          <p style={ui.sub}>
            사람들을 둘로 나눠 서로 다른 화면을 보여주고, 어느 쪽에서 영상을 더 많이 고르는지
            비교해요. 앱 업데이트 없이 바뀌고, 앱을 다시 열면 적용돼요.
          </p>
        </div>
        <button type="button" style={ui.btnGhost} disabled={busy} onClick={() => void load()}>
          {busy ? "불러오는 중…" : "새로고침"}
        </button>
      </div>
      {error && <p style={ui.status}>{error}</p>}
      {items?.length === 0 && <p style={ui.muted}>지금 진행 중인 테스트가 없어요.</p>}
      {items?.map((item) => (
        <ExperimentCard key={item.id} item={item} busy={busy} onAction={act} />
      ))}
      <p style={ui.muted}>
        앱스토어와 플레이스토어에서 받은 앱만, 버튼을 누른 사람 수로 세요. 한 사람은 테스트가 끝날
        때까지 같은 화면만 봐요. 이 기능이 없는 예전 앱은 포함되지 않아요.
      </p>
    </section>
  );
}

function ExperimentCard({
  item,
  busy,
  onAction,
}: {
  item: ExperimentView;
  busy: boolean;
  onAction: (action: ExperimentAction) => Promise<void>;
}) {
  const [share, setShare] = useState("50");
  const [freshOnly, setFreshOnly] = useState(false);
  const { a, b, state, result } = item;
  const { fixed, run } = state;
  const running = fixed === null;
  const labelOf = (key: string | null) => (key === a.key ? a.label : b.label);
  const shareB = Number(share);
  const shareOk = Number.isInteger(shareB) && shareB >= 1 && shareB <= 99;

  const start = () => {
    if (run && !window.confirm("새 테스트를 시작하면 지난 결과는 이 화면에서 사라져요. 시작할까요?")) return;
    void onAction({ id: item.id, action: "start", share: shareB });
  };
  const fix = (variant: string) => {
    const question = `${running ? "테스트를 끝내고 " : ""}모든 사람에게 "${labelOf(variant)}"를 보여줄까요?`;
    if (window.confirm(question)) void onAction({ id: item.id, action: "fix", variant });
  };

  return (
    <div style={{ ...ui.panel, marginBottom: 16 }}>
      <h3 style={{ fontSize: 17, margin: 0 }}>{item.title}</h3>
      <p style={ui.sub}>{item.question}</p>
      <p style={{ fontSize: 14, margin: "10px 0" }}>
        {running && run
          ? `진행 중 · ${when(run.startedAt)}부터 · A ${100 - run.share}% / B ${run.share}%`
          : `지금은 모두에게 "${labelOf(fixed)}"를 보여줘요`}
      </p>

      <div style={ui.actions}>
        {!running && (
          <>
            <label style={{ fontSize: 13 }}>
              B를 볼 사람{" "}
              <input
                type="number"
                min={1}
                max={99}
                value={share}
                onChange={(e) => setShare(e.target.value)}
                style={{ ...ui.input, width: 60 }}
              />{" "}
              %
            </label>
            <button type="button" style={ui.btnPrimary} disabled={busy || !shareOk} onClick={start}>
              테스트 시작
            </button>
          </>
        )}
        {[a, b]
          .filter((v) => v.key !== fixed)
          .map((v) => (
            <button key={v.key} type="button" style={ui.btnGhost} disabled={busy} onClick={() => fix(v.key)}>
              {running ? `끝내고 모두에게 ${v === a ? "A" : "B"}` : `모두에게 "${v.label}" 보여주기`}
            </button>
          ))}
      </div>

      {run && result && (
        <>
          <h3 style={ui.h3}>
            {running ? "지금까지 결과" : `지난 결과 (${when(run.startedAt)} ~ ${when(run.endedAt ?? run.startedAt)})`}
          </h3>
          <Result item={item} group={freshOnly ? result.fresh : result.all} />
          <label style={{ ...ui.checkRow, margin: "10px 0 0" }}>
            <input type="checkbox" checked={freshOnly} onChange={(e) => setFreshOnly(e.target.checked)} />
            테스트 기간에 새로 설치한 사람만
          </label>
          {item.truncated && <p style={ui.muted}>기록이 너무 많아 일부만 셌어요.</p>}
        </>
      )}
    </div>
  );
}

const STEPS: { label: string; part: (c: Counts) => number; whole: (c: Counts) => number }[] = [
  { label: "영상 고름", part: (c) => c.picked, whole: (c) => c.exposed },
  { label: "저장함", part: (c) => c.saved, whole: (c) => c.exposed },
  { label: "다음 날 다시 옴", part: (c) => c.returned, whole: (c) => c.returnable },
];

function Result({ item, group }: { item: ExperimentView; group: GroupResult }) {
  const sides = [
    { name: "A", label: item.a.label, counts: group.a },
    { name: "B", label: item.b.label, counts: group.b },
  ];
  return (
    <>
      <p style={{ fontSize: 16, fontWeight: 700, margin: "0 0 8px" }}>{verdictText(group)}</p>
      {group.verdict.savesDisagree && (
        <p style={ui.sub}>다만 저장한 비율은 반대쪽이 더 높아요. 저장 숫자도 보고 정하세요.</p>
      )}
      <div style={{ overflowX: "auto" }}>
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>화면</th>
              <th style={ui.th}>버튼 누른 사람</th>
              {STEPS.map((s) => (
                <th key={s.label} style={ui.th}>
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sides.map(({ name, label, counts }) => (
              <tr key={name}>
                <td style={ui.td}>
                  <b>{name}</b> {label}
                </td>
                <td style={ui.td}>{counts.exposed}명</td>
                {STEPS.map((s) => (
                  <td key={s.label} style={ui.td}>
                    <b>{pct(s.part(counts), s.whole(counts))}</b>{" "}
                    <span style={{ color: "#8b93a7" }}>
                      {s.whole(counts)}명 중 {s.part(counts)}명
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={ui.muted}>
        판정은 &quot;영상 고름&quot;으로 해요. &quot;다음 날 다시 옴&quot;은 다음 날이 다 지난
        사람만 세요.
      </p>
    </>
  );
}

function verdictText({ a, b, verdict }: GroupResult): string {
  switch (verdict.kind) {
    case "few":
      return `아직 인원이 부족해요 (A ${a.exposed}명, B ${b.exposed}명 · 각각 ${MIN_PEOPLE}명 필요)`;
    case "a":
      return "A가 확실히 좋아요";
    case "b":
      return "B가 확실히 좋아요";
    case "same":
      return "차이가 거의 없어요. 어느 쪽을 써도 괜찮아요";
    case "open":
      return "아직 확실하지 않아요. 더 지켜보세요";
  }
}
