"use client";

import { useMounted } from "@/hooks/use-mounted";
import { useRouter } from "next/navigation";
import { LogIn } from "@/components/app-icons";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { useSession } from "@/providers/session-provider";
import { useNavigation } from "./navigation-context";

export const SignInButton = () => {
  const { data: session, isPending } = useSession();
  const mounted = useMounted();
  const router = useRouter();
  const navigation = useNavigation();

  // The layout can seed the session before this streamed header hydrates.
  if (!mounted || isPending || session?.user) {
    return null;
  }

  return (
    <Hint
      trigger={
        <Button
          aria-label="Sign in"
          className="h-8 px-3"
          onClick={() => {
            if (navigation) {
              navigation.navigate("/login");
              return;
            }
            router.push("/login");
            router.refresh();
          }}
          size="sm"
          variant="outline"
        >
          <LogIn className="mr-2 h-4 w-4" />
          <span className="hidden sm:inline">Sign in</span>
        </Button>
      }
    >
      Sign in to your account
    </Hint>
  );
};
