import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { campaignFrom, pickStoreRedirect, withCampaign } from '@/lib/applink';

/**
 * `/applink` — UA 기준 App Store / Play Store 302 (iOS 미출시 시 `/applink/social`).
 * `?ct=<채널>` 을 붙이면 스토어 캠페인(App Store `ct`, Play UTM)으로 넘긴다.
 * X·카카오 등 인앱 WebView는 `/applink/social` (HTML + 버튼) 사용.
 * 루트 `/` 는 엔드포인트 안내 페이지라 건드리지 않는다.
 *
 * Dashboard auth is Google Sign-In (session cookie set by /api/dashboard/google/callback).
 */
export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;

  if (path === '/applink') {
    const ua = request.headers.get('user-agent') ?? '';
    const target = pickStoreRedirect(ua);
    if (target.startsWith('/')) {
      const social = request.nextUrl.clone();
      social.pathname = target;
      return NextResponse.redirect(social, 302);
    }
    // `/applink?ct=youtube` tags the store visit with its channel.
    const campaign = campaignFrom(request.nextUrl.searchParams.get('ct'));
    return NextResponse.redirect(withCampaign(target, campaign), 302);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/applink'],
};
