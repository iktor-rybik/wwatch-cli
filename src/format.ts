export const WEI_PER_ETHER = 10n ** 18n;

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

export function isAddress(value: string): boolean {
  return ADDRESS_RE.test(value);
}

export function shortenAddress(address: string): string {
  if (!isAddress(address)) {
    return address;
  }
  return `${address.slice(0, 6)}..${address.slice(-4)}`;
}

export function formatWei(wei: bigint, decimals = 6): string {
  const negative = wei < 0n;
  const abs = negative ? -wei : wei;
  const whole = abs / WEI_PER_ETHER;
  const fraction = abs % WEI_PER_ETHER;
  const digits = Math.max(0, Math.min(18, decimals));
  const padded = fraction.toString().padStart(18, "0").slice(0, digits);
  const trimmed = padded.replace(/0+$/, "");
  const sign = negative ? "-" : "";
  return trimmed.length > 0 ? `${sign}${whole}.${trimmed}` : `${sign}${whole}`;
}

export function formatDelta(previous: bigint, current: bigint, decimals = 6): string {
  const diff = current - previous;
  const sign = diff > 0n ? "+" : diff < 0n ? "-" : " ";
  const magnitude = diff < 0n ? -diff : diff;
  return `${sign}${formatWei(magnitude, decimals)} ETH`;
}

export function formatBlock(block: bigint): string {
  return `#${block.toString()}`;
}
