"use client";
import { createContext, useContext } from "react";

export const NavigationContext = createContext<{
  readonly activeId: string | null;
  readonly navigate: (href: string) => void;
} | null>(null);
export const useNavigation = () => useContext(NavigationContext);

// Web browsers handle modified links by default. An embedded desktop app can opt in.
export const CaptureModifiedLinks = createContext(false);
