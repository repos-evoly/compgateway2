import { NextResponse } from "next/server";
import { APP_BASE_PATH } from "@/app/utils/appPath";

const cookiePath = APP_BASE_PATH || "/";
const legacyCookiePath = cookiePath === "/" ? "/Companygw" : "/";

const AUTH_COOKIE_SECONDS = 60 * 180;
const DEVICE_COOKIE_SECONDS = 60 * 60 * 24 * 365;
const COOKIE_SECURE =
  process.env.NEXT_PUBLIC_COOKIE_SECURE?.trim().toLowerCase() !== "false";

export const deviceCookieConfig = {
  httpOnly: true as const,
  secure: COOKIE_SECURE,
  sameSite: "lax" as const,
  path: cookiePath,
  maxAge: DEVICE_COOKIE_SECONDS,
};

export type AuthCookieValues = {
  accessToken?: string;
  refreshToken?: string;
  kycToken?: string;
  authSessionId?: string;
};

const authCookieNames = [
  "accessToken",
  "refreshToken",
  "kycToken",
  "authSessionId",
] as const;

type AuthCookieName = (typeof authCookieNames)[number];

function expireCookie(
  response: NextResponse,
  name: string,
  path: string,
): void {
  appendAuthCookie(response, name, "", path, 0);
}

export function appendAuthCookie(
  response: NextResponse,
  name: string,
  value: string,
  path: string,
  maxAge: number
): void {
  // ResponseCookies is keyed by cookie name and cannot emit two paths for one name.
  response.headers.append("Set-Cookie",
    `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${COOKIE_SECURE ? "; Secure" : ""}`);
}

export function setCanonicalAuthCookies(
  response: NextResponse,
  values: AuthCookieValues,
): void {
  for (const [name, value] of Object.entries(values) as [
    AuthCookieName,
    string | undefined,
  ][]) {
    if (!value) continue;

    // Prevent old cookies at the alternate path from competing with this session.
    expireCookie(response, name, legacyCookiePath);
    appendAuthCookie(response, name, value, cookiePath, AUTH_COOKIE_SECONDS);
  }
}

export function clearAuthCookies(response: NextResponse): void {
  for (const name of authCookieNames) {
    clearCookieAtAllAuthPaths(response, name);
  }
}

export function clearCookieAtAllAuthPaths(
  response: NextResponse,
  name: string,
): void {
  expireCookie(response, name, cookiePath);
  expireCookie(response, name, legacyCookiePath);
}
