import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import React, { Suspense } from "react";

import { AuthCardSkeleton } from "@/components/auth-card-skeleton";
import { DeviceLoginPage } from "@/chatjs/plugins/desktop/device-login-page";
import { getAccountUserId } from "@/lib/account-session";
import { toSearchParamRecord } from "@/chatjs/plugins/desktop/electron-auth";

const metadata: Metadata = {
  description: "Sign in for the desktop app",
  title: "Device Login",
};

const DeviceLoginFallback = (): React.JSX.Element => (
  <div className="container mx-auto flex h-dvh w-screen items-center justify-center px-4">
    <AuthCardSkeleton
      cardClassName="w-full max-w-md"
      description="Connecting your desktop app"
      title="Device login"
      variant="device"
    />
  </div>
);

const DeviceLoginContent = async ({
  searchParams,
}: {
  readonly searchParams: Readonly<
    Promise<Readonly<Record<string, string | readonly string[] | undefined>>>
  >;
}): Promise<React.JSX.Element> => {
  const resolvedSearchParams = await searchParams;
  const query = toSearchParamRecord(resolvedSearchParams);
  const isCompletedView = query.done === "1";
  const queryString = new URLSearchParams(query).toString();
  const currentHref = queryString
    ? `/device-login?${queryString}`
    : "/device-login";
  const userId = await getAccountUserId(await headers());

  if (userId === null && !isCompletedView) {
    redirect(`/login?returnTo=${encodeURIComponent(currentHref)}`);
  }

  return (
    <Suspense fallback={<DeviceLoginFallback />}>
      <DeviceLoginPage />
    </Suspense>
  );
};

const DeviceLoginRoute = ({
  searchParams,
}: {
  readonly searchParams: Readonly<
    Promise<Readonly<Record<string, string | readonly string[] | undefined>>>
  >;
}): React.JSX.Element => (
  <Suspense fallback={<DeviceLoginFallback />}>
    <DeviceLoginContent searchParams={searchParams} />
  </Suspense>
);

export { metadata };
export default DeviceLoginRoute;
