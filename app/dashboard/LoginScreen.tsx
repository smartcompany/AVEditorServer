import type { CSSProperties } from "react";
import type { DashboardLoginError } from "@/lib/dashboard-auth";

const ERROR_LABELS: Record<DashboardLoginError, string> = {
  missing_credential: "Google 로그인 결과를 받지 못했습니다. 다시 시도해 주세요.",
  login_expired: "로그인 시간이 지났습니다. 다시 시도해 주세요.",
  invalid_id_token:
    "Google 로그인 확인에 실패했습니다. 다시 시도해 주세요. 계속되면 서버의 GOOGLE_CLIENT_ID를 확인해 주세요.",
  email_unverified: "이메일 인증이 안 된 Google 계정입니다.",
  email_not_allowed: "이 Google 계정은 대시보드를 볼 수 없습니다.",
  google_client_id_missing: "서버에 GOOGLE_CLIENT_ID가 없어 로그인할 수 없습니다.",
  session_secret_missing: "서버에 DASHBOARD_SECRET이 없어 로그인할 수 없습니다.",
};

function errorLabel(code: string): string {
  return Object.hasOwn(ERROR_LABELS, code)
    ? ERROR_LABELS[code as DashboardLoginError]
    : "로그인하지 못했습니다. 다시 시도해 주세요.";
}

export default function LoginScreen({ error }: { error: string | null }) {
  return (
    <main style={styles.center}>
      <div style={styles.card}>
        <p style={styles.eyebrow}>EasyCut · Dashboard</p>
        <h1 style={styles.h1}>관리자 로그인</h1>
        <p style={styles.body}>허용된 Google 계정만 들어올 수 있습니다.</p>
        <a href="/api/dashboard/google/start" style={styles.button}>
          Google로 로그인
        </a>
        {error && (
          <p role="alert" style={styles.error}>
            {errorLabel(error)}
          </p>
        )}
      </div>
    </main>
  );
}

const styles: Record<string, CSSProperties> = {
  center: { minHeight: "80vh", display: "grid", placeItems: "center", padding: 24 },
  card: {
    width: "min(420px, 100%)",
    boxSizing: "border-box",
    background: "#151923",
    border: "1px solid #2a3142",
    borderRadius: 16,
    padding: 28,
  },
  eyebrow: { letterSpacing: "0.08em", color: "#8b93a7", fontSize: 12, margin: 0 },
  h1: { fontSize: 24, margin: "8px 0 10px", color: "#f4f6fb" },
  body: { color: "#b7bfcf", fontSize: 14, lineHeight: 1.5, margin: "0 0 20px" },
  button: {
    display: "block",
    textAlign: "center",
    textDecoration: "none",
    background: "#fff",
    color: "#1f1f1f",
    borderRadius: 999,
    padding: "12px 16px",
    fontWeight: 600,
    fontSize: 14,
  },
  error: { color: "#ff8a8a", fontSize: 13, lineHeight: 1.5, margin: "14px 0 0" },
};
