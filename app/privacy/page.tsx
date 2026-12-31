import type { Metadata } from "next";
import { Section, SiteShell, s } from "../site-shell";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `Privacy Policy — ${SITE.appName}`,
};

const link = { color: "#4cc9f0" };

export default function PrivacyPage() {
  const contact = SITE.supportEmail || "(contact email)";
  return (
    <SiteShell>
      <h1 style={s.h1}>{SITE.appName} Privacy Policy</h1>
      <p style={s.muted}>Effective {SITE.privacyDate}</p>

      <Section title="1. Overview">
        <p>
          This Privacy Policy explains how {SITE.appFullName}
          {" "}(&ldquo;{SITE.appName}&rdquo; or &ldquo;the app&rdquo;), a video editing app for
          iPhone, Android and Mac, handles your data. {SITE.appName} handles
          personal data as little as possible. Videos and projects you edit stay on your device and are not
          uploaded to our servers unless you choose a share or upload feature.
        </p>
      </Section>

      <Section title="2. App account (sign-in)">
        <p>
          You can use basic editing without an account. Signing in (Apple, Google,
          or Kakao where available) creates an app account so we can link
          subscription status, credit balance, and optional push preferences to
          you. We store a Firebase user id and basic profile fields you provide
          (such as display name, email, and photo URL from the identity provider)
          on our servers.
        </p>
        <p>
          You can delete your app account in Settings → Delete account. That
          removes account-linked server data described in section 15. Store
          subscriptions are managed separately in your App Store or Google Play
          account and are not canceled automatically when you delete the app
          account.
        </p>
      </Section>

      <Section title="3. Google account and YouTube data">
        <ul>
          <li>
            When you choose &ldquo;YouTube upload,&rdquo; the app requests this
            permission via Google Sign-In:
            <ul>
              <li>
                <code>https://www.googleapis.com/auth/youtube.upload</code> — upload
                the selected video to your own YouTube channel
              </li>
            </ul>
          </li>
          <li>
            This scope is used only to upload the video you selected to{" "}
            <strong>your own YouTube channel</strong>, with the title, description,
            tags, privacy status, and optional thumbnail you enter.
          </li>
          <li>
            Upload-related requests go directly from your device to Google (YouTube
            Data API). Google account information, access tokens, and channel data
            are not sent to or stored on our servers, are not shared or sold to
            third parties, and are not used for advertising.
          </li>
          <li>
            {SITE.appName}&apos;s use and transfer of information received from
            Google APIs adheres to the{" "}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy"
              style={link}
            >
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements.
          </li>
          <li>
            The app uses YouTube API Services. When you use YouTube, the{" "}
            <a href="https://www.youtube.com/t/terms" style={link}>
              YouTube Terms of Service
            </a>{" "}
            and{" "}
            <a href="https://policies.google.com/privacy" style={link}>
              Google Privacy Policy
            </a>{" "}
            also apply.
          </li>
          <li>
            Revoke access any time via YouTube sign-out in the app, or at{" "}
            <a href="https://myaccount.google.com/permissions" style={link}>
              Google Account → Third-party access
            </a>
            .
          </li>
        </ul>
      </Section>

      <Section title="4. Data protection mechanisms for Google user data">
        <p>
          Security procedures are in place to protect the confidentiality of your
          Google user data. We use encryption and platform security controls to
          protect this information, as follows:
        </p>
        <ul>
          <li>
            <strong>Encryption in transit.</strong> All communication with Google
            APIs (including YouTube upload and OAuth token exchange) uses HTTPS /
            TLS. Traffic between the app and our servers also uses HTTPS / TLS.
          </li>
          <li>
            <strong>On-device secure storage.</strong> Google Sign-In credentials and
            session markers are stored only on your device using the platform secure
            store (iOS Keychain / Android Keystore via encrypted secure storage). We
            do not store Google access tokens, refresh tokens, or account
            identifiers on our servers for YouTube upload.
          </li>
          <li>
            <strong>Access control.</strong> Google user data is accessed only after
            you grant OAuth 2.0 consent, and only for the{" "}
            <code>youtube.upload</code> scope needed to upload to your own channel.
            Our backend has no credentials that can call Google APIs on your behalf
            for YouTube upload.
          </li>
          <li>
            <strong>Data minimization.</strong> Videos and projects remain on your
            device. We request the narrowest Google scope required for upload and do
            not collect Google profile, email, channel metadata, or video content
            onto our servers for that flow.
          </li>
          <li>
            <strong>No human access or secondary use.</strong> Our staff and systems
            do not read, copy, or process Google user data obtained through Google
            APIs. We do not sell Google user data, use it for advertising, credit
            decisions, or AI / machine-learning model training.
          </li>
          <li>
            <strong>Deletion and revocation.</strong> Signing out of YouTube in the
            app clears the local session marker. You can revoke the app&apos;s Google
            access at any time in Google Account → Third-party access, which
            invalidates tokens for further API calls.
          </li>
        </ul>
      </Section>

      <Section title="5. TikTok">
        <p>
          When you choose to post to TikTok from {SITE.appName}, the app connects to TikTok through
          TikTok&apos;s login and sharing APIs so you can publish a video you
          selected. TikTok account credentials and upload handling follow
          TikTok&apos;s terms and privacy policy. We may store tokens or account
          markers needed to complete posting you requested; we do not sell TikTok
          account data. You can disconnect TikTok in the app where available, or
          revoke access in your TikTok account settings.
        </p>
      </Section>

      <Section title="6. Stickers (Giphy)">
        <p>
          Sticker search uses the Giphy API. Search queries you enter for stickers
          are sent to Giphy to return results. Giphy may process those queries under
          its own terms and privacy policy. Stickers you place on a timeline stay in
          your local project unless you export or share the video.
        </p>
      </Section>

      <Section title="7. Push notifications">
        <p>
          If you allow notifications, the app registers a device push token (for
          example via Firebase Cloud Messaging) with our servers so we can send
          optional messages such as draft reminders, share follow-ups, or catalog
          updates. You can turn notification categories off in Settings, or disable
          notifications in system settings. Deleting your app account removes the
          account link from push registration where stored.
        </p>
      </Section>

      <Section title="8. Usage analytics and crash reports">
        <p>
          To improve the product, the app may send usage data to our server
          without your name or account: an app ID (random, or on Android a
          one-way code made from the device&apos;s ID for this app), platform (iOS/Android), app version, event names (for
          example app open, editor opened, export completed, Pro paywall shown and
          outcome), and IDs of effects used. We do not collect name, email,
          contacts, video or text content, or Google account data in this analytics
          stream. The app ID is also used to keep your credits and to give free
          offers once per device; it can stay the same after you delete and
          reinstall the app. This data is used for aggregate statistics only and is deleted
          after at most two years.
        </p>
        <p>
          The app also uses <strong>Google Analytics for Firebase</strong> with the
          same event names. Google receives an app instance identifier, device
          model, operating system and app version, language, approximate country or
          region derived from your IP address, and session information. We do not
          send your name, email, account ID, videos, or text to Google Analytics.
          Ad personalization signals are turned off, the data is not used to track
          you across other companies&apos; apps or websites, and on iOS the app
          does not request the advertising identifier for analytics. Google
          processes this data as our service provider under the{" "}
          <a href="https://firebase.google.com/support/privacy" style={link}>
            Firebase privacy terms
          </a>
          ; we keep it for up to 14 months.
        </p>
        <p>
          If the app crashes, <strong>Firebase Crashlytics</strong> sends a crash
          report (stack trace, device model, operating system and app version, and
          an installation identifier) so we can fix the problem. The usage
          data above also notes that a crash happened, the kind of error, and
          the screen and action before it. Crash reports do not include your
          videos or text.
        </p>
      </Section>

      <Section title="9. Advertising">
        <p>
          If a free user chooses to watch an ad to use a Pro effect once, a Google
          AdMob ad may be shown. AdMob may use device information such as an
          advertising identifier for delivery and measurement, under{" "}
          <a href="https://policies.google.com/technologies/ads" style={link}>
            Google advertising policies
          </a>
          . You can turn off ad personalization in your device settings. AdMob
          advertising does not receive Google user data obtained through the YouTube
          OAuth scopes.
        </p>
      </Section>

      <Section title="10. Payments (subscription)">
        <p>
          Subscriptions are processed by the App Store or Google Play; the app does
          not receive card or other payment details. Our server verifies store
          receipts/tokens against your signed-in account to check subscription
          status. Cancel a subscription in your store account settings.
        </p>
      </Section>

      <Section title="11. Effect / music catalog and music search">
        <p>
          The app downloads transition effects, text templates, and music catalogs
          from our server. When you search for music, your search query is sent to
          our server and to music providers (Jamendo, Pixabay). No personal data is
          sent in that process beyond the query itself.
        </p>
      </Section>

      <Section title="12. Auto captions">
        <p>
          When you use auto captions, the app extracts only the audio track of
          your video clips (up to 5 minutes, compressed) and sends it to our
          server, which passes it to Google&apos;s Gemini API to transcribe the
          speech into timed captions. The video itself is not uploaded. We do
          not store the audio or the transcript on our server; they are used
          only to return the captions to your device. Google processes the
          request as our service provider under the{" "}
          <a href="https://ai.google.dev/gemini-api/terms">
            Gemini API Additional Terms of Service
          </a>
          .
        </p>
      </Section>

      <Section title="13. AI scene captions">
        <p>
          When you use AI scene captions, the app makes a small
          copy of your video (at most one low-resolution picture per second,
          up to 3 minutes, without location data) and sends it, in some cases
          together with the sound of your video clips, to our server, which passes it to Google&apos;s Gemini API to
          write captions, which may name a recognizable landmark shown in
          the video. The pictures may show people if they appear in your
          video; we do not use them to identify anyone. We do not store
          the pictures, the sound or the captions on our server. Google processes the
          request as our service provider under the{" "}
          <a href="https://ai.google.dev/gemini-api/terms">
            Gemini API Additional Terms of Service
          </a>
          . Nothing is sent unless you start this feature.
        </p>
      </Section>

      <Section title="14. AI Magic Edit and AI voice">
        <p>
          When you use AI Magic Edit, the app makes small, low-resolution
          pictures of the videos and photos you picked, without location data,
          and sends them to our server together with any request you typed. If
          your videos have sound, the app also sends their audio to turn speech
          into text. Our server passes this to Google&apos;s Gemini API to choose
          scenes and to write the title and captions, which may name a
          recognizable place shown in the video. The pictures may show people if
          they appear in your videos; we do not use them to identify anyone.
        </p>
        <p>
          When you add AI narration, or have a text read aloud in an AI voice,
          the app sends the text to be read and the voice you chose to our
          server, which passes them to Google&apos;s Gemini API to make the
          speech. The voices are synthetic; we do not copy your voice.
        </p>
        <p>
          We do not store the pictures, the sound, the texts or the generated
          speech on our server. The finished video is made on your device. Google
          processes the requests as our service provider under the{" "}
          <a href="https://ai.google.dev/gemini-api/terms">
            Gemini API Additional Terms of Service
          </a>
          . Nothing is sent unless you start these features.
        </p>
      </Section>

      <Section title="15. Retention and deletion">
        <p>
          Videos and projects remain on your device and are removed when you delete
          them in the app or uninstall the app. YouTube OAuth tokens for upload are
          not retained on our servers.
        </p>
        <p>
          To delete your app account and associated server profile / credit link /
          push account association, use Settings → Delete account in the app, or
          contact us below. See also our{" "}
          <a href="/data-deletion" style={link}>
            Data deletion
          </a>{" "}
          page. Uninstalling the app alone may not remove server account records
          until you delete the account or request deletion.
        </p>
      </Section>

      <Section title="16. Children">
        <p>
          The app is not directed at children under 13, and we do not knowingly
          collect personal information from children.
        </p>
      </Section>

      <Section title="17. Changes and contact">
        <p>
          If this {SITE.appName} Privacy Policy changes, we will post the update on this page and revise
          the effective date. Contact: {contact}
        </p>
      </Section>
    </SiteShell>
  );
}
