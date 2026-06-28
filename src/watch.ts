import { pathToFileURL } from "node:url";

import { formatBlock, formatDelta, formatWei, isAddress, shortenAddress } from "./format.ts";
import { makeEndpoint, readBalance } from "./rpc.ts";
import type { BalanceReading, FetchLike, RpcEndpoint } from "./rpc.ts";

export type WatchOptions = {
  address: string;
  endpoint: RpcEndpoint;
  intervalMs: number;
  decimals: number;
  once: boolean;
};

export type WatchHooks = {
  fetcher: FetchLike;
  log: (line: string) => void;
  sleep: (ms: number) => Promise<void>;
  signal?: AbortSignal;
};

export class UsageError extends Error {}

export const USAGE = [
  "usage: wwatch <address> --rpc <url> [options]",
  "",
  "  --rpc <url>        JSON-RPC endpoint (required)",
  "  --interval <secs>  poll gap in seconds, default 12",
  "  --decimals <n>     fractional digits printed, default 6",
  "  --once             take one reading and exit",
  "  --help             print this text",
].join("\n");

function positiveInt(raw: string, flag: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new UsageError(`${flag} expects a positive integer, got ${raw}`);
  }
  return value;
}

function decimalsArg(raw: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > 18) {
    throw new UsageError(`--decimals expects 0..18, got ${raw}`);
  }
  return value;
}

export function parseArgs(argv: string[]): WatchOptions {
  let address = "";
  let rpc = "";
  let intervalSeconds = 12;
  let decimals = 6;
  let once = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      throw new UsageError(USAGE);
    }
    if (arg === "--once") {
      once = true;
      continue;
    }
    if (arg === "--rpc" || arg === "--interval" || arg === "--decimals") {
      const value = argv[i + 1];
      if (value === undefined) {
        throw new UsageError(`${arg} needs a value`);
      }
      i += 1;
      if (arg === "--rpc") {
        rpc = value;
      } else if (arg === "--interval") {
        intervalSeconds = positiveInt(value, arg);
      } else {
        decimals = decimalsArg(value);
      }
      continue;
    }
    if (arg.startsWith("-")) {
      throw new UsageError(`unknown flag ${arg}`);
    }
    if (address !== "") {
      throw new UsageError(`unexpected argument ${arg}`);
    }
    address = arg;
  }

  if (address === "") {
    throw new UsageError("missing address");
  }
  if (!isAddress(address)) {
    throw new UsageError(`address must be 0x plus 40 hex chars, got ${address}`);
  }
  if (rpc === "") {
    throw new UsageError("missing --rpc");
  }

  return {
    address,
    endpoint: makeEndpoint(rpc),
    intervalMs: intervalSeconds * 1000,
    decimals,
    once,
  };
}

export function describe(address: string, reading: BalanceReading, decimals: number): string {
  const amount = formatWei(reading.wei, decimals);
  return `${shortenAddress(address)} ${amount} ETH @ ${formatBlock(reading.blockNumber)}`;
}

export async function runWatch(options: WatchOptions, hooks: WatchHooks): Promise<void> {
  let previous = await readBalance(hooks.fetcher, options.endpoint, options.address);
  hooks.log(describe(options.address, previous, options.decimals));
  if (options.once) {
    return;
  }
  while (!hooks.signal?.aborted) {
    await hooks.sleep(options.intervalMs);
    if (hooks.signal?.aborted) {
      return;
    }
    const current = await readBalance(hooks.fetcher, options.endpoint, options.address);
    if (current.wei !== previous.wei) {
      const delta = formatDelta(previous.wei, current.wei, options.decimals);
      hooks.log(`${delta} -> ${describe(options.address, current, options.decimals)}`);
    }
    previous = current;
  }
}

export async function main(argv: string[]): Promise<number> {
  let options: WatchOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      process.stdout.write(`${error.message}\n`);
      return error.message === USAGE ? 0 : 2;
    }
    throw error;
  }
  const hooks: WatchHooks = {
    fetcher: fetch as unknown as FetchLike,
    log: (line) => process.stdout.write(`${line}\n`),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
  try {
    await runWatch(options, hooks);
    return 0;
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 1;
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
