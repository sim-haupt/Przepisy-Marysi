import type { NextConfig } from "next";

/** Address of the API. Read here, on the server, and never sent to the browser. */
function apiUrl(): string {
  const value = process.env.API_URL ?? "";
  const url = URL.canParse(value) ? new URL(value) : undefined;
  const isLocal = url?.hostname === "localhost" || url?.hostname === "127.0.0.1";
  if (url?.origin !== value || !(url.protocol === "https:" || isLocal)) {
    throw new Error(
      "API_URL must be the address of the API, such as https://api.example.com, " +
        "with https and without a path. See apps/web/.env.example.",
    );
  }
  return value;
}

/** Names this build, so that devices notice a new one and keep it for the time offline. */
const buildVersion =
  process.env.VERCEL_GIT_COMMIT_SHA ?? new Date().toISOString().replace(/\D/g, "");

const isDevelopment = process.env.NODE_ENV === "development";

/*
 * The app loads nothing from other addresses, and sends nothing to them. Next.js and the start of the
 * colours use inline scripts, and pages are built ahead of time, so there is no nonce for each answer.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Previews of chosen photographs, and photographs kept for the time offline.
  "img-src 'self' blob: data:",
  `connect-src 'self'${isDevelopment ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  env: { BUILD_VERSION: buildVersion },
  poweredByHeader: false,
  // Instructions for coding agents live in the AGENTS.md at the repository root.
  agentRules: false,
  // `next start` gives up after 30 seconds otherwise, and a photograph can take longer.
  experimental: { agentUpgrade: false, proxyTimeout: 120_000 },
  // Files named "page.dev.tsx" are pages in `next dev` only. A production build ignores them.
  pageExtensions: isDevelopment ? ["dev.tsx", "tsx", "ts"] : ["tsx", "ts"],
  transpilePackages: ["@przepisy/shared"],
  // The browser reaches the API only through this address, so the session cookie belongs
  // to the site itself. docs/AUTHORIZATION.md explains why that matters.
  rewrites: () =>
    Promise.resolve([{ source: "/api/:path*", destination: `${apiUrl()}/:path*` }]),
  headers: () =>
    Promise.resolve([
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/service-worker.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ]),
};

export default nextConfig;
