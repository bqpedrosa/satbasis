import { vi } from "vitest";

export const transportFailure = () =>
  Object.assign(new TypeError("fetch failed"), {
    cause: Object.assign(new Error("getaddrinfo ENOTFOUND"), {
      code: "ENOTFOUND",
    }),
  });

export const stubRejectedFetch = () => {
  const fetchMock = vi.fn(async () => {
    throw transportFailure();
  });
  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
};
