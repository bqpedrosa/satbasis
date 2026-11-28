import { createChainConfig } from "../src/features/chain/chain.config";
import { createChainPort } from "../src/features/chain/chain.port";
import { env } from "../src/lib/env";

const ADDRESS_FLAG = "--address";
const ADDRESS_PLACEHOLDER = "{address}";
const ADDRESS_PATH = "/api/address/";

const readAddress = (argv: readonly string[]): string | null => {
  const index = argv.indexOf(ADDRESS_FLAG);
  const value = index === -1 ? undefined : argv[index + 1];

  return value === undefined || value.length === 0 ? null : value;
};

const urlOf = (input: Parameters<typeof fetch>[0]): string =>
  typeof input === "string"
    ? input
    : input instanceof URL
      ? input.toString()
      : input.url;

const redact = (url: string, address: string): string =>
  new URL(url).pathname.replace(
    `${ADDRESS_PATH}${encodeURIComponent(address)}`,
    `${ADDRESS_PATH}${ADDRESS_PLACEHOLDER}`,
  );

const main = async (): Promise<number> => {
  const address = readAddress(process.argv.slice(2));

  if (address === null) {
    process.stderr.write(`usage: probe:chain ${ADDRESS_FLAG} <address>\n`);

    return 2;
  }

  const port = createChainPort(createChainConfig(env));
  const calls: string[] = [];
  const pages = new Set<string>();
  const original = globalThis.fetch;

  globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
    const url = redact(urlOf(args[0]), address);

    calls.push(url);

    const response = await original(...args);

    if (response.status !== 429) {
      pages.add(url);
    }

    return response;
  }) as typeof fetch;

  try {
    let cursor: string | undefined;
    let answers = 0;
    let transactions = 0;
    let outputs = 0;
    let hasNextPage = false;

    while (true) {
      const result = await port.fetchHistory(address, cursor);

      if (!result.ok) {
        const { failure } = result;

        process.stderr.write(`refused: ${failure.reason}\n`);

        if (failure.reason === "rate-limited") {
          process.stderr.write(
            `retry-after: ${failure.retryAfterMs === undefined ? "absent" : "present"}\n`,
          );
        }

        return 1;
      }

      answers += 1;
      transactions += result.data.data.length;
      outputs += result.data.data.reduce(
        (sum, transaction) => sum + transaction.vout.length,
        0,
      );
      hasNextPage = result.data.pagination.hasNextPage;

      const next = result.data.pagination.nextCursor;

      if (!hasNextPage || next === null) {
        break;
      }

      cursor = next;
    }

    process.stdout.write(`upstream calls: ${calls.length}\n`);

    for (const call of calls) {
      process.stdout.write(`  ${call}\n`);
    }

    process.stdout.write(`pages read: ${pages.size}\n`);
    process.stdout.write(`relay answers: ${answers}\n`);
    process.stdout.write(`transactions: ${transactions}\n`);
    process.stdout.write(`outputs: ${outputs}\n`);
    process.stdout.write(`has next page: ${hasNextPage}\n`);

    return 0;
  } finally {
    globalThis.fetch = original;
  }
};

process.exitCode = await main();
