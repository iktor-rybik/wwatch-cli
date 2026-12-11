# wwatch-cli

`wwatch` polls a stub JSON-RPC endpoint for one address and prints a line every
time the balance moves. Node strips the types at load time, so there is no build
step and no dependency tree.

## Quick start

```sh
git clone https://github.com/iktor-rybik/wwatch-cli
cd wwatch-cli
node --experimental-strip-types src/watch.ts 0x1111111111111111111111111111111111111111 --rpc http://localhost:8545 --once
```

Sample run with a five second gap:

```sh
$ node --experimental-strip-types src/watch.ts 0x1111... --rpc http://localhost:8545 --interval 5
0x1111..1111 1.204 ETH @ #19340211
+0.25 ETH -> 0x1111..1111 1.454 ETH @ #19340216
-1.454 ETH -> 0x1111..1111 0 ETH @ #19340221
```

## Flags

| flag | default | notes |
| --- | --- | --- |
| `--rpc <url>` | none | required, http or https |
| `--interval <secs>` | `12` | positive integer poll gap |
| `--decimals <n>` | `6` | 0..18 digits after the dot |
| `--once` | off | one reading, then exit |
| `--help` | off | usage text, exit 0 |

## Exit codes

| code | meaning |
| --- | --- |
| `0` | clean exit: single read, help, or aborted loop |
| `1` | rpc or transport failure |
| `2` | bad arguments |

## Behaviour

- Only the address in argv is watched. No wallet file, no key material.
- One line for the first reading, then one line per non-zero delta.
- `eth_getBalance` and `eth_blockNumber` go out together on every tick.
- Transport errors end the loop with code 1 instead of retrying quietly.
- An interrupt ends the loop without printing a stack trace.

## Tests

```sh
node --experimental-strip-types --test tests/
```
