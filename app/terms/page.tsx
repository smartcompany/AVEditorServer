import type { Metadata } from "next";
import { Section, SiteShell, s } from "../site-shell";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `Terms of Service — ${SITE.appName}`,
};

const link = { color: "#4cc9f0" };

export default function TermsPage() {
  const contact = SITE.supportEmail || "(contact email)";
  return (
    <SiteShell>
      <h1 style={s.h1}>{SITE.appName} Terms of Service</h1>
      <p style={s.muted}>Effective {SITE.policyDate}</p>

      <Section title="1. Service">
        <p>
          These Terms of Service govern your use of {SITE.appFullName}
          {" "}(&ldquo;{SITE.appName}&rdquo; or &ldquo;the app&rdquo;), a video editing app for
          iPhone, Android and Mac with sharing to YouTube, TikTok and other
          services. By installing or using {SITE.appName}, you agree to these
          terms.
        </p>
      </Section>

      <Section title="2. User content">
        <p>
          You own and are responsible for the videos, music, and text you edit or
          upload with {SITE.appName}. You must not create or upload content that infringes others&apos;
          copyrights, publicity rights, or other rights.
        </p>
      </Section>

      <Section title="3. YouTube upload">
        <p>
          When you upload to YouTube from {SITE.appName}, the{" "}
          <a href="https://www.youtube.com/t/terms" style={link}>
            YouTube Terms of Service
          </a>{" "}
          and Community Guidelines apply. You are responsible for managing videos
          you upload.
        </p>
      </Section>

      <Section title="4. TikTok sharing">
        <p>
          When you post to TikTok from {SITE.appName}, the{" "}
          <a href="https://www.tiktok.com/legal/terms-of-service" style={link}>
            TikTok Terms of Service
          </a>{" "}
          also apply. {SITE.appName} only sends the video you choose, and you
          finish the post in TikTok.
        </p>
      </Section>

      <Section title="5. Subscription and ads">
        <p>
          Some {SITE.appName} effects require a subscription or watching an ad. Subscriptions
          renew automatically at the end of each period unless cancelled in your App
          Store or Google Play account settings. Refunds follow each store&apos;s
          policy. Effects and benefits may change as we improve the service.
        </p>
      </Section>

      <Section title="6. Limitation of liability">
        <p>
          {SITE.appName} is provided &ldquo;as is.&rdquo; To the extent permitted by law, we
          are not liable for loss or data loss caused by insufficient device storage
          or outages of third-party services (YouTube, app stores, and similar).
          Please back up important videos separately.
        </p>
      </Section>

      <Section title="7. Changes and governing law">
        <p>
          If these {SITE.appName} terms change, we will post the update on this page. These terms
          are governed by the laws of the Republic of Korea. Contact: {contact}
        </p>
      </Section>
    </SiteShell>
  );
}
