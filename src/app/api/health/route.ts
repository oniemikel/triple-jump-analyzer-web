import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIMEOUT_MS = 8_000;

export async function GET() {
  const backendUrl = process.env.BACKEND_API_URL;
  if (!backendUrl) {
    return NextResponse.json(
      { status: "offline", error: "BACKEND_API_URL is not configured." },
      { status: 503 },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${backendUrl.replace(/\/+$/, "")}/api/v1/health`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    const contentType = response.headers.get("content-type") ?? "application/json";
    const body = await response.arrayBuffer();
    return new Response(body, {
      status: response.status,
      headers: { "content-type": contentType, "cache-control": "no-store" },
    });
  } catch (error) {
    const message = error instanceof Error && error.name === "AbortError"
      ? "Backend health check timed out."
      : "Unable to reach the backend.";
    return NextResponse.json({ status: "offline", error: message }, { status: 503 });
  } finally {
    clearTimeout(timeout);
  }
}
