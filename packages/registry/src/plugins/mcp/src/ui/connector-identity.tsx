"use client";
import { Favicon } from "./favicon";
import { Globe } from "lucide-react";

export const getUrlWithoutParams = (url: string): string => {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    // If it's not a valid URL, just strip everything after ?
    return url.replace(/\?.*$/su, "");
  }
};

const defaultFaviconSizePx = 128;

/**
 * Gets a favicon URL via Google's favicon service for any URL/hostname.
 * @param {string} urlOrHostname - URL or hostname whose favicon is requested.
 * @param {number} size - Requested icon size in pixels.
 * @returns {string} Service URL, or empty text when URL parsing fails.
 */
const getGoogleFaviconUrl = (
  urlOrHostname: string,
  size = defaultFaviconSizePx
): string => {
  try {
    const hostname = urlOrHostname.includes("://")
      ? new URL(urlOrHostname).hostname
      : urlOrHostname;
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=${size}`;
  } catch {
    return "";
  }
};

export const ConnectorIcon = ({
  type,
  url,
}: {
  readonly type?: string;
  readonly url?: string;
}) => (
  <Favicon
    className="size-5 rounded-sm"
    fallback={<Globe className="text-muted-foreground size-5" />}
    url={
      type === "http" && url !== undefined && url !== ""
        ? getGoogleFaviconUrl(url)
        : ""
    }
  />
);
