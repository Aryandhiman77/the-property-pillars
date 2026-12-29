import {existsSync, readFileSync} from "node:fs";
import {resolve} from "node:path";
import {parseEnv} from "node:util";
import createNextIntlPlugin from "next-intl/plugin";
import type {NextConfig} from "next";

const projectEnvPath = resolve(__dirname, "../.env");
const configuredEnvironment = [projectEnvPath,resolve(__dirname,"../backend/.env")]
  .map(path=>existsSync(path)?parseEnv(readFileSync(path,"utf8")).NODE_ENV?.trim():undefined)
  .find(Boolean);
if (existsSync(projectEnvPath)) {
  const projectEnv = parseEnv(readFileSync(projectEnvPath, "utf8"));
  // Only expose values consumed by the web app.
  for (const key of ["API_PROXY_TARGET", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_CKEDITOR_LICENSE_KEY", "NEXT_PUBLIC_GOOGLE_MAPS_API_KEY", "NEXT_PUBLIC_GOOGLE_MAPS_INTERACTIVE_ENABLED", "NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "NEXT_PUBLIC_MAP_PROVIDER", "NEXT_PUBLIC_MAP_STYLE_URL", "NEXT_PUBLIC_WS_URL", "LOCAL_ACCOUNT_SWITCH_ENABLED"]) {
    const value = projectEnv[key];
    if (process.env[key] === undefined && value?.trim()) process.env[key] = value;
  }
}

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_SERVICE_WS_PORT: process.env.NODE_ENV==="development" ? new URL(process.env.API_PROXY_TARGET??"http://127.0.0.1:4000").port : "",
    NEXT_PUBLIC_LOCATION_TESTING_ENABLED:String(process.env.NODE_ENV==="development"&&configuredEnvironment==="development"),
  },
  turbopack: {root: resolve(__dirname, "..")},
  transpilePackages: ["@the-property-pillar/contracts"],
  poweredByHeader: false,
  devIndicators: false,
  // Keep locale rewrites on the original server origin, including loopback dev hosts.
  skipMiddlewareUrlNormalize: true,
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  reactStrictMode: true,
  // A 40-file gallery is reviewed in pairs before the API commits a public submission.
  experimental: {
    proxyTimeout: 10 * 60 * 1000,
    ...(process.env.NODE_ENV === "development" ? {extensionAlias: {".js": [".ts", ".tsx", ".js"]}} : {}),
  },
  async rewrites() {
    const target = (
      process.env.API_PROXY_TARGET ?? "http://127.0.0.1:4000"
    ).replace(/\/+$/, "");
    const api = {source: "/api/v1/:path*", destination: target + "/api/v1/:path*"};
    if (process.env.NODE_ENV !== "development") return [api];

    const localHost = {type: "host" as const, value: "(?:127\\.0\\.0\\.1|localhost)"};
    const uat = "http://127.0.0.1:4021";
    return {
      beforeFiles: [
        {source: "/__uat/:path*", has: [localHost], destination: process.env.LOCAL_ACCOUNT_SWITCH_ENABLED==="true" ? target+"/api/v1/dev/account-switch/:path*" : uat + "/__uat/:path*"},
        {source: api.source, has: [localHost, {type: "cookie", key: "tpp_uat_mode", value: "1"}], destination: uat + "/api/v1/:path*"},
      ],
      afterFiles: [api],
      fallback: [],
    };
  },
  images: {
    formats: ["image/avif", "image/webp"]
  }
};

export default withNextIntl(nextConfig);
