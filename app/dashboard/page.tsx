import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { getAutoCutThemes } from "@/lib/auto-cut-theme-store";
import { getBackgroundCatalog } from "@/lib/background-catalog-store";
import {
  DASHBOARD_COOKIE,
  dashboardLoginSetupError,
  readDashboardSession,
} from "@/lib/dashboard-auth";
import { MUSIC_GENRES } from "@/lib/music";
import { getEffectTiers } from "@/lib/effect-tier-store";
import { getPlansConfig } from "@/lib/plans-config-store";
import { getTextPackCatalog } from "@/lib/text-catalog-store";
import { getTransitionCatalog } from "@/lib/transition-catalog-store";
import DashboardClient from "./DashboardClient";
import LoginScreen from "./LoginScreen";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = {
  searchParams: Promise<{ login_error?: string | string[] }>;
};

export default async function DashboardPage({ searchParams }: Props) {
  // Checked before anything is loaded: signed out, the page carries no data.
  const session = readDashboardSession((await cookies()).get(DASHBOARD_COOKIE)?.value);
  if (!session) {
    const { login_error: loginError } = await searchParams;
    const error = typeof loginError === "string" ? loginError : null;
    return <LoginScreen error={dashboardLoginSetupError() ?? error} />;
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto")?.split(",")[0] ?? (host.startsWith("localhost") ? "http" : "https");
  const origin = `${proto}://${host}`;
  const [transitions, text, backgrounds, plans, autoCutThemes, effectTiers] = await Promise.all([
    getTransitionCatalog(),
    getTextPackCatalog(origin),
    getBackgroundCatalog(origin),
    getPlansConfig(),
    // The other tabs must open even when this one cannot be read.
    getAutoCutThemes().catch((error) => {
      console.warn("[dashboard] auto-cut themes read failed:", error);
      return null;
    }),
    getEffectTiers().catch((error) => {
      console.warn("[dashboard] effect tiers read failed:", error);
      return null;
    }),
  ]);
  return (
    <DashboardClient
      session={session}
      initialTransitions={transitions}
      initialText={text}
      initialBackgrounds={backgrounds}
      initialPlans={plans}
      initialAutoCutThemes={autoCutThemes}
      initialEffectTiers={effectTiers?.tiers ?? null}
      musicGenres={MUSIC_GENRES.map((genre) => ({
        id: genre.query,
        label: genre.labels[1] ?? genre.query,
      }))}
      freeTransitions={transitions.items
        .filter((item) => item.accessTier === "free")
        .map((item) => ({ id: item.id, label: item.titles?.ko ?? item.title }))}
    />
  );
}
