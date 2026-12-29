import { APP_BASE_PATH } from "../../utils/appPath";
import { NextResponse } from "next/server";
import { createHash, createHmac, createPublicKey, verify } from "node:crypto";

const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("base64url");
export const bindingId = (value: string) => createHash("sha256").update(value).digest("hex");
export type Proof = { time: string; nonce: string; key: string };
export const proofError = () => {
  console.warn("company_browser_proof_rejected");
  return NextResponse.json({ success: false, status: 401, code: "BROWSER_PROOF_REQUIRED" },
  { status: 401, headers: { "Cache-Control": "no-store" } });
};

export async function browserProof(req: Request, token?: string, completion = false): Promise<Proof | null> {
  const raw = req.headers.get("X-CG-Browser") ?? "";
  if (raw.length > 360 || req.headers.get("sec-fetch-site") === "cross-site") return null;
  const [time, nonce, spki, signature, extra] = raw.split(".");
  if (extra !== undefined || !/^\d{10}$/.test(time) || Math.abs(Date.now() / 1000 - Number(time)) > 60 ||
      !/^[a-f0-9]{32}$/.test(nonce) || !/^[\w-]{122}$/.test(spki) || !/^[\w-]{86}$/.test(signature)) return null;
  try {
    let binding = "";
    if (token) {
      const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
      if (payload.browser_key !== bindingId(spki)) return null;
      if (!completion && (typeof payload.sessionId !== "string" || !payload.sessionId)) return null;
      // Verify the signed marker against the session itself, independent of cookie rewriting.
      binding = bindingId(completion ? token : payload.sessionId);
    }
    const pub = Buffer.from(spki, "base64url");
    const key = createPublicKey({ format: "der", type: "spki", key: pub });
    if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") return null;
    const url = new URL(req.url);
    // Next route handlers may receive a URL with the configured basePath removed.
    // Reconstruct exactly one public path. Never accept an unsigned alternative.
    const publicPath = url.pathname.startsWith("/api/") ? APP_BASE_PATH + url.pathname : url.pathname;
    const body = new Uint8Array(await req.clone().arrayBuffer());
    const message = ["cg1", time, nonce, binding, req.method, publicPath + url.search,
      req.headers.get("content-type") ?? "", digest(body),
    ...(req.headers.has("X-Transaction-Authorization") ? [req.headers.get("X-Transaction-Authorization")] : [])].join("\n");
    if (!verify("sha256", Buffer.from(message), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))) return null;
    return { time, nonce, key: bindingId(spki) };
  } catch { return null; }
}

// Only route handlers that have verified the original browser request may attest a rewritten upstream request.
export async function boundFetch(proof: Proof, service: "gate" | "auth" | "devices", target: URL | string,
    init: RequestInit): Promise<Response> {
  const secret = process.env.CG_WEB_PROOF_KEY;
  if (!secret || !/^[a-f0-9]{64}$/.test(secret)) throw new Error("Missing web proof configuration");
  const url = new URL(target);
  const index = url.pathname.toLowerCase().indexOf("/api/");
  if (index < 0 || url.username || url.password || url.hash) throw new Error("Invalid API destination");
  const headers = new Headers(init.headers);
  const token = headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
  const body = init.body;
  if (body != null && typeof body !== "string" && !(body instanceof ArrayBuffer)) throw new Error("Unsupported request body");
  const data = typeof body === "string" ? body : new Uint8Array(body ?? new ArrayBuffer(0));
  const message = ["cg1", service, proof.time, proof.nonce, proof.key, init.method ?? "GET",
    url.pathname.slice(index) + url.search, headers.get("content-type") ?? "", digest(token), digest(data),
    ...(headers.has("X-Transaction-Authorization") ? [headers.get("X-Transaction-Authorization")] : [])].join("\n");
  const mac = createHmac("sha256", Buffer.from(secret, "hex")).update(message).digest("base64url");
  headers.set("X-CG-Relay", [proof.time, proof.nonce, proof.key, mac].join("."));
  return fetch(target, { ...init, headers, cache: "no-store", redirect: "error" });
}
