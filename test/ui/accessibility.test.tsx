import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ImageZoom } from "../../src/components/media/ImageZoom";
import { DetailModal } from "../../src/features/archive/components/DetailModal";
import { SideBar } from "../../src/features/archive/components/SideBar";
import { createRangeSliders } from "../../src/features/litematic-preview/main";
import AdminPacker from "../../src/pages/admin_tools/+Page";
import AdminEditor from "../../src/pages/admin_tools/admin_edit/+Page";
import PreviewPage from "../../src/pages/litematic-preview/+Page";
import UploadPage from "../../src/pages/upload/+Page";

vi.mock("../../src/features/auth/hooks/useSession", () => ({
  useSession: () => ({
    user: { name: "Editor", isAdmin: true },
    isAdmin: true,
    status: "authenticated",
    refresh: vi.fn(),
  }),
}));

vi.mock("../../src/lib/http/api", () => ({
  editState: async () => ({
    ok: true,
    status: 200,
    json: {
      id: "sub-1",
      folder: "Archive",
      name: "Archive",
      author: "Editor",
      tags: [],
      description: "Original description",
      preview: "/preview.webp",
      filename: "archive.litematic",
      revision: "a".repeat(40),
    },
  }),
  deleteArchive: vi.fn(),
  updateInfo: vi.fn(),
  uploadAdminFile: vi.fn(),
  submitIssue: vi.fn(),
}));

const showModalDescriptor = Object.getOwnPropertyDescriptor(
  HTMLDialogElement.prototype,
  "showModal",
);
const closeDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");

beforeEach(() => {
  window.history.replaceState({}, "", "/?id=sub-1");
  vi.stubGlobal("fetch", async () => Response.json({ count: 0 }));
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event("close"));
    },
  });
});

it("owns the image preview scroll lock and restores it on unmount", () => {
  const previousOverflow = document.body.style.overflow;
  try {
    document.body.style.overflow = "scroll";
    const { unmount } = render(<ImageZoom url="/preview.webp" name="Archive" onClose={() => {}} />);
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("scroll");
  } finally {
    document.body.style.overflow = previousOverflow;
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (showModalDescriptor)
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", showModalDescriptor);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  if (closeDescriptor) Object.defineProperty(HTMLDialogElement.prototype, "close", closeDescriptor);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});

function expectVisibleLabel(control: HTMLElement): void {
  if (!(control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement)) {
    throw new Error("Expected a native form control");
  }
  const labels = Array.from(control.labels ?? []);
  expect(labels.length).toBeGreaterThan(0);
  for (const label of labels) {
    expect(label.textContent?.trim()).toBeTruthy();
    expect(label.closest("[hidden], .hidden, .sr-only")).toBeNull();
    expect(getComputedStyle(label).display).not.toBe("none");
  }
}

describe("persistent form labels", () => {
  it("labels packer name, author and description after values are entered", () => {
    render(<AdminPacker />);
    for (const name of [/作品名称/, /作者/, /简介/]) {
      const control = screen.getByRole("textbox", { name });
      fireEvent.change(control, { target: { value: "Entered value" } });
      expectVisibleLabel(control);
    }
  });

  it("labels authenticated upload fields independently of placeholders", () => {
    render(<UploadPage />);
    for (const name of [/作品名称/, /作者|你的名称/, /联系方式/, /简介/]) {
      const control = screen.getByRole("textbox", { name });
      fireEvent.change(control, { target: { value: "Entered value" } });
      expectVisibleLabel(control);
    }
  });

  it("associates editor name, author and description with visible labels", async () => {
    render(<AdminEditor />);
    await screen.findByDisplayValue("Archive");
    for (const name of [/作品名称/, /作者/, /Markdown 内容/]) {
      expectVisibleLabel(screen.getByRole("textbox", { name }));
    }
  });

  it("opens editor preview selection from a focusable native button", async () => {
    const { container } = render(<AdminEditor />);
    await screen.findByDisplayValue("Archive");
    const button = screen.getByRole("button", { name: /更换预览图/ });
    expect(button).toBeInstanceOf(HTMLButtonElement);
    button.focus();
    expect(document.activeElement).toBe(button);
    const input = container.querySelector<HTMLInputElement>(
      'input[accept=".png,.jpg,.jpeg,.webp"]',
    );
    expect(input).not.toBeNull();
    const selectFile = vi.spyOn(input!, "click");
    fireEvent.click(button);
    expect(selectFile).toHaveBeenCalledOnce();
  });

  it("gives archive search a persistent visible label", () => {
    render(
      <SideBar
        categories={[]}
        groups={{}}
        selected={{}}
        search="Archive"
        onSearchChange={() => {}}
        onToggleTag={() => {}}
        showOnlyFavs={false}
        onToggleShowOnlyFavs={() => {}}
        favoritesCount={0}
        onReset={() => {}}
        isOpen={false}
        onClose={() => {}}
      />,
    );
    expectVisibleLabel(screen.getByRole("textbox", { name: /搜索/ }));
  });

  it("labels preview source controls and keeps file selection keyboard accessible", () => {
    const { container } = render(<PreviewPage />);
    expectVisibleLabel(screen.getByRole("textbox", { name: /链接|URL|远程/i }));
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    expectVisibleLabel(input!);
    expect(input!.hidden).toBe(false);
    expect(input!.classList.contains("hidden")).toBe(false);
  });

  it("labels dynamically created preview layer controls", () => {
    render(<PreviewPage />);
    createRangeSliders(10, 0);
    for (const name of [/Height Min/i, /Height Max/i]) {
      expectVisibleLabel(screen.getByRole("slider", { name }));
    }
  });

  it("names the detail download acceleration checkbox through visible text", () => {
    render(
      <DetailModal
        item={{
          id: "Archive",
          sub_id: "sub-1",
          name: "Archive",
          author: "Editor",
          tags: [],
          description: "",
          category: "",
          preview: "",
          filename: "",
        }}
        isAdmin={false}
        useProxy
        onToggleProxy={() => {}}
        onClose={() => {}}
        onEdit={() => {}}
        on3DPreview={() => {}}
        onImageZoom={() => {}}
      />,
    );
    expectVisibleLabel(screen.getByRole("checkbox", { name: /GitHub 下载加速/ }));
  });
});
