import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { withEve } from "eve/next";
import { application } from "./application.config";

const nextConfig: NextConfig = {
  cacheComponents: true,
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

const configure = (phase: string, context: { defaultConfig: NextConfig }) => {
  const { factory, ...standardWorkers } = application.workers;
  const factoryOrigin = process.env.FACTORY_WORKER_ORIGIN;
  if (phase === PHASE_DEVELOPMENT_SERVER && factory && factoryOrigin) {
    const config: NextConfig = {
      ...nextConfig,
      async rewrites() {
        return {
          beforeFiles: [
            {
              source: "/eve/factory/v1/:path+",
              destination: `${factoryOrigin}/eve/v1/:path+`,
            },
          ],
        };
      },
    };
    return Object.keys(standardWorkers).length
      ? withEve(config, {
          agents: standardWorkers,
          devServerTimeoutMs: 600_000,
        })(phase, context)
      : config;
  }
  return Object.keys(application.workers).length
    ? withEve(nextConfig, {
        agents: application.workers,
        devServerTimeoutMs: 600_000,
      })(phase, context)
    : nextConfig;
};

export default configure;
