export type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export type RpcEndpoint = {
  url: string;
  timeoutMs: number;
};

export type BalanceReading = {
  wei: bigint;
  blockNumber: bigint;
  raw: string;
};

let nextRequestId = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function makeEndpoint(url: string, timeoutMs = 5000): RpcEndpoint {
  const trimmed = url.trim();
  if (!/^https?:\/\/[^\s]+$/.test(trimmed)) {
    throw new Error(`rpc url must be http or https: ${url}`);
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error(`timeout must be a positive integer: ${timeoutMs}`);
  }
  return { url: trimmed.replace(/\/+$/, ""), timeoutMs };
}

export function parseQuantity(value: unknown, label: string): bigint {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]+$/.test(value)) {
    throw new Error(`invalid ${label} quantity: ${String(value)}`);
  }
  return BigInt(value);
}

async function callRpc(
  fetcher: FetchLike,
  endpoint: RpcEndpoint,
  method: string,
  params: unknown[],
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), endpoint.timeoutMs);
  try {
    const response = await fetcher(endpoint.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: nextRequestId++, method, params }),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`${method} returned http ${response.status}`);
    }
    const payload = await response.json();
    if (!isRecord(payload)) {
      throw new Error(`${method} returned a non-object payload`);
    }
    if (payload.error !== undefined && payload.error !== null) {
      const detail =
        isRecord(payload.error) && typeof payload.error.message === "string"
          ? payload.error.message
          : "unspecified error";
      throw new Error(`${method} failed: ${detail}`);
    }
    return payload.result;
  } finally {
    clearTimeout(timer);
  }
}

export async function readBalance(
  fetcher: FetchLike,
  endpoint: RpcEndpoint,
  address: string,
): Promise<BalanceReading> {
  const [balance, block] = await Promise.all([
    callRpc(fetcher, endpoint, "eth_getBalance", [address, "latest"]),
    callRpc(fetcher, endpoint, "eth_blockNumber", []),
  ]);
  return {
    wei: parseQuantity(balance, "balance"),
    blockNumber: parseQuantity(block, "block"),
    raw: String(balance),
  };
}
