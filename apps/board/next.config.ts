import { connectAgent } from "./lib/eve/worker-host";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { withEve } from "eve/next";
import project from "./package.json" with { type: "json" };
import { workerApi } from "./lib/eve/worker-endpoint";

const nextConfig: NextConfig = {
  cacheComponents: true,
  devIndicators: false,
  redirects: async () =>
    await Promise.resolve([
      { source: "/", destination: "/board", permanent: false },
    ]),
  experimental: {
    optimizePackageImports: ["react-tweet", "lucide-react"],
    staleTimes: {
      dynamic: 0,
      static: 30,
    },
  },
  images: {
    remotePatterns: [
      {
        hostname: "avatar.vercel.sh",
      },
      {
        hostname: "*.googleusercontent.com",
        pathname: "**",
        protocol: "https",
      },
      {
        hostname: "avatars.githubusercontent.com",
      },
      {
        hostname: "*.public.blob.vercel-storage.com",
      },
      { hostname: "www.google.com" },
      {
        hostname: "models.dev",
      },
    ],
  },
  partialPrefetching: true,
  serverExternalPackages: ["pino", "pino-pretty"],
  typedRoutes: true,
};

const configure = async (
  phase: string,
  context: { defaultConfig: NextConfig }
) => {
  if (connectAgent) {
    return nextConfig;
  }
  const origin = process.env.WORKER_ORIGIN;
  if (
    project.chatjs.hosting === "self-hosted" ||
    (phase === PHASE_DEVELOPMENT_SERVER &&
      origin !== undefined &&
      origin !== "")
  ) {
    return {
      ...nextConfig,
      rewrites: () => ({
        beforeFiles:
          origin !== undefined && origin !== ""
            ? [
                {
                  source: `${workerApi}/:path*`,
                  destination: `${origin}${workerApi}/:path*`,
                },
              ]
            : [],
      }),
    };
  }
  return await withEve(nextConfig, {
    eveRoot: ".",
    devServerTimeoutMs: 600_000,
  })(phase, context);
};

export default configure;
