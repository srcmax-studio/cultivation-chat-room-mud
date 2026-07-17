import { BlockList, isIP } from "node:net";

type AddressFamily = "ipv4" | "ipv6";

interface ParsedAddress {
  address: string;
  family: AddressFamily;
}

function parseAddress(value: string | undefined): ParsedAddress | undefined {
  if (!value) return undefined;
  let address = value.trim();
  if (address.toLowerCase().startsWith("::ffff:")) {
    const mapped = address.slice(7);
    if (isIP(mapped) === 4) address = mapped;
  }
  const version = isIP(address);
  if (!version) return undefined;
  return { address, family: version === 4 ? "ipv4" : "ipv6" };
}

export class ClientIpResolver {
  private readonly trusted = new BlockList();

  constructor(trustedProxies: readonly string[]) {
    for (const entry of trustedProxies) this.addTrustedProxy(entry);
  }

  resolve(
    peerAddress: string | undefined,
    forwardedFor: string | readonly string[] | undefined,
  ): string {
    const peer = parseAddress(peerAddress);
    const fallback = peer?.address ?? peerAddress ?? "unknown";
    if (!peer || !this.isTrusted(peer) || !forwardedFor) return fallback;

    const forwarded = typeof forwardedFor === "string"
      ? forwardedFor
      : forwardedFor.join(",");
    const chain = forwarded.split(",").map(value => parseAddress(value));
    if (chain.some(address => !address)) return fallback;
    const addresses = chain as ParsedAddress[];
    for (let index = addresses.length - 1; index >= 0; index -= 1) {
      const address = addresses[index]!;
      if (!this.isTrusted(address)) return address.address;
    }
    return addresses[0]?.address ?? fallback;
  }

  private addTrustedProxy(entry: string): void {
    const value = entry.trim();
    const separator = value.lastIndexOf("/");
    const rawAddress = separator < 0 ? value : value.slice(0, separator);
    const address = parseAddress(rawAddress);
    if (!address) throw new Error(`可信代理地址无效：${entry}`);
    if (separator < 0) {
      this.trusted.addAddress(address.address, address.family);
      return;
    }

    const prefix = Number(value.slice(separator + 1));
    const maximum = address.family === "ipv4" ? 32 : 128;
    if (!Number.isSafeInteger(prefix) || prefix < 0 || prefix > maximum) {
      throw new Error(`可信代理网段无效：${entry}`);
    }
    this.trusted.addSubnet(address.address, prefix, address.family);
  }

  private isTrusted(address: ParsedAddress): boolean {
    return this.trusted.check(address.address, address.family);
  }
}
