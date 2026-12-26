"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ui } from "./ui";

type Props = { email: string; expiresAt: number };

/**
 * Signed-in account and sign-out. When the sign-in ends it asks for a new one in
 * another browser tab, so edits that are not saved yet stay on this page.
 */
export default function SessionBar({ email, expiresAt: initialExpiresAt }: Props) {
  const [expiresAt, setExpiresAt] = useState(initialExpiresAt);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setEnded(true), Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [expiresAt]);

  // Coming back to this tab: the sign-in may have been renewed or ended elsewhere.
  useEffect(() => {
    const check = async () => {
      const session = await fetch("/api/dashboard/session", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null);
      if (!session) return;
      if (typeof session.expiresAt !== "number") {
        setEnded(true);
        return;
      }
      setExpiresAt(session.expiresAt);
      setEnded(false);
    };
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, []);

  const logout = async () => {
    setError(null);
    const res = await fetch("/api/dashboard/session", { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      setError("로그아웃하지 못했습니다. 다시 시도해 주세요.");
      return;
    }
    window.location.assign("/dashboard");
  };

  if (ended) {
    return (
      <div role="alert" style={styles.ended}>
        <span>
          로그인이 끝나 조회와 저장이 안 됩니다. 새 탭에서 로그인한 뒤 이 탭으로 돌아오면
          수정하던 내용을 이어서 저장할 수 있습니다.
        </span>
        <a
          href="/api/dashboard/google/start"
          target="_blank"
          rel="noopener"
          style={{ ...ui.btnPrimary, textDecoration: "none", whiteSpace: "nowrap" }}
        >
          다시 로그인
        </a>
      </div>
    );
  }

  return (
    <div style={ui.actions}>
      {error && <span style={{ color: "#ff8a8a", fontSize: 13 }}>{error}</span>}
      <span style={{ color: "#8b93a7", fontSize: 13 }}>{email}</span>
      <button type="button" style={ui.btnGhost} onClick={() => void logout()}>
        로그아웃
      </button>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  ended: {
    position: "fixed",
    left: 16,
    right: 16,
    bottom: 16,
    zIndex: 1000,
    display: "flex",
    flexWrap: "wrap",
    gap: 12,
    alignItems: "center",
    justifyContent: "space-between",
    background: "#2a2118",
    border: "1px solid #6b4a1f",
    color: "#ffd9a8",
    borderRadius: 12,
    padding: "14px 16px",
    fontSize: 14,
    lineHeight: 1.5,
  },
};
