import assert from "node:assert/strict";
import test from "node:test";

import { formatDelta, formatWei, isAddress, shortenAddress } from "../src/format.ts";
import { makeEndpoint, parseQuantity, readBalance } from "../src/rpc.ts";
import type { FetchLike } from "../src/rpc.ts";
import { USAGE, UsageError, parseArgs, runWatch } from "../src/watch.ts";

const ADDRESS = `0x${"1".repeat(40)}`;

function stubFetcher(balances: string[], block = "0x20"): { fetcher: FetchLike; calls: string[] } {
  const calls: string[] = [];
  let balanceIndex = 0;
  const fetcher: FetchLike = async (_input, init) => {
    const body = JSON.parse(init?.body ?? "{}") as { method?: string };
    const method = body.method ?? "";
    calls.push(method);
    const result =
      method === "eth_blockNumber"
        ? block
        : balances[Math.min(balanceIndex++, balances.length - 1)];
    return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
  };
  return { fetcher, calls };
}

test("address guard", () => {
  assert.equal(isAddress(ADDRESS), true);
  assert.equal(isAddress(ADDRESS.slice(0, 41)), false);
});

test("shortenAddress keeps head and tail", () => {
  assert.equal(shortenAddress(ADDRESS), "0x1111..1111");
});

test("formatWei trims trailing zeros", () => {
  assert.equal(formatWei(1500000000000000000n), "1.5");
  assert.equal(formatWei(0n), "0");
});

test("formatDelta signs the move", () => {
  assert.equal(formatDelta(2n * 10n ** 18n, 1n * 10n ** 18n), "-1 ETH");
});

test("parseQuantity rejects bare decimals", () => {
  assert.equal(parseQuantity("0x10", "block"), 16n);
  assert.throws(() => parseQuantity("10", "block"));
});

test("makeEndpoint normalises the url", () => {
  assert.equal(makeEndpoint("http://localhost:8545///").url, "http://localhost:8545");
  assert.throws(() => makeEndpoint("ws://localhost:8545"));
});

test("readBalance reads wei and block", async () => {
  const { fetcher, calls } = stubFetcher(["0xde0b6b3a7640000"], "0x2a");
  const reading = await readBalance(fetcher, makeEndpoint("http://localhost:8545"), ADDRESS);
  assert.equal(reading.wei, 10n ** 18n);
  assert.equal(reading.blockNumber, 42n);
  assert.deepEqual(calls.sort(), ["eth_blockNumber", "eth_getBalance"]);
});

test("parseArgs defaults", () => {
  const options = parseArgs([ADDRESS, "--rpc", "http://localhost:8545"]);
  assert.equal(options.intervalMs, 12000);
  assert.equal(options.decimals, 6);
  assert.equal(options.once, false);
});

test("parseArgs flags", () => {
  const options = parseArgs([
    ADDRESS,
    "--rpc",
    "http://localhost:8545/",
    "--interval",
    "3",
    "--decimals",
    "2",
    "--once",
  ]);
  assert.equal(options.intervalMs, 3000);
  assert.equal(options.decimals, 2);
  assert.equal(options.once, true);
});

test("parseArgs rejects bad input", () => {
  assert.throws(() => parseArgs([ADDRESS]), UsageError);
  assert.throws(() => parseArgs(["0xabc", "--rpc", "http://localhost:8545"]), UsageError);
  assert.throws(() => parseArgs([ADDRESS, "--rpc", "http://localhost:8545", "--wat"]), UsageError);
  assert.throws(
    () => parseArgs([ADDRESS, "--rpc", "http://localhost:8545", "--decimals", "19"]),
    UsageError,
  );
});

test("help raises the usage text", () => {
  assert.throws(
    () => parseArgs(["--help"]),
    (error: unknown) => error instanceof UsageError && error.message === USAGE,
  );
});

test("runWatch logs deltas until aborted", async () => {
  const { fetcher } = stubFetcher(["0xde0b6b3a7640000", "0x1bc16d674ec80000"], "0x2a");
  const lines: string[] = [];
  const controller = new AbortController();
  let sleeps = 0;
  await runWatch(
    {
      address: ADDRESS,
      endpoint: makeEndpoint("http://localhost:8545"),
      intervalMs: 5,
      decimals: 2,
      once: false,
    },
    {
      fetcher,
      log: (line) => lines.push(line),
      sleep: async () => {
        sleeps += 1;
        if (sleeps === 2) {
          controller.abort();
        }
      },
      signal: controller.signal,
    },
  );
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^0x1111\.\.1111 1 ETH @ #42$/);
  assert.match(lines[1], /^\+1 ETH -> 0x1111\.\.1111 2 ETH @ #42$/);
});
