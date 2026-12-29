"use client";

import { APP_BASE_PATH } from "../utils/appPath";

type Identity = { privateKey: CryptoKey; publicKey: CryptoKey };
const encode = (buffer: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

let identity: Promise<Identity> | undefined;
async function loadKey(): Promise<Identity> {
  if (!window.isSecureContext || !crypto.subtle) throw new Error("Browser verification requires HTTPS or localhost.");
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("company-browser-proof-v1", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("identity");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    const read = database.transaction("identity").objectStore("identity").get("key");
    const existing = await new Promise<Identity | undefined>((resolve, reject) => {
      read.onsuccess = () => resolve(read.result);
      read.onerror = () => reject(read.error);
    });
    if (existing) return existing;
    const candidate = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
    // Re-read in a serialized transaction so two new tabs adopt the same key.
    return await new Promise<Identity>((resolve, reject) => {
      const tx = database.transaction("identity", "readwrite");
      const store = tx.objectStore("identity");
      const get = store.get("key");
      get.onsuccess = () => { if (!get.result) store.add(candidate, "key"); };
      tx.oncomplete = () => resolve(get.result ?? candidate);
      tx.onabort = () => reject(tx.error);
    });
  } finally { database.close(); }
}

export async function signRequest(request: Request, pair: Identity, binding: string): Promise<string> {
  const url = new URL(request.url);
  const time = Math.floor(Date.now() / 1000);
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const digest = encode(await crypto.subtle.digest("SHA-256", await request.clone().arrayBuffer()));
  const message = ["cg1", time, nonce, binding, request.method, url.pathname + url.search,
    request.headers.get("content-type") ?? "", digest,
    ...(request.headers.has("X-Transaction-Authorization") ? [request.headers.get("X-Transaction-Authorization")] : [])].join("\n");
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, new TextEncoder().encode(message));
  return [time, nonce, encode(await crypto.subtle.exportKey("spki", pair.publicKey)), encode(signature)].join(".");
}

// The WAF can hide server-set cookies from JavaScript. Cache only the public
// session digest, shared by tabs like the underlying HttpOnly session cookies.
const markerKey = "cgBinding:" + APP_BASE_PATH;

function currentBinding(): string {
  try {
    const stored = localStorage.getItem(markerKey);
    if (stored && /^[a-f0-9]{64}$/.test(stored)) return stored;
  } catch { /* Fall back to the readable marker on direct connections. */ }
  return document.cookie.match(/(?:^|;\s*)cgBinding=([a-f0-9]{64})(?:;|$)/)?.[1] ?? "";
}

function install() {
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith(APP_BASE_PATH + "/api/")) return original(input, init);
    const path = url.pathname.slice(APP_BASE_PATH.length);
    const signIn = /^\/api\/auth\/(login|verify-2fa|verify-initial-2fa)\/?$/.test(path);
    const binding = signIn ? "" : currentBinding();
    if (!signIn && !binding) return original(input, init);
    const request = new Request(input, init);
    try {
      identity ??= loadKey();
      request.headers.set("X-CG-Browser", await signRequest(request, await identity, binding));
    } catch {
      identity = undefined;
      return Response.json({ success: false, code: "BROWSER_PROOF_UNAVAILABLE", status: 403,
        message: "Browser verification requires HTTPS and enabled browser storage." }, { status: 403 });
    }
    const response = await original(request, { redirect: "error", cache: "no-store" });
    if (response.ok && (signIn || /^\/api\/auth\/logout\/?$/.test(path))) {
      try {
        const marker = response.headers.get("X-CG-Binding");
        if (signIn && marker && /^[a-f0-9]{64}$/.test(marker)) {
          localStorage.setItem(markerKey, marker);
        } else if (!signIn && localStorage.getItem(markerKey) === binding) {
          localStorage.removeItem(markerKey);
        }
      } catch { /* Cookie fallback remains available. */ }
    }
    return response;
  };
}

if (typeof window !== "undefined") {
  const global = window as Window & { cgProofInstalled?: boolean };
  if (!global.cgProofInstalled) { install(); global.cgProofInstalled = true; }
}

export default function BrowserProof() { return null; }
