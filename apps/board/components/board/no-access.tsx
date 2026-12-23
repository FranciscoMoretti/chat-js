"use client";
import { Button, buttonVariants } from "@/components/ui/button";
import authClient from "@/lib/auth-client";

export const NoAccess = ({
  email,
  personal,
}: {
  email: string;
  personal?: string;
}) => (
  <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
    <h1 className="text-xl font-semibold">This workspace is private</h1>
    <p className="text-muted-foreground text-sm">
      {personal === undefined
        ? `Verify ${email} before opening Board.`
        : `You’re signed in as ${email}. Ask the owner to invite this address or switch to the account they invited.`}
    </p>
    <div className="flex flex-wrap gap-2">
      {personal !== undefined && (
        <a className={buttonVariants()} href={`/board?workspace=${personal}`}>
          My workspace
        </a>
      )}
      <Button
        variant="outline"
        onClick={() => {
          void authClient.signOut({
            fetchOptions: {
              onSuccess: () => {
                window.location.reload();
              },
            },
          });
        }}
      >
        Switch account
      </Button>
    </div>
  </main>
);
