/**
 * GET /api/proxy?url=...
 *
 * Local rendering proxy for the embedded browser panel.
 * Sites like Google send X-Frame-Options/CSP frame-ancestors that block
 * iframe embedding; fetching server-side and re-serving same-origin HTML
 * bypasses that. Rewrites resource/link URLs so navigation stays proxied.
 */

import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const PROXY_PREFIX = "/api/proxy?url=";

function isProxiable(url: URL): boolean {
  return url.protocol === "http:" || url.protocol === "https:";
}

function proxify(rawUrl: string, baseUrl: string): string {
  const trimmed = rawUrl.trim();
  if (
    !trimmed ||
    trimmed.startsWith("#") ||
    /^(data|javascript|mailto|tel|blob|about):/i.test(trimmed)
  ) {
    return rawUrl;
  }
  try {
    const abs = new URL(trimmed, baseUrl);
    if (!isProxiable(abs)) return rawUrl;
    return `${PROXY_PREFIX}${encodeURIComponent(abs.toString())}`;
  } catch {
    return rawUrl;
  }
}

function rewriteUrlsInCss(css: string, baseUrl: string): string {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, quote, raw) => {
    return `url(${quote}${proxify(raw, baseUrl)}${quote})`;
  });
}

/** Rewrite href/src/action/srcset + inline styles so every request flows through the proxy. */
function rewriteHtml(html: string, baseUrl: string): string {
  // Drop CSP meta tags that would break same-origin script/resource loading
  html = html.replace(
    /<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi,
    "",
  );

  html = html.replace(
    /\s(href|src|action|poster|formaction)=("([^"]*)"|'([^']*)')/gi,
    (match, attr: string, _whole: string, dq?: string, sq?: string) => {
      const value = dq ?? sq ?? "";
      return ` ${attr}="${proxify(value, baseUrl).replace(/"/g, "&quot;")}"`;
    },
  );

  // srcset candidates ("url 1x, url 2x")
  html = html.replace(
    /\ssrcset=("([^"]*)"|'([^']*)')/gi,
    (match, _whole: string, dq?: string, sq?: string) => {
      const value = dq ?? sq ?? "";
      const rewritten = value
        .split(",")
        .map((candidate) => {
          const parts = candidate.trim().split(/\s+/);
          if (parts[0]) parts[0] = proxify(parts[0], baseUrl);
          return parts.join(" ");
        })
        .join(", ");
      return ` srcset="${rewritten.replace(/"/g, "&quot;")}"`;
    },
  );

  html = html.replace(
    /\sstyle=("([^"]*)"|'([^']*)')/gi,
    (match, _whole: string, dq?: string, sq?: string) => {
      const value = dq ?? sq ?? "";
      const rewritten = rewriteUrlsInCss(value, baseUrl);
      const quote = dq !== undefined ? '"' : "'";
      return ` style=${quote}${rewritten.replace(/(['\\])/g, "\\$1")}${quote}`;
    },
  );

  return html;
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("url");
  if (!raw) {
    return new NextResponse("Missing url parameter", { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return new NextResponse("Invalid url", { status: 400 });
  }
  if (!isProxiable(target)) {
    return new NextResponse("Unsupported protocol", { status: 400 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(target.toString(), {
      redirect: "follow",
      headers: {
        "User-Agent":
          req.headers.get("user-agent") ??
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36",
        "Accept-Language": req.headers.get("accept-language") ?? "en-US,en;q=0.9",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/*;q=0.8,*/*;q=0.5",
      },
    });
  } catch (err) {
    return new NextResponse(`Upstream fetch failed: ${String(err)}`, { status: 502 });
  }

  const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";

  if (contentType.includes("text/html")) {
    const html = rewriteHtml(await upstream.text(), upstream.url);
    return new NextResponse(html, {
      status: upstream.status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }

  if (contentType.includes("text/css")) {
    const css = rewriteUrlsInCss(await upstream.text(), upstream.url);
    return new NextResponse(css, {
      status: upstream.status,
      headers: { "content-type": contentType, "cache-control": "no-store" },
    });
  }

  // Binary / other content: pass through as-is
  const body = await upstream.arrayBuffer();
  const headers = new Headers({ "content-type": contentType });
  const cacheControl = upstream.headers.get("cache-control");
  if (cacheControl) headers.set("cache-control", cacheControl);
  return new NextResponse(body, { status: upstream.status, headers });
}
