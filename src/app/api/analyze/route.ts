import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 55_000;
const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);

function jsonError(message: string, status: number, code: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function POST(request: Request) {
  const backendUrl = process.env.BACKEND_API_URL;
  const apiKey = process.env.IMAGE_API_KEY;
  if (!backendUrl || !apiKey || apiKey.length < 32) {
    return jsonError("Backend proxy is not configured.", 503, "configuration_error");
  }

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return jsonError("Request must use multipart/form-data.", 400, "validation_error");
  }

  const image = incoming.get("image");
  if (!(image instanceof File)) {
    return jsonError("An image file is required.", 400, "validation_error");
  }
  const extension = image.name.split(".").pop()?.toLowerCase();
  if (!extension || !ALLOWED_EXTENSIONS.has(extension)) {
    return jsonError("Only JPG, JPEG, PNG, and WEBP images are supported.", 400, "validation_error");
  }
  if (image.size > MAX_FILE_BYTES) {
    return jsonError("Image must be 10 MB or smaller.", 413, "file_too_large");
  }

  const direction = incoming.get("direction") ?? "auto";
  if (direction !== "auto" && direction !== "ltr" && direction !== "rtl") {
    return jsonError("Direction must be auto, ltr, or rtl.", 400, "validation_error");
  }
  const includeTopdown = incoming.get("include_topdown") ?? "true";
  if (includeTopdown !== "true" && includeTopdown !== "false") {
    return jsonError("include_topdown must be true or false.", 400, "validation_error");
  }

  const outgoing = new FormData();
  outgoing.append("image", image, image.name);
  outgoing.append("direction", direction);
  outgoing.append("include_topdown", includeTopdown);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(
      `${backendUrl.replace(/\/+$/, "")}/api/v1/images/triple-jump/analyze`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: outgoing,
        cache: "no-store",
        signal: controller.signal,
      },
    );

    const contentType = response.headers.get("content-type") ?? "application/json";
    const body = await response.arrayBuffer();
    return new Response(body, {
      status: response.status,
      headers: { "content-type": contentType, "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return jsonError("Analysis request timed out.", 504, "backend_timeout");
    }
    return jsonError("Unable to reach the analysis backend.", 502, "backend_unavailable");
  } finally {
    clearTimeout(timeout);
  }
}
