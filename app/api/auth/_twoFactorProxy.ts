import { browserProof, boundFetch, proofError } from "@/app/api/_lib/browserProof";
import { NextRequest, NextResponse } from "next/server";
import { AUTH_API_BASE } from "./_base";
import {
  applySignInCookies, authForwardingHeaders, companyProofCookie, companyProofHeader,
  publicSignInData, type CompanyAuthResponse,
} from "./_companySignIn";

export async function handleTwoFactorVerification(
  req: NextRequest,
  endpoint: "verify-2fa" | "verify-initial-2fa"
): Promise<NextResponse> {
  const browser = await browserProof(req);
  if (!browser) return proofError();
  const headers = authForwardingHeaders(req);
  const proof = req.cookies.get(companyProofCookie)?.value;
  if (proof) headers.set(companyProofHeader, proof);

  const upstream = await boundFetch(browser, "auth", `${AUTH_API_BASE}/company/${endpoint}`, {
    method: "POST",
    redirect: "error",
    headers,
    body: await req.text(),
    cache: "no-store",
  });
  const text = await upstream.text();
  if (!upstream.ok) {
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("content-type") ?? "text/plain", "Cache-Control": "no-store" },
    });
  }

  let data: CompanyAuthResponse;
  try {
    data = JSON.parse(text) as CompanyAuthResponse;
  } catch {
    return NextResponse.json({ success: false }, { status: 502 });
  }
  const res = NextResponse.json(publicSignInData(data), { status: upstream.status });
  applySignInCookies(res, data, false);
  return res;
}
