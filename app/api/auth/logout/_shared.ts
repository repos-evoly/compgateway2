import { browserProof, boundFetch, proofError } from "@/app/api/_lib/browserProof";
import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookies, clearCookieAtAllAuthPaths } from "@/app/api/_lib/authCookies";
import { companyProfileCookies } from "@/app/helpers/authentication/companyAccess";
import { clearCompanySignInCookies } from "../_companySignIn";
import { recoveryProofCookie, recoveryCookieConfig } from "../_authenticatorRecovery";
import { AUTH_API_BASE } from "../_base";

function failure(status: number) {
  return NextResponse.json({ success: false, code: "AUTH_LOGOUT_UNCONFIRMED" },
    { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  if (req.headers.get("sec-fetch-site") === "cross-site") return failure(403);
  // The browser sends the more specific cookie path first if both paths exist.
  const accessCookie = req.headers.get("cookie")?.split(";")
    .map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith("accessToken="));
  if (!accessCookie) return failure(401);

  try {
    const accessToken = decodeURIComponent(accessCookie.slice("accessToken=".length));
    const browser = await browserProof(req, accessToken);
    if (!browser) return proofError();
    const upstream = await boundFetch(browser, "auth", `${AUTH_API_BASE}/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    const confirmation = await upstream.json().catch(() => null);
    if (!upstream.ok || confirmation?.success !== true) {
      return failure(upstream.status === 401 ? 401 : 502);
    }
  } catch {
    return failure(502);
  }

  const result = NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  result.cookies.set(recoveryProofCookie, "", { ...recoveryCookieConfig, maxAge: 0 });
  clearCookieAtAllAuthPaths(result, "cgBinding");
  clearCompanySignInCookies(result);
  clearAuthCookies(result);
  for (const name of ["acceessToken", ...companyProfileCookies]) clearCookieAtAllAuthPaths(result, name);
  return result;
}
