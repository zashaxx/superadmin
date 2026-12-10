import type { NextConfig } from "next";
import { readWebEnvironment } from "./src/lib/host/environment.ts";

const { NEXT_DIST_DIR } = process.env;
const environment = readWebEnvironment(process.env);
const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ["127.0.0.1", "*.localhost", "*.resq.localhost"],
  turbopack: { root: import.meta.dirname },
  skipTrailingSlashRedirect: true,
  logging: { incomingRequests: { ignore: [/onboarding/i] } },
  distDir: NEXT_DIST_DIR ?? ".next",
  env: {
    NEXT_PUBLIC_API_BASE_URL: environment.api,
    NEXT_PUBLIC_ROOT_DOMAIN: environment.root,
    NEXT_PUBLIC_PLATFORM_HOST: environment.platform,
    NEXT_PUBLIC_APP_ENV: environment.appEnv,
    NEXT_PUBLIC_SUPPORT_URL: environment.support,
    NEXT_PUBLIC_DEMO_MODE: String(environment.demo),
  },
  experimental: {
    cpus: 2,
  },
};

export default nextConfig;
