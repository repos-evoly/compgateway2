import { browserProof, boundFetch, proofError } from "@/app/api/_lib/browserProof";
import { NextRequest, NextResponse } from "next/server";
import { buildBaseApiUrl, nextResponseFrom } from "@/app/api/_lib/authProxy";
import { completionCookie } from "@/app/api/auth/_companySignIn";

type Context = { params: Promise<{ code: string; action: string[] }> };

export async function GET(req: NextRequest, context: Context) {
  return forward(req, context, "GET");
}

export async function POST(req: NextRequest, context: Context) {
  return forward(req, context, "POST");
}

async function forward(req: NextRequest, context: Context, method: "GET" | "POST") {
  const { code, action } = await context.params;
  const [step, attachment, verb] = action;
  const isStep = action.length === 1 && (step === "documents" || step === "information");
  const isDelete = method === "POST" && action.length === 3 && step === "documents" &&
    verb === "delete" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(attachment);
  if (!/^[a-z\d-]{1,30}$/i.test(code) || (!isStep && !isDelete)) {
    return new NextResponse(null, { status: 404 });
  }
  if (method === "POST" && req.headers.get("sec-fetch-site") === "cross-site") {
    return new NextResponse(null, { status: 403 });
  }
  const token = req.cookies.get(completionCookie)?.value;
  if (!token) return new NextResponse(null, { status: 401 });

  const proof = await browserProof(req, token, true);
  if (!proof) return proofError();
  const target = buildBaseApiUrl(`company-access/${encodeURIComponent(code)}/${action.join("/")}`);
  const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: "application/json" });
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);
  const upstream = await boundFetch(proof, "gate", target, {
    method,
    headers,
    body: method === "POST" ? await req.arrayBuffer() : undefined,
    cache: "no-store",
    redirect: "error",
  });
  const result = await nextResponseFrom(upstream);
  result.headers.set("Cache-Control", "no-store");
  return result;
}
