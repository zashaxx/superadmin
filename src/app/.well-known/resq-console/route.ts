import { type NextRequest, NextResponse } from "next/server";

/** Platform ingress identity. No database, credentials or tenant metadata. */
export function GET(request: NextRequest) {
  const surface = request.headers.get("x-resq-surface");
  if (surface === "platform")
    return NextResponse.json(
      { service: "resq-console", surface },
      { headers: { "Cache-Control": "no-store" } },
    );
  return new NextResponse("Not found", { status: 404 });
}
