"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";

const listen = (refresh: () => void) => {
  window.addEventListener("storage", refresh);
  return () => { window.removeEventListener("storage", refresh); };
};

export const DeviceNotifications = ({ userId }: { userId: string }) => {
  const key = `board.notifications.enabled:${userId}`;
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const enabled = useSyncExternalStore(listen, () => {
    try {
      return "Notification" in window && Notification.permission === "granted" && localStorage.getItem(key) === "true";
    } catch {
      return false;
    }
  }, () => false);
  const toggle = async () => {
    try {
      if (!enabled && (await Notification.requestPermission()) !== "granted") {
        setError("Allow notifications for this site in your browser or system settings.");
        return;
      }
      localStorage.setItem(key, String(!enabled));
      window.dispatchEvent(new StorageEvent("storage", { key }));
      setError("");
    } catch {
      setError("Notifications are unavailable on this device.");
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">Get alerts while Board is open on this device.</p>
        <Button variant="outline" type="button" disabled={pending} onClick={() => { start(toggle); }}>
          {enabled ? "Disable notifications" : "Enable notifications"}
        </Button>
      </div>
      {error !== "" && <p role="alert" className="text-destructive text-sm">{error}</p>}
    </div>
  );
};
