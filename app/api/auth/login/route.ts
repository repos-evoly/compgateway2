import { browserProof, boundFetch, proofError } from "@/app/api/_lib/browserProof";
import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { isRecoveryBrowserKey, recoveryBrowserCookie, recoveryBrowserHeader, recoveryCookieConfig, recoveryProofCookie } from "../_authenticatorRecovery";
import { applySignInCookies, authForwardingHeaders, publicSignInData, type CompanyAuthResponse } from "../_companySignIn";

const AUTH_BASE = process.env.NEXT_PUBLIC_AUTH_API; 
// e.g. https://compgw.backend.bcd.ly/compauthapi/api/auth

if (!AUTH_BASE) {
  // Fail fast at boot if misconfigured
  // (Next will throw at import time in dev)
  throw new Error("NEXT_PUBLIC_AUTH_API is not defined");
}

export async function POST(req: NextRequest) {
  const browser = await browserProof(req);
  if (!browser) return proofError();
  const body = await req.text();
  const headers = authForwardingHeaders(req);
  const existingBrowserKey = req.cookies.get(recoveryBrowserCookie)?.value;
  const browserKey = isRecoveryBrowserKey(existingBrowserKey) ? existingBrowserKey : randomBytes(32).toString("hex");
  headers.set(recoveryBrowserHeader, browserKey);

  const upstream = await boundFetch(browser, "auth", `${AUTH_BASE}/company/login`, {
    method: "POST",
    redirect: "error",
    headers,
    body,
    cache: "no-store",
  });

  const text = await upstream.text();

  // Pass through error statuses directly
  if (!upstream.ok) {
    return new NextResponse(text || "Login failed", {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("content-type") ?? "text/plain" },
    });
  }

  let data: CompanyAuthResponse;
  try {
    data = JSON.parse(text) as CompanyAuthResponse;
  } catch {
    return NextResponse.json({ success: false }, { status: 502 });
  }

  // Older CompAuth deployments issue unbound tokens that fail on the first heartbeat.
  if ((data.requiresTwoFactor || data.requiresTwoFactorEnable) &&
      upstream.headers.get("X-CG-Browser-Key") !== browser.key) {
    const messageEn = "The sign-in service needs a security update. Please contact your administrator.";
    return NextResponse.json({
      success: false, status: 503, code: "AUTH_BROWSER_BINDING_UNAVAILABLE",
      message: messageEn, messageEn,
      messageAr: "خدمة تسجيل الدخول بحاجة إلى تحديث أمني. يرجى التواصل مع مسؤول النظام.",
    }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const { webRecoveryProof } = data;
  const recoveryAttempt = data.requiresTwoFactor === true && typeof webRecoveryProof === "string" && webRecoveryProof.length <= 2048 && webRecoveryProof.length > 0
    ? randomBytes(16).toString("hex") : undefined;
  const res = NextResponse.json({ ...publicSignInData(data), recoveryAttempt }, { status: 200 });
  res.headers.set("Cache-Control", "no-store");
  if (recoveryAttempt) {
    res.cookies.set(recoveryBrowserCookie, browserKey, recoveryCookieConfig);
    res.cookies.set(recoveryProofCookie, `${recoveryAttempt}.${webRecoveryProof}`, { ...recoveryCookieConfig, maxAge: 300 });
  } else {
    res.cookies.set(recoveryProofCookie, "", { ...recoveryCookieConfig, maxAge: 0 });
  }

  applySignInCookies(res, data, true);
  return res;
}
