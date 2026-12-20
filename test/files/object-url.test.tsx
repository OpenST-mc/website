import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { useObjectUrl } from "../../src/hooks/useObjectUrl";
import { downloadFile } from "../../src/lib/files/download";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("object URL ownership", () => {
  it("releases replaced preview blobs and the last blob on unmount", () => {
    vi.spyOn(URL, "createObjectURL")
      .mockReturnValueOnce("blob:first")
      .mockReturnValueOnce("blob:second");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const { result, rerender, unmount } = renderHook(({ blob }) => useObjectUrl(blob), {
      initialProps: { blob: new Blob(["first"]) },
    });
    expect(result.current).toBe("blob:first");
    rerender({ blob: new Blob(["second"]) });
    expect(revoke).toHaveBeenCalledWith("blob:first");
    expect(result.current).toBe("blob:second");
    unmount();
    expect(revoke).toHaveBeenCalledWith("blob:second");
  });

  it("releases download blobs even if triggering a download fails", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:download");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {
      throw new Error("blocked");
    });
    await expect(downloadFile(new Blob(["archive"]), "archive.zip")).rejects.toThrow("blocked");
    expect(revoke).toHaveBeenCalledWith("blob:download");
  });

  it("keeps the download blob alive until the browser has consumed the click", async () => {
    vi.useFakeTimers();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:download");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const download = downloadFile(new Blob(["archive"]), "archive.zip", 500);
    expect(revoke).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(500));
    await download;
    expect(revoke).toHaveBeenCalledWith("blob:download");
  });
});
