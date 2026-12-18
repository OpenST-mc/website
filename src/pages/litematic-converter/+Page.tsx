import "../../../css/ArchiveInput.css";
import "./converter.css";

// Litematica Converter（/Extra-Function/litematic-converter）：
// 命令式转换核心在 src/lib/litematic/*；本组件只承接表单 UI 与文件下载。
const TARGET_VERSIONS = [
  ["3953", "Minecraft 1.21 (3953)"],
  ["3463", "Minecraft 1.20 (3463)"],
  ["3105", "Minecraft 1.19 (3105)"],
  ["2860", "Minecraft 1.18 (2860)"],
  ["2724", "Minecraft 1.17 (2724)"],
  ["2586", "Minecraft 1.16 (2586)"],
  ["2230", "1.15"],
  ["1952", "1.14"],
  ["1631", "1.13"],
  ["1343", "1.12"],
] as const;

export default function Page() {
  return (
    <div className="converter-page relative flex min-h-screen items-center justify-center overflow-hidden p-8">
      <div className="soft-bg"></div>

      <div className="relative z-10 w-full max-w-2xl">
        <header className="mb-16 flex items-center gap-6">
          <h1 className="text-2xl font-bold tracking-tight text-[#f5f5f7]">Litematica Converter</h1>
          <div className="h-px flex-1 bg-white/5"></div>
          <div className="flex items-center gap-2 text-[10px] tracking-widest text-gray-400 uppercase">
            <div className="breath-light"></div>
            Converter Active
          </div>
        </header>

        <main className="portal-card rounded-[2.5rem] p-10 md:p-16">
          <form id="uploadForm" className="space-y-8">
            <div className="space-y-3">
              <label className="ml-1 text-sm font-medium text-gray-400" htmlFor="file">
                投影文件 (.litematic)
              </label>
              <input
                type="file"
                id="file"
                accept=".litematic"
                required
                className="custom-input w-full cursor-pointer rounded-2xl p-4 text-sm text-gray-400 transition-all file:mr-4 file:rounded-full file:border-0 file:bg-[#40B5AD]/10 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-[#40B5AD] hover:file:bg-[#40B5AD]/20"
              />
            </div>

            <div className="space-y-3">
              <label className="ml-1 text-sm font-medium text-gray-400" htmlFor="targetVersion">
                目标游戏版本
              </label>

              <div className="group relative">
                <select
                  id="targetVersion"
                  defaultValue="3953"
                  className="w-full cursor-pointer appearance-none rounded-2xl border border-white/10 bg-white/5 p-4 pr-12 text-sm font-medium text-[#f5f5f7] transition-all hover:bg-white/[0.08] focus:border-[#40B5AD]/50 focus:outline-none"
                >
                  {TARGET_VERSIONS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>

                <div className="pointer-events-none absolute top-1/2 right-5 -translate-y-1/2 opacity-40 transition-opacity group-hover:opacity-100">
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 12 12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M2 4L6 8L10 4" />
                  </svg>
                </div>
              </div>

              <p
                className="ml-1 text-[11px] tracking-wide text-gray-400 uppercase italic"
                style={{ color: "red" }}
              >
                注：转换到低版本时可能导致部分数据丢失！
              </p>
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-[#40B5AD] py-4 font-bold text-black shadow-lg shadow-[#40B5AD]/20 transition-all hover:bg-[#47D1C8] active:scale-[0.98]"
            >
              开始转换
            </button>
          </form>
        </main>

        <footer className="mt-16 text-center text-[9px] font-medium tracking-[0.4em] text-gray-400 uppercase">
          <span>Universal Converter</span>
        </footer>
      </div>
    </div>
  );
}
