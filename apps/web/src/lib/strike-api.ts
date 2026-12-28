import type { StrikeTransport } from "@satbasis/core";

export const STRIKE_API_ORIGIN = "https://api.strike.me";

const readBody = async (response: Response): Promise<unknown> => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

export const strikeTransport: StrikeTransport = async ({
  method,
  url,
  headers,
}) => {
  const response = await fetch(url, { method, headers: { ...headers } });

  return { status: response.status, body: await readBody(response) };
};
