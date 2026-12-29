import { bindingId, browserProof, boundFetch, proofError, type Proof } from "@/app/api/_lib/browserProof";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { setCanonicalAuthCookies } from "@/app/api/_lib/authCookies";

export type TokenPair = {
  accessToken: string;
  refreshToken: string;
  sessionId?: string;
};

type ProxyOptions = {
  method?: string;
  headers?: HeadersInit;
  body?: ArrayBuffer;
  forwardRequestHeaders?: boolean;
  service?: "devices";
};

type RefreshFlight = {
  promise: Promise<TokenPair | null>;
  expiresAt: number;
};

// Several route handlers can discover an expired access token at the same
// time. CompAuth rotates refresh tokens, so those requests must share one
// refresh result instead of racing with the same one-time credential.
const REFRESH_FLIGHT_TTL_MS = 30_000;
const refreshFlights = new Map<string, RefreshFlight>();

const shouldRefresh = async (response: Response): Promise<boolean> => {
  if (response.status === 401) return true;
  if (response.status !== 403) return false;

  // The Mobile BFF can surface an expired forwarded user JWT as an upstream
  // authorization error because its private CompGate route also authenticates
  // the BFF service identity. Refresh that authentication-specific response,
  // but never refresh a real device-administrator permission denial.
  try {
    const body = (await response.clone().json()) as { code?: unknown };
    return body.code === "device_administration_upstream_error";
  } catch {
    return false;
  }
};

const sanitizeCookie = (value?: string): string | undefined => {
  if (!value) return undefined;
  try {
    return decodeURIComponent(value).replace(/^"|"$/g, "");
  } catch {
    return value.replace(/^"|"$/g, "");
  }
};

export const ensureCompanyGatewayPath = (raw: string): string => {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) {
    return trimmed;
  }

  // If the base already includes an /api segment, respect it as-is.
  if (/\/api\b/.test(trimmed)) {
    return trimmed;
  }

  // Otherwise, assume the API lives under an /api suffix.
  return `${trimmed}/api`;
};

const getBaseApiRoot = (): string => {
  const base = process.env.NEXT_PUBLIC_BASE_API;
  if (!base) {
    throw new Error("NEXT_PUBLIC_BASE_API is not defined");
  }
  return ensureCompanyGatewayPath(base);
};

const getAuthApiRoot = (): string => {
  const base = process.env.NEXT_PUBLIC_AUTH_API;
  if (!base) {
    throw new Error("NEXT_PUBLIC_AUTH_API is not defined");
  }
  return ensureCompanyGatewayPath(base);
};

const getRefreshUrl = (): string => `${getAuthApiRoot()}/refresh-token`;

export const buildBaseApiUrl = (path: string): URL => {
  const base = getBaseApiRoot();
  const normalized = path.replace(/^\//, "");
  const root = new URL(base + "/");
  const target = new URL(normalized, root);
  if (target.origin !== root.origin || !target.pathname.startsWith(root.pathname) ||
      target.username || target.password || /[\\?#]|%(?:2f|5c|25|2e)/i.test(normalized)) {
    throw new Error("Invalid API path");
  }
  return target;
};

const fetchRefreshTokens = async (
  accessToken: string,
  refreshToken: string,
  proof: Proof
): Promise<TokenPair | null> => {
  const res = await boundFetch(proof, "auth", getRefreshUrl(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ refreshToken }),
    redirect: "error",
    cache: "no-store",
  });

  if (!res.ok) {
    return null;
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return null;
  }

  if (
    !data ||
    typeof (data as Partial<TokenPair>).accessToken !== "string" ||
    typeof (data as Partial<TokenPair>).refreshToken !== "string"
  ) {
    return null;
  }

  return data as TokenPair;
};

