import "../../../css/ArchiveInput.css";
import "./preview.css";

/** Render controls and the canvas host for the 3D preview. */
export default function Page() {
  return (
    <div className="preview-page">
      <div className="top-bar"></div>

      <div id="viewer">
        <canvas />
      </div>

      {/* Show touch controls on mobile devices. */}
      <div id="touch-hints" className="fixed inset-0 hidden">
        <div className="hint-left">
          <div className="hint-text">
            <span className="hint-icon">↔</span>
            单指移动
          </div>
        </div>
        <div className="hint-right">
          <div className="hint-text">
            <span className="hint-icon">↻</span>
            单指旋转
          </div>
        </div>
      </div>

      <div id="vertical-controls" className="hidden">
        <button id="btn-up" type="button" aria-label="向上移动">
          <i>↑</i>
        </button>
        <button id="btn-down" type="button" aria-label="向下移动">
          <i>↓</i>
        </button>
      </div>

      <div
        id="loading-overlay"
        className="fixed inset-0 z-[999] flex hidden items-center justify-center bg-black/80"
      >
        <div className="flex flex-col items-center">
          <div
            className={
              "spinner h-12 w-12 rounded-full border-4 border-white/20 border-t-[#40B5AD] " +
              "mb-4 animate-spin"
            }
          ></div>
          <p className="font-mono text-xs tracking-widest text-[#40B5AD]">DECODING_NBT...</p>
        </div>
      </div>

      <a
        href="#"
        id="settings-button"
        className="fixed top-6 right-8 z-[110] text-white/70 transition-colors hover:text-[#40B5AD]"
      >
        <span aria-label="设置">⚙</span>
      </a>

      <div
        id="main-content"
        className={
          "relative z-10 flex min-h-screen flex-col items-center justify-center p-6 " +
          "transition-[opacity,transform] duration-700"
        }
      >
        <div className="glass-panel w-full max-w-2xl p-10 text-center">
          <h1 className="mb-2 text-3xl font-black tracking-tighter text-[#40B5AD] italic">
            投影预览系统
          </h1>
          <p className="mb-10 font-mono text-xs tracking-[0.3em] text-white/60 uppercase">
            Litematic Preview
          </p>

          <div id="file-loader-panel">
            <input id="file-upload" type="file" className="sr-only" accept=".litematic" />
            <label htmlFor="file-upload" id="drop-zone">
              <div className="pointer-events-none flex flex-col items-center">
                <i className="mb-4 text-5xl text-[#40B5AD]">↑</i>
                <h3 className="mb-1 text-xl font-bold">选择投影</h3>
                <p className="text-sm text-white/60">选择/拖拽.litematic文件</p>
              </div>
            </label>

            <div className="mt-12">
              <label htmlFor="remote-url-input" className="mb-2 block text-xs text-white/60">
                远程投影链接
              </label>
              <div className="group relative">
                <input
                  id="remote-url-input"
                  type="text"
                  placeholder="Paste remote link here..."
                  className={
                    "w-full border-b border-white/10 bg-white/5 p-4 focus:outline-none " +
                    "font-mono text-sm transition-all focus:border-[#40B5AD]"
                  }
                />
                <button
                  id="submit-remote-btn"
                  type="button"
                  aria-label="加载链接"
                  className="absolute top-2 right-2 p-2 text-[#40B5AD]"
                >
                  <i aria-label="加载链接">→</i>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div id="settings-panel">
        <a
          href="#"
          id="settings-close"
          className="absolute top-6 right-6 text-3xl text-white/70 hover:text-white"
        >
          &times;
        </a>
        <div className="p-8">
          <h3 className="mb-8 font-mono text-xl font-bold text-[#40B5AD]">设置</h3>
          <button
            id="cancel-preview-btn"
            className={
              "mb-10 w-full border border-red-500/50 bg-red-900/40 py-3 text-red-200 " +
              "text-xs font-bold tracking-widest uppercase hover:bg-red-500 " +
              "hidden transition-all hover:text-white"
            }
          >
            取消预览
          </button>
          <div id="settings-sliders" className="mb-8 space-y-3"></div>
          {/* Control mirrored rendering. */}
          <label className="mb-8 flex cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              id="mirror-toggle"
              className="setting sr-only"
              data-setting="mirrorMode"
            />
            <div className="relative h-5 w-10 rounded-full border border-white/20 bg-white/10 transition-colors">
              <div className="absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-[#40B5AD] transition-transform"></div>
            </div>
            <span className="font-mono text-xs text-white/60">Mirror View</span>
          </label>
          <div
            id="settings-material-list"
            className="mb-8 max-h-[40vh] space-y-1 overflow-y-auto"
          ></div>
          <div id="settings-container" className="space-y-6"></div>
        </div>
      </div>
    </div>
  );
}
