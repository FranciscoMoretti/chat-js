import { lookup } from "node:dns/promises";
import { once } from "node:events";
import { request } from "node:https";
import { IncomingMessage } from "node:http";
import type { RequestOptions } from "node:http";
import { BlockList, isIP } from "node:net";
import { publicRegistryUrlSchema } from "../../../packages/registry/registry-source";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  blocked.addSubnet(address, prefix, "ipv4");
}
const globalIPv6 = new BlockList();
globalIPv6.addSubnet("2000::", 3, "ipv6");
blocked.addSubnet("2001::", 23, "ipv6");
blocked.addSubnet("2001:db8::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");
blocked.addSubnet("3fff::", 20, "ipv6");

export const isPublicRegistryAddress = (address: string): boolean => {
  const version = isIP(address);
  return version === 4
    ? !blocked.check(address, "ipv4")
    : version === 6 &&
        globalIPv6.check(address, "ipv6") &&
        !blocked.check(address, "ipv6");
};

const maxBytes = 2 * 1024 * 1024;
const redirects = new Set([301, 302, 303, 307, 308]);

const pinnedLookup =
  (address: { address: string; family: number }): RequestOptions["lookup"] =>
  // eslint-disable-next-line promise/prefer-await-to-callbacks -- Node's HTTPS lookup contract uses a callback.
  (_hostname, _options, callback) => {
    // eslint-disable-next-line promise/prefer-await-to-callbacks -- Pass the verified address directly to the socket.
    callback(null, address.address, address.family);
  };

const readResponse = async (url: URL, signal: AbortSignal) => {
  const hostname = url.hostname.replaceAll(/^\[|\]$/gu, "");
  const addresses = await lookup(hostname, { all: true });
  const [address] = addresses;
  if (
    addresses.length === 0 ||
    addresses.some((entry) => !isPublicRegistryAddress(entry.address))
  ) {
    throw new Error("Registry addresses must resolve to public hosts.");
  }
  signal.throwIfAborted();
  const req = request(url, {
    agent: false,
    family: address.family,
    headers: { accept: "application/json" },
    // Keep the hostname for TLS and connect to the address checked above.
    lookup: pinnedLookup(address),
    signal,
  });
  const pending = once(req, "response");
  req.end();
  const events: unknown[] = await pending;
  const [res] = events;
  if (!(res instanceof IncomingMessage)) {
    throw new TypeError("The registry returned an invalid response.");
  }
  req.on("error", (error) => {
    res.destroy(error);
  });
  const status = res.statusCode ?? 0;
  if (redirects.has(status) && res.headers.location !== undefined) {
    res.destroy();
    return { location: res.headers.location };
  }
  if (status < 200 || status >= 300) {
    res.destroy();
    throw new Error(`The registry returned HTTP ${status}.`);
  }
  const body: Buffer[] = [];
  let size = 0;
  for await (const chunk of res as AsyncIterable<Buffer>) {
    size += chunk.byteLength;
    if (size > maxBytes) {
      res.destroy();
      throw new Error("The registry response is too large.");
    }
    body.push(chunk);
  }
  return { body: Buffer.concat(body).toString("utf-8") };
};

export const fetchRegistryJson = async (
  address: string,
  signal: AbortSignal,
  remainingRedirects = 3
): Promise<unknown> => {
  const url = new URL(publicRegistryUrlSchema.parse(address));
  const response = await readResponse(url, signal);
  if (response.body !== undefined) {
    return JSON.parse(response.body);
  }
  if (remainingRedirects === 0) {
    throw new Error("The registry redirected too many times.");
  }
  return await fetchRegistryJson(
    new URL(response.location, url).href,
    signal,
    remainingRedirects - 1
  );
};
