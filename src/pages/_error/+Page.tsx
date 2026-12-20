import { usePageContext } from "vike-react/usePageContext";

import "../../../css/AdminInput.css";

// Resolve valid sub-ID paths to archive deep links; show 404
// otherwise.
/** Recover stable archive links and show a useful not-found page. */
export default function Page() {
  const { is404 } = usePageContext();
  return (
    <div className="flex h-screen items-center justify-center font-sans">
      <div className="scan-line" />

      <div id="app" className="relative z-10 px-6 text-center">
        <div id="searching" className="space-y-6">
          <div className="relative mx-auto h-24 w-24">
            <div className="absolute inset-0 rounded-full border-4 border-[#40B5AD]/10" />
            <div className="absolute inset-0 animate-spin rounded-full border-4 border-t-[#40B5AD]" />
          </div>
          <div className="space-y-2">
            <h2 className="brand-shadow text-2xl font-black tracking-[0.3em] text-[#40B5AD] uppercase">
              Analyzing...
            </h2>
            <p id="target-path" className="font-mono text-sm tracking-widest text-white/30">
              ROOT_ACCESS
            </p>
          </div>
        </div>

        <div
          id="error-box"
          className="animate-in fade-in zoom-in hidden max-w-lg space-y-8 duration-500"
        >
          <div className="space-y-4">
            <h1 className="relative text-9xl font-black tracking-tighter text-white/5">
              404
              <span
                className={
                  "absolute inset-0 flex items-center justify-center text-3xl tracking-widest " +
                  "brand-shadow text-[#40B5AD]"
                }
              >
                LOST IN VOID
              </span>
            </h1>
            <div className="mx-auto h-px w-24 bg-[#40B5AD]/30" />
            <p className="text-sm leading-relaxed text-white/50">
              页面{" "}
              <span id="error-id" className="font-mono text-[#40B5AD]">
                null
              </span>{" "}
              可能是无效的。
            </p>
          </div>

          <div className="flex flex-col items-center justify-center gap-4 sm:flex-row">
            <a
              href="https://openstmc.com/"
              className={
                "rounded-2xl bg-[#40B5AD] px-10 py-4 font-extrabold text-black " +
                "shadow-xl transition-all hover:scale-105 active:scale-95 " +
                "shadow-[#40B5AD]/20"
              }
            >
              {is404 ? "返回主页面" : "重试"}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
