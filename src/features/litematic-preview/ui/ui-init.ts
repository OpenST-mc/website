import { notify } from "../../../lib/feedback/notify";
// Preserve legacy preview initialization and DOM event bindings.
import { getEngine, loadAndProcessFile } from "../main";
import { showLoading } from "./loading";
import { closeSettings, openSettings } from "./settings";

// #https://...
function handleHashRoute(): void {
  const hash = window.location.hash.substring(1); // Remove the hash prefix before decoding the source URL.
  if (hash && hash.startsWith("http")) {
    console.log(`发现哈希路由: ${hash}`);

    // Mirror the URL in the input so users can see the active source.
    const urlInput = document.getElementById("remote-url-input") as HTMLInputElement | null;
    if (urlInput) urlInput.value = hash;

    readFileURL(hash);
  }
}

// Use one upload entry point for both File and Blob inputs.
function handleFileSelection(file: Blob | Promise<Blob> | null): void {
  if (!file) return;
  showLoading();

  // Animate the main panel away while loading the preview.
  const main = document.getElementById("main-content");
  main?.classList.add("opacity-0", "pointer-events-none", "scale-95");

  void loadAndProcessFile(file);
}

function readFileInput(input: HTMLInputElement): void {
  const files = input.files;
  if (files && files[0]) handleFileSelection(files[0]);
}

function dropHandler(ev: DragEvent): void {
  ev.preventDefault();
  const items = ev.dataTransfer?.items;
  const file = items ? items[0]?.getAsFile() : ev.dataTransfer?.files[0];
  handleFileSelection(file ?? null);
}

function dragOverHandler(ev: DragEvent): void {
  ev.preventDefault();
}

function submitRemoteFile(): void {
  const urlInput = document.getElementById("remote-url-input") as HTMLInputElement | null;
  const url = urlInput?.value.trim() ?? "";
  if (url) {
    readFileURL(url);
  } else {
    notify("error", "请先输入有效的 URL 链接");
  }
}

function readFileURL(url: string): void {
  const model = fetch(url, { mode: "cors" }).then(async (response) => {
    if (!response.ok) throw new Error(`远程加载失败: ${response.status}`);
    return response.blob();
  });
  handleFileSelection(model);
}

function applyMirrorLayout(mirror: boolean): void {
  const leftHint = document.querySelector<HTMLElement>("#touch-hints .hint-left");
  const rightHint = document.querySelector<HTMLElement>("#touch-hints .hint-right");
  const vCtrl = document.getElementById("vertical-controls");

  const setHint = (hint: HTMLElement | null, icon: string, text: string, background: string) => {
    if (!hint) return;
    const textEl = hint.querySelector<HTMLElement>(".hint-text");
    if (textEl) textEl.textContent = `${icon} ${text}`;
    hint.style.background = background;
  };

  if (mirror) {
    setHint(
      leftHint,
      "↻",
      "单指旋转",
      "linear-gradient(135deg, rgba(255, 50, 50, 0.10) 0%, transparent 100%)",
    );
    setHint(
      rightHint,
      "↔",
      "单指移动",
      "linear-gradient(225deg, rgba(0, 200, 0, 0.15) 0%, transparent 100%)",
    );
    if (vCtrl) {
      vCtrl.style.right = "auto";
      vCtrl.style.left = "20px";
    }
  } else {
    setHint(leftHint, "↔", "单指移动", "");
    setHint(rightHint, "↻", "单指旋转", "");
    if (vCtrl) {
      vCtrl.style.left = "auto";
      vCtrl.style.right = "20px";
    }
  }
}

// Initialize controls after resources are ready and return a cleanup
// function.
/** Bind preview interactions and return a cleanup function. */
export function initPreviewUi(): () => void {
  const cleanups: Array<() => void> = [];

  // Restore the persisted mirror setting.
  const mirrorCb = document.getElementById("mirror-toggle") as HTMLInputElement | null;
  if (mirrorCb && mirrorCb.checked) {
    const engine = getEngine();
    if (engine) engine.mirrorMode = true;
    applyMirrorLayout(true);
  }

  // Register handlers instead of relying on inline onclick
  // attributes.
  const settingsButton = document.getElementById("settings-button");
  if (settingsButton) {
    const onClick = (e: Event) => {
      e.preventDefault();
      openSettings();
    };
    settingsButton.addEventListener("click", onClick);
    cleanups.push(() => settingsButton.removeEventListener("click", onClick));
  }

  const settingsClose = document.getElementById("settings-close");
  if (settingsClose) {
    const onClick = (e: Event) => {
      e.preventDefault();
      closeSettings();
    };
    settingsClose.addEventListener("click", onClick);
    cleanups.push(() => settingsClose.removeEventListener("click", onClick));
  }

  const submitBtn = document.getElementById("submit-remote-btn");
  if (submitBtn) {
    submitBtn.addEventListener("click", submitRemoteFile);
    cleanups.push(() => submitBtn.removeEventListener("click", submitRemoteFile));
  }

  const fileInput = document.getElementById("file-upload") as HTMLInputElement | null;
  if (fileInput) {
    const onChange = () => readFileInput(fileInput);
    fileInput.addEventListener("change", onChange);
    cleanups.push(() => fileInput.removeEventListener("change", onChange));
  }

  const dropZone = document.getElementById("drop-zone");
  if (dropZone) {
    const onDrop = (e: Event) => dropHandler(e as DragEvent);
    const onDragOver = (e: Event) => dragOverHandler(e as DragEvent);
    dropZone.addEventListener("drop", onDrop);
    dropZone.addEventListener("dragover", onDragOver);
    cleanups.push(() => {
      dropZone.removeEventListener("drop", onDrop);
      dropZone.removeEventListener("dragover", onDragOver);
    });
  }

  const cancelBtn = document.getElementById("cancel-preview-btn");
  if (cancelBtn) {
    const onClick = () => {
      history.replaceState(null, "", " ");
      location.reload();
    };
    cancelBtn.addEventListener("click", onClick);
    cleanups.push(() => cancelBtn.removeEventListener("click", onClick));
  }

  if (mirrorCb) {
    const onChange = () => {
      const m = mirrorCb.checked;
      const engine = getEngine();
      if (engine) engine.mirrorMode = m;
      applyMirrorLayout(m);
    };
    mirrorCb.addEventListener("change", onChange);
    cleanups.push(() => mirrorCb.removeEventListener("change", onChange));
  }

  // React to manual hash changes in the address bar.
  window.addEventListener("hashchange", handleHashRoute);
  cleanups.push(() => window.removeEventListener("hashchange", handleHashRoute));

  // Allow the viewerUse query parameter to select the initial source.
  const params = new URLSearchParams(window.location.search);
  const viewerUse = params.get("viewerUse");
  if (viewerUse) {
    const mainContent = document.getElementById("main-content");
    if (mainContent) {
      mainContent.classList.add("opacity-0", "pointer-events-none", "scale-95");
    }
    readFileURL(viewerUse);
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }

  // Apply the initial hash route after event registration.
  handleHashRoute();

  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}
