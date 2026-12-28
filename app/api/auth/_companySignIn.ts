import { bindingId } from "@/app/api/_lib/browserProof";
import { NextRequest, NextResponse } from "next/server";
import {
  appendAuthCookie,
  clearAuthCookies,
  deviceCookieConfig,
  setCanonicalAuthCookies,
} from "@/app/api/_lib/authCookies";
import { appPath } from "@/app/utils/appPath";

export const companyProofCookie = "companySignInProof";
export const companyProofHeader = "X-Company-SignIn-Proof";
export const completionCookie = "companyCompletion";
const proofPath = appPath("/api/auth");
const completionPath = appPath("/api/company-access");

export type CompanyAuthResponse = {
  accessToken?: string;
  refreshToken?: string;
  kycToken?: string;
  sessionId?: string;
  deviceId?: string;
  passwordProof?: string;
  completionToken?: string;
  webRecoveryProof?: string;
  requiresTwoFactorEnable?: boolean;
  requiresTwoFactor?: boolean;
  companyAccess?: { status: string } | null;
  [key: string]: unknown;
};

export function authForwardingHeaders(req: NextRequest): Headers {
  const headers = new Headers({ "Content-Type": "application/json" });
  const cookies = ["authDeviceId", "authSessionId"].flatMap((name) => {
    const value = req.cookies.get(name)?.value;
    return value ? [`${name}=${encodeURIComponent(value)}`] : [];
  });
  if (cookies.length) headers.set("Cookie", cookies.join("; "));
  return headers;
}

export function publicSignInData({
  success, status, code, message, messageEn, messageAr, details, debugClientIp,
  requiresTwoFactorEnable, requiresTwoFactor, setupToken, companyAccess,
}: CompanyAuthResponse) {
  return {
    success, status, code, message, messageEn, messageAr, details, debugClientIp,
    requiresTwoFactorEnable, requiresTwoFactor, setupToken, companyAccess,
  };
}

export function applySignInCookies(response: NextResponse, data: CompanyAuthResponse, isLogin: boolean) {
  response.headers.set("Cache-Control", "no-store");
  if (data.deviceId) response.cookies.set("authDeviceId", data.deviceId, deviceCookieConfig);
  if (data.companyAccess) {
    const value = data.companyAccess.status === "approved" ? data.sessionId : data.completionToken;
    const marker = value ? bindingId(value) : "";
    if (marker) response.headers.set("X-CG-Binding", marker);
    response.cookies.set("cgBinding", marker, {
      ...deviceCookieConfig, httpOnly: false, maxAge: value ? (data.sessionId ? 10800 : 1200) : 0,
    });
  }
  if (isLogin || data.companyAccess) {
    appendAuthCookie(response, companyProofCookie, data.passwordProof ?? "", proofPath, data.passwordProof ? 120 : 0);
  }
  if (!data.companyAccess) {
    if (isLogin && data.passwordProof) appendAuthCookie(response, completionCookie, "", completionPath, 0);
    return;
  }

  if (data.companyAccess.status === "approved" && data.accessToken && data.refreshToken && data.sessionId) {
    setCanonicalAuthCookies(response, {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      kycToken: data.kycToken,
      authSessionId: data.sessionId,
    });
  } else {
    clearAuthCookies(response);
  }
  appendAuthCookie(response, completionCookie, data.completionToken ?? "",
    completionPath, data.completionToken ? 20 * 60 : 0);
}

export function clearCompanySignInCookies(response: NextResponse) {
  appendAuthCookie(response, companyProofCookie, "", proofPath, 0);
  appendAuthCookie(response, completionCookie, "", completionPath, 0);
}
