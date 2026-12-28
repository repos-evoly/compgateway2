import { NextRequest } from "next/server";
import { buildBaseApiUrl, nextResponseFrom, proxyUpstream } from "@/app/api/_lib/authProxy";

type RouteParams = { proxy?: string[] };

type RouteContext = { params: Promise<RouteParams> };

type Handler = (req: NextRequest, context: RouteContext) => Promise<Response>;

const forward: Handler = async (req, context) => {
  const params = await context.params;
  const segments = params.proxy ?? [];

  if (segments.some(segment => !segment || segment === "." || segment === ".." ||
      /[\\/%:?#\x00-\x1f]/.test(segment)) || /^(admin|internal|auth)$/i.test(segments[0])) {
    return new Response(null, { status: 400 });
  }
  const originalPath = segments.join("/");
  const originalMethod = req.method;

  let method = originalMethod;
  let path = originalPath;

  if (originalMethod === "PUT") {
    method = "POST";
    path = originalPath.replace(/\/$/, "") + "/update";
  } else if (originalMethod === "DELETE") {
    method = "POST";
    path = originalPath.replace(/\/$/, "") + "/delete";
  }

  const target = buildBaseApiUrl(path);
  target.search = req.nextUrl.search;

  const { upstream, refreshed } = await proxyUpstream(req, target, { method });
  return nextResponseFrom(upstream, refreshed);
};

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
export const HEAD = forward;
export const OPTIONS = forward;
