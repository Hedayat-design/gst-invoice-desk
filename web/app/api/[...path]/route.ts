import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";
const equal = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

async function handle(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const route = path.join("/");
  const token = process.env.APP_TOKEN || "";
  if (!token)
    return NextResponse.json(
      { detail: "Configure APP_TOKEN in .env and restart." },
      { status: 503 },
    );
  if (
    request.method !== "GET" &&
    request.headers.get("origin") !== request.nextUrl.origin
  ) {
    return NextResponse.json(
      { detail: "Request origin does not match this app." },
      { status: 403 },
    );
  }
  if (route === "login" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    if (typeof body.token !== "string" || !equal(body.token, token))
      return NextResponse.json(
        { detail: "Incorrect workspace token." },
        { status: 401 },
      );
    const response = NextResponse.json({ ok: true });
    response.cookies.set("gst_session", token, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.COOKIE_SECURE === "true",
      path: "/",
      maxAge: 8 * 60 * 60,
    });
    return response;
  }
  if (route === "logout" && request.method === "POST") {
    const response = NextResponse.json({ ok: true });
    response.cookies.delete("gst_session");
    return response;
  }
  if (!equal(request.cookies.get("gst_session")?.value || "", token))
    return NextResponse.json(
      { detail: "Sign in to your workspace." },
      { status: 401 },
    );
  const allowed =
    /^(settings|clients|billing-demo|invoices(\/manual|\/\d+\/(source|review|audit))?|ledger(\/template)?|demo|export|receivables(\/export|\/\d+(\/(edit|issue|void|payments)(\/\d+\/reverse)?)?)?)$/;
  if (!allowed.test(route))
    return NextResponse.json({ detail: "Not found." }, { status: 404 });
  try {
    const upstream = await fetch(
      `${process.env.API_BASE_URL || "http://127.0.0.1:8000"}/${route}`,
      {
        method: request.method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(request.headers.get("content-type")
            ? { "Content-Type": request.headers.get("content-type")! }
            : {}),
        },
        body:
          request.method === "GET" ? undefined : await request.arrayBuffer(),
        cache: "no-store",
        signal: AbortSignal.timeout(120000),
      },
    );
    const headers = new Headers({
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    for (const key of ["content-type", "content-disposition"])
      if (upstream.headers.has(key))
        headers.set(key, upstream.headers.get(key)!);
    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch {
    return NextResponse.json(
      {
        detail:
          "The API is unavailable or timed out. Check that the backend is running.",
      },
      { status: 502 },
    );
  }
}
export { handle as GET, handle as POST };