export const fetchRefreshTokensSingleFlight = (
  accessToken: string,
  refreshToken: string,
  proof: Proof
): Promise<TokenPair | null> => {
  const now = Date.now();
  const flightKey = bindingId(JSON.stringify([proof.key, accessToken, refreshToken]));
  const existing = refreshFlights.get(flightKey);
  if (existing && existing.expiresAt > now) {
    return existing.promise;
  }

  const promise = fetchRefreshTokens(accessToken, refreshToken, proof);
  const flight: RefreshFlight = {
    promise,
    expiresAt: now + REFRESH_FLIGHT_TTL_MS,
  };
  refreshFlights.set(flightKey, flight);

  const cleanup = setTimeout(() => {
    if (refreshFlights.get(flightKey) === flight) {
      refreshFlights.delete(flightKey);
    }
  }, REFRESH_FLIGHT_TTL_MS);
  cleanup.unref?.();

  return promise;
};

export const proxyUpstream = async (
  req: NextRequest,
  target: URL,
  options: ProxyOptions = {}
): Promise<{ upstream: Response; refreshed?: TokenPair }> => {
  const cookieStore = await cookies();
  let accessToken = sanitizeCookie(cookieStore.get("accessToken")?.value);
  const refreshToken = sanitizeCookie(cookieStore.get("refreshToken")?.value);

  if (!accessToken) {
    const body = JSON.stringify({ message: "Missing access token" });
    return {
      upstream: new Response(body, {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    };
  }

  const proof = await browserProof(req, accessToken);
  if (!proof) return { upstream: proofError() };
  const method = options.method ?? req.method;

  let bodyBuffer: ArrayBuffer | undefined = options.body;
  if (
    bodyBuffer === undefined &&
    method !== "GET" &&
    method !== "HEAD"
  ) {
    bodyBuffer = await req.arrayBuffer();
  }

  const hopByHopHeaders = new Set([
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
  ]);

  const buildHeaders = (bearer: string): Headers => {
    const headers = new Headers(options.headers);

    const grant = req.headers.get("X-Transaction-Authorization");
    if (grant && /^[A-F0-9]{64}$/.test(grant) && req.method === "POST" &&
        /\/(?:post|repost|approve|entries\/add)$/.test(target.pathname)) {
      headers.set("X-Transaction-Authorization", grant);
    }
    if (options.forwardRequestHeaders !== false) {
      req.headers.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (
          !["accept", "accept-language", "content-type", "if-match", "idempotency-key", "range"].includes(lower) ||
          hopByHopHeaders.has(lower) ||
          lower === "cookie" ||
          lower === "authorization" ||
          lower === "content-length"
        ) {
          return;
        }
        if (!headers.has(key)) {
          headers.set(key, value);
        }
      });
    }

    const contentType = req.headers.get("content-type");
    if (contentType && !headers.has("content-type")) {
      headers.set("content-type", contentType);
    }
    const accept = req.headers.get("accept");
    if (accept && !headers.has("accept")) {
      headers.set("accept", accept);
    }
    const acceptLanguage = req.headers.get("accept-language");
    if (acceptLanguage && !headers.has("accept-language")) {
      headers.set("accept-language", acceptLanguage);
    }

    headers.set("Authorization", `Bearer ${bearer}`);
    return headers;
  };

  const attempt = (bearer: string) =>
    boundFetch(proof, options.service ?? "gate", target, {
      method,
      headers: buildHeaders(bearer),
      body:
        bodyBuffer !== undefined && method !== "GET" && method !== "HEAD"
          ? bodyBuffer
          : undefined,
      cache: "no-store",
      redirect: "manual",
    });

  let upstream = await attempt(accessToken);

  if ((await shouldRefresh(upstream)) && refreshToken) {
    const refreshed = await fetchRefreshTokensSingleFlight(accessToken, refreshToken, proof);
    if (refreshed) {
      accessToken = refreshed.accessToken;
      upstream = await attempt(accessToken);
      return { upstream, refreshed };
    }
  }

  return { upstream };
};

export const nextResponseFrom = (
  upstream: Response,
  tokens?: TokenPair
): NextResponse => {
  const res = new NextResponse(upstream.body, {
    status: upstream.status,
  });

  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower === "set-cookie" || lower === "location" || lower === "content-length" || lower === "transfer-encoding" || lower === "connection") {
      return;
    }
    res.headers.set(key, value);
  });

  if (tokens) {
    setCanonicalAuthCookies(res, {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      authSessionId: tokens.sessionId,
    });
  }

  return res;
};
