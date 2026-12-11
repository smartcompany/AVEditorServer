import type { Metadata } from "next";
import Link from "next/link";
import { Section, SiteShell, s } from "./site-shell";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `${SITE.appName} — Easy Shorts editor with auto captions`,
  description:
    "EasyClip is a mobile video editor for Shorts: trim clips, add auto captions, text, transitions and music, then upload to YouTube or share to TikTok and Instagram.",
};

/** App homepage (also the homepage URL for Google OAuth verification). */
export default function HomePage() {
  return (
    <SiteShell>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
          marginTop: 28,
          marginBottom: 8,
        }}
      >
        {/* Same mark as OAuth consent logo — brand verification matches homepage. */}
        <img
          src="/easyclip-oauth-logo-120.png"
          width={72}
          height={72}
          alt="EasyClip"
          style={{ borderRadius: 16, flexShrink: 0 }}
        />
        <h1 style={{ ...s.h1, margin: 0 }}>EasyClip</h1>
      </div>
      <p style={{ ...s.body, fontSize: 18, fontWeight: 600, marginTop: 0 }}>
        Edit Shorts with auto captions and upload to YouTube — in one app
      </p>
      <p style={s.body}>
        {SITE.appName} is a mobile video editor for making Shorts: trim clips,
        turn speech into captions automatically, add text, transitions and
        music, then upload to your own YouTube channel or share to TikTok and
        Instagram.
      </p>
      <p style={{ marginTop: 16 }}>
        <a href={SITE.downloadUrl} style={downloadButton}>
          Download {SITE.appName}
        </a>
      </p>

      <Section title="Features">
        <ul>
          <li>
            <strong>Auto captions</strong>: speech in your clips or voice
            recordings becomes timed captions (16 languages, or auto-detect),
            styled with any text effect or template
          </li>
          <li>Edit all texts on one screen</li>
          <li>Trim and split clips, with 50 transitions between clips</li>
          <li>Text effects and animated text templates</li>
          <li>Background music and voice recording</li>
          <li>Export vertical (9:16) Shorts and save to the device</li>
          <li>
            <strong>YouTube upload</strong>: sign in with your own Google
            account and publish the edited video as a Short on your channel
          </li>
          <li>Share to TikTok and Instagram</li>
        </ul>
      </Section>

      <Section title="Use of Google / YouTube data">
        <p>
          {SITE.appName} requests YouTube upload permission (
          <code>youtube.upload</code>) only when you choose to upload. That
          scope is used only to upload the video you selected, with the title,
          description, and privacy status you enter, to{" "}
          <strong>your own channel</strong>. Upload goes directly from your
          device to YouTube; Google account data is not sent to or stored on{" "}
          {SITE.appName} servers. See the{" "}
          <Link href="/privacy" style={{ color: "#4cc9f0" }}>
            Privacy Policy
          </Link>
          .
        </p>
      </Section>

      <Section title="Download">
        <ul>
          <li>
            <a href={SITE.appStoreUrl} style={{ color: "#4cc9f0" }}>
              App Store
            </a>{" "}
            (iPhone, iPad)
          </li>
          <li>
            {SITE.playStoreLive ? (
              <a href={SITE.playStoreUrl} style={{ color: "#4cc9f0" }}>
                Google Play
              </a>
            ) : (
              <>Google Play — coming soon</>
            )}{" "}
            (Android)
          </li>
        </ul>
      </Section>
    </SiteShell>
  );
}

const downloadButton = {
  display: "inline-block",
  padding: "12px 22px",
  borderRadius: 12,
  background: "#4cc9f0",
  color: "#0b0d12",
  fontWeight: 700,
  textDecoration: "none",
} as const;
