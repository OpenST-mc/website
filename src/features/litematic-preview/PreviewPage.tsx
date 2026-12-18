import '../../../css/ArchiveInput.css';
import './preview.css';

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

      <div id="loading-overlay" className="fixed inset-0 z-[999] bg-black/80 flex justify-center items-center hidden">
        <div className="flex flex-col items-center">
          <div
            className={
              'spinner border-4 border-t-[#40B5AD] border-white/20 rounded-full w-12 h-12 ' + 'animate-spin mb-4'
            }
          ></div>
          <p className="text-[#40B5AD] font-mono text-xs tracking-widest">DECODING_NBT...</p>
        </div>
      </div>

      <a
        href="#"
        id="settings-button"
        className="fixed top-6 right-8 z-[110] text-white/70 hover:text-[#40B5AD] transition-colors"
      >
        <span aria-label="设置">⚙</span>
      </a>

      <div
        id="main-content"
        className={
          'relative z-10 flex flex-col items-center justify-center min-h-screen p-6 ' +
          'transition-[opacity,transform] duration-700'
        }
      >
        <div className="glass-panel max-w-2xl w-full p-10 text-center">
          <h1 className="text-3xl font-black tracking-tighter mb-2 text-[#40B5AD] italic">投影预览系统</h1>
          <p className="text-xs font-mono text-white/60 mb-10 uppercase tracking-[0.3em]">Litematic Preview</p>

          <div id="file-loader-panel">
            <input id="file-upload" type="file" className="sr-only" accept=".litematic" />
            <label htmlFor="file-upload" id="drop-zone">
              <div className="flex flex-col items-center pointer-events-none">
                <i className="text-5xl text-[#40B5AD] mb-4">↑</i>
                <h3 className="text-xl font-bold mb-1">选择投影</h3>
                <p className="text-sm text-white/60">选择/拖拽.litematic文件</p>
              </div>
            </label>

            <div className="mt-12">
              <label htmlFor="remote-url-input" className="block text-xs text-white/60 mb-2">
                远程投影链接
              </label>
              <div className="relative group">
                <input
                  id="remote-url-input"
                  type="text"
                  placeholder="Paste remote link here..."
                  className={
                    'w-full bg-white/5 border-b border-white/10 p-4 focus:outline-none ' +
                    'focus:border-[#40B5AD] transition-all font-mono text-sm'
                  }
                />
                <button
                  id="submit-remote-btn"
                  type="button"
                  aria-label="加载链接"
                  className="absolute right-2 top-2 p-2 text-[#40B5AD]"
                >
                  <i aria-label="加载链接">→</i>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div id="settings-panel">
        <a href="#" id="settings-close" className="absolute top-6 right-6 text-3xl text-white/70 hover:text-white">
          &times;
        </a>
        <div className="p-8">
          <h3 className="text-xl font-bold text-[#40B5AD] mb-8 font-mono">设置</h3>
          <button
            id="cancel-preview-btn"
            className={
              'w-full py-3 mb-10 bg-red-900/40 border border-red-500/50 text-red-200 ' +
              'text-xs font-bold uppercase tracking-widest hover:bg-red-500 ' +
              'hover:text-white transition-all hidden'
            }
          >
            取消预览
          </button>
          <div id="settings-sliders" className="mb-8 space-y-3"></div>
          {/* Control mirrored rendering. */}
          <label className="flex items-center gap-3 mb-8 cursor-pointer">
            <input type="checkbox" id="mirror-toggle" className="sr-only setting" data-setting="mirrorMode" />
            <div className="w-10 h-5 rounded-full bg-white/10 border border-white/20 transition-colors relative">
              <div className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-[#40B5AD] transition-transform"></div>
            </div>
            <span className="text-xs font-mono text-white/60">Mirror View</span>
          </label>
          <div id="settings-material-list" className="max-h-[40vh] overflow-y-auto mb-8 space-y-1"></div>
          <div id="settings-container" className="space-y-6"></div>
        </div>
      </div>
    </div>
  );
}
