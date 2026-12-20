import { describe, it, expect } from "vite-plus/test";

import {
  validateUploadFile,
  validatePreviewFile,
  maxUploadBytes,
  archiveExtensions,
} from "../../src/lib/files/upload.ts";

function fakeFile(name: string, size: number, type = ""): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("validateUploadFile", () => {
  it("accepts allowed extensions case-insensitively", () => {
    expect(
      validateUploadFile(fakeFile("a.litematic", 1024), {
        extensions: archiveExtensions,
        label: "存档文件",
      }),
    ).toBeNull();
    expect(
      validateUploadFile(fakeFile("A.ZIP", 1024), {
        extensions: archiveExtensions,
        label: "存档文件",
      }),
    ).toBeNull();
    expect(validatePreviewFile(fakeFile("p.WEBP", 1024, "image/webp"))).toBeNull();
  });

  it("rejects disallowed extensions with a readable message", () => {
    const msg = validateUploadFile(fakeFile("a.exe", 10), {
      extensions: archiveExtensions,
      label: "存档文件",
    });
    expect(msg).toContain("格式");
    expect(msg).toContain(".litematic");
  });

  it("rejects previews the archive build cannot publish", () => {
    for (const extension of ["gif", "bmp", "avif"]) {
      expect(validatePreviewFile(new File(["image"], `preview.${extension}`))).toBe(
        "预览图格式不支持，仅接受 .png / .jpg / .jpeg / .webp",
      );
    }
  });

  it("rejects files above the 50MB limit", () => {
    const msg = validateUploadFile(fakeFile("big.litematic", maxUploadBytes + 1), {
      extensions: archiveExtensions,
      label: "存档文件",
    });
    expect(msg).toContain("50MB");
  });

  it("accepts exactly 50MB", () => {
    expect(
      validateUploadFile(fakeFile("exact.litematic", maxUploadBytes), {
        extensions: archiveExtensions,
        label: "存档文件",
      }),
    ).toBeNull();
  });

  it("is case-insensitive for extension matching", () => {
    expect(
      validateUploadFile(fakeFile("x.Litematic", 1), {
        extensions: archiveExtensions,
        label: "存档文件",
      }),
    ).toBeNull();
  });
});
