import { headers } from "next/headers";
import { getAutoCutThemes } from "@/lib/auto-cut-theme-store";
import { getBackgroundCatalog } from "@/lib/background-catalog-store";
import { MUSIC_GENRES } from "@/lib/music";
import { getEffectTiers } from "@/lib/effect-tier-store";
import { getPlansConfig } from "@/lib/plans-config-store";
import { getTextPackCatalog } from "@/lib/text-catalog-store";
import { getTransitionCatalog } from "@/lib/transition-catalog-store";
import DashboardClient from "./DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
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
