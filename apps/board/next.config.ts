import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { withEve } from "eve/next";
import { application } from "./app.config";
import { workerApi } from "./lib/eve/worker-endpoint";
import { workerRoot } from "./lib/eve/worker-root";

const nextConfig: NextConfig = {
  cacheComponents: true,
  devIndicators: false,
  redirects: () =>
    Promise.resolve([{ source: "/", destination: "/board", permanent: false }]),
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
  const origin = process.env.BOARD_WORKER_ORIGIN;
  if (application.boardHosting === "self-hosted" || (phase === PHASE_DEVELOPMENT_SERVER && origin)) {
    return {
      ...nextConfig,
      rewrites: () => Promise.resolve({
        beforeFiles: origin ? [{ source: `${workerApi}/:path*`, destination: `${origin}${workerApi}/:path*` }] : [],
      }),
    };
  }
  return withEve(nextConfig, { eveRoot: workerRoot, devServerTimeoutMs: 600_000 })(phase, context);
};

export default configure;
