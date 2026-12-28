import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadBackup } from "./download";

const OBJECT_URL = "blob:mock-object-url";

const createObjectURL = vi.fn(
  (_blob: Blob | MediaSource): string => OBJECT_URL,
);
const revokeObjectURL = vi.fn((_url: string): void => undefined);

let clickedAnchor: HTMLAnchorElement | null = null;

beforeEach(() => {
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  clickedAnchor = null;
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clickedAnchor = this;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("downloadBackup", () => {
  it("offers the backup bytes under the given file name", async () => {
    const bytes = new Uint8Array([1, 2, 3]);

    downloadBackup("satbasis-backup-2023-11-14.satbasis", bytes);

    const blob = createObjectURL.mock.calls[0]?.[0] as Blob;

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
    expect(clickedAnchor?.download).toBe("satbasis-backup-2023-11-14.satbasis");
    expect(clickedAnchor?.getAttribute("href")).toBe(OBJECT_URL);
  });

  it("revokes the object URL once the download is triggered", () => {
    downloadBackup("satbasis-backup-2023-11-14.satbasis", new Uint8Array([4]));

    expect(revokeObjectURL).toHaveBeenCalledWith(OBJECT_URL);
  });
});
