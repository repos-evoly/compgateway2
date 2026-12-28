import { browserProof, boundFetch, proofError } from "@/app/api/_lib/browserProof";
import { NextRequest, NextResponse } from "next/server";
import { fetchRefreshTokensSingleFlight } from "@/app/api/_lib/authProxy";
import { clearAuthCookies, setCanonicalAuthCookies } from "@/app/api/_lib/authCookies";

const AUTH_BASE = process.env.NEXT_PUBLIC_AUTH_API;

if (!AUTH_BASE) {
  throw new Error("NEXT_PUBLIC_AUTH_API is not defined");
}

function buildCookieHeader(req: NextRequest): string | undefined {
  const cookieNames = ["authDeviceId", "authSessionId"] as const;
  const cookies = cookieNames
    .map((name) => {
      const value = req.cookies.get(name)?.value;
      return value ? `${name}=${encodeURIComponent(value)}` : null;
    })
    .filter(Boolean);

  return cookies.length > 0 ? cookies.join("; ") : undefined;
}

export async function POST(req: NextRequest) {
  const accessToken = req.cookies.get("accessToken")?.value;

  if (!accessToken) {
    const res = NextResponse.json(
      {
        success: false,
        status: 401,
        code: "AUTH_SESSION_MISSING",
        message: "Authentication session is missing.",
      },
      { status: 401 }
    );
    clearAuthCookies(res);
    return res;
  }

  const proof = await browserProof(req, accessToken);
  if (!proof) return proofError();
  const cookieHeader = buildCookieHeader(req);
  const refreshToken = req.cookies.get("refreshToken")?.value;
  let expires = 0;
  try {
    // Timing hint only. Both credentials are validated by CompAuth.
    expires = Number(JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString()).exp);
  } catch { /* let the server reject a malformed token */ }
  const rotated = refreshToken && expires && expires * 1000 <= Date.now() + 60_000
    ? await fetchRefreshTokensSingleFlight(accessToken, refreshToken, proof) : null;
  const upstream = await boundFetch(proof, "auth", `${AUTH_BASE}/session/heartbeat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${rotated?.accessToken ?? accessToken}`,
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    },
    cache: "no-store", redirect: "error",
  });

  const text = await upstream.text();
  const contentType = upstream.headers.get("content-type") ?? "application/json";
  let parsed: { status?: number } | null = null;
  try {
    parsed = text ? (JSON.parse(text) as { status?: number }) : null;
  } catch {
    parsed = null;
  }

  const res = new NextResponse(text, {
    status: upstream.status,
    headers: { "Content-Type": contentType },
  });

  if (rotated) setCanonicalAuthCookies(res, { accessToken: rotated.accessToken, refreshToken: rotated.refreshToken, authSessionId: rotated.sessionId });
  if (upstream.status === 401 || upstream.status === 403 || parsed?.status === 401 || parsed?.status === 403) {
    clearAuthCookies(res);
  }

  return res;
}
