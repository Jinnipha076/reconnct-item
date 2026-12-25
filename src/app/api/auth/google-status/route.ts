import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) {
    return NextResponse.json({ ready: false, reason: "missing_supabase_url" });
  }

  try {
    const { origin } = new URL(request.url);
    const authorizeUrl = `${supabaseUrl}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(
      `${origin}/auth/callback`
    )}`;

    const res = await fetch(authorizeUrl, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
    });

    // A properly configured Google provider responds with 302 redirect to accounts.google.com
    const location = res.headers.get("location") || "";
    if (res.status >= 300 && res.status < 400 && location.includes("google.com")) {
      return NextResponse.json({ ready: true });
    }

    const bodyText = await res.text().catch(() => "");
    if (bodyText.toLowerCase().includes("missing oauth secret")) {
      return NextResponse.json({ ready: false, reason: "missing_oauth_secret" });
    }
    if (bodyText.toLowerCase().includes("not enabled")) {
      return NextResponse.json({ ready: false, reason: "provider_disabled" });
    }

    return NextResponse.json({ ready: false, reason: "unconfigured" });
  } catch {
    return NextResponse.json({ ready: false, reason: "network_error" });
  }
}
