import { toJsonLd } from "../../lib/contracts/schema";

import "../../../css/input.css";

function BypassOverlay() {
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#0a0a0a]">
      <div className="scan-line" />
      <div className="relative z-10 px-6 text-center">
        <div className="space-y-6">
          <div className="relative mx-auto h-24 w-24">
            <div className="absolute inset-0 rounded-full border-4 border-[#40B5AD]/10" />
            <div className="absolute inset-0 animate-spin rounded-full border-4 border-t-[#40B5AD]" />
          </div>
          <div className="space-y-2">
            <h2 className="brand-shadow text-2xl font-extrabold tracking-[0.3em] text-[#40B5AD] uppercase">
              Bypassing...
            </h2>
            <p
              className="font-mono text-xs tracking-widest text-white/30 uppercase"
              data-bypass-status
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Render the portal landing page and its navigation. */
export default function Page() {
  return (
    <div className="portal-page min-h-screen p-4 md:p-12">
      <template id="credits-transition">
        <BypassOverlay />
      </template>
      <div className="logic-grid pointer-events-none fixed inset-0 z-0" />
      <div className="rs-wire top-[10%] md:top-[15%]" />

      <div className="relative mx-auto max-w-6xl">
        <header
          className={
            "mb-16 flex flex-col items-start justify-between sm:flex-row sm:items-end " +
            "gap-6 border-b border-white/5 pb-8 md:mb-32"
          }
        >
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <div className="signal" />
              <h1
                className={
                  "text-3xl font-extrabold tracking-tighter text-white md:text-4xl " +
                  "glitch-text cursor-default"
                }
              >
                OPEN<span className="text-[#40B5AD]">ST</span>
              </h1>
            </div>
            <p className="text-[9px] tracking-[0.2em] text-gray-600 uppercase md:text-[10px] md:tracking-[0.4em]">
              Protocol Version 4.5 // Sub-System Active
            </p>
          </div>

          <div
            id="credits-trigger"
            data-credits-trigger
            className="group hidden cursor-pointer text-right sm:block"
          >
            <div className="text-[10px] tracking-widest text-gray-700 transition-colors group-hover:text-cyan-500">
              ACCESS_KEY: CREDITS
            </div>
            <div className="mt-1 flex justify-end gap-1">
              <div className="h-1 w-4 bg-white/5 group-hover:bg-cyan-500/50" />
              <div className="h-1 w-8 bg-white/5 group-hover:bg-cyan-500" />
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-10 md:gap-12 lg:grid-cols-12">
          <div className="space-y-10 md:space-y-12 lg:col-span-7">
            <div className="space-y-4 md:space-y-6">
              <h2 className="text-4xl leading-none font-extrabold text-white uppercase md:text-6xl">
                THE
                <br />
                ARCHIVE
              </h2>
              <p
                data-credits-trigger
                className={
                  "max-w-md border-l-2 border-red-600 pl-4 text-gray-500 italic md:pl-6 " +
                  "cursor-pointer text-sm uppercase md:text-base"
                }
              >
                &quot;开源，社区，MC。&quot;
              </p>
            </div>

            <a href="/archive" className="group relative block">
              <div
                className={
                  "absolute -inset-1 bg-gradient-to-r from-red-600 to-cyan-600 opacity-20 " +
                  "blur transition duration-500 group-hover:opacity-40"
                }
              />
              <div
                className={
                  "tech-panel relative flex h-64 overflow-hidden bg-black p-8 md:h-80 md:p-12 " +
                  "flex-col justify-between"
                }
              >
                <div className="z-10">
                  <span className="text-[9px] font-bold tracking-[0.5em] text-red-500 uppercase md:text-[10px]">
                    PRIMARY_ENTRY
                  </span>
                  <h3 className="mt-2 text-2xl font-extrabold text-white uppercase md:mt-4 md:text-3xl">
                    进入档案馆
                  </h3>
                </div>
                <div
                  className={
                    "z-10 flex items-center gap-4 text-[10px] tracking-widest md:text-xs " +
                    "text-gray-500 transition-colors group-hover:text-white"
                  }
                >
                  <span className="truncate uppercase">Initializing_Session</span>
                  <div className="hidden h-px flex-1 bg-white/10 sm:block" />
                  <span className="shrink-0 uppercase">0x801_Deployed</span>
                </div>
                <div
                  className={
                    "absolute right-0 bottom-0 text-7xl font-extrabold text-white/[0.02] " +
                    "-mr-6 -mb-6 uppercase select-none md:-mr-10 md:-mb-10 md:text-9xl"
                  }
                >
                  DATA
                </div>
              </div>
            </a>
          </div>

          <div className="flex flex-col gap-4 md:gap-6 lg:col-span-5">
            <div className="mb-2 text-[9px] font-bold tracking-[0.3em] text-gray-800 uppercase md:text-[10px]">
              // Auxiliary_Modules
            </div>

            <a
              href="https://wiki.openstmc.com"
              target="_blank"
              className="tech-panel group p-6 md:p-8"
            >
              <div className="flex items-start justify-between">
                <h4
                  className={
                    "text-base font-bold text-white group-hover:text-[#40B5AD] md:text-lg " +
                    "uppercase transition-colors"
                  }
                >
                  Wiki
                </h4>
                <span className="font-mono text-[10px] text-gray-800 uppercase md:text-xs">01</span>
              </div>
              <p className="mt-4 text-[11px] leading-relaxed text-gray-600 uppercase md:text-xs">
                学习储电知识，社区驱动的大型 Wiki
              </p>
            </a>

            <a
              href="/Extra-Function/litematic-converter"
              target="_blank"
              className="tech-panel group border-l-purple-900/50 p-6 hover:border-l-purple-500 md:p-8"
            >
              <div className="flex items-start justify-between">
                <h4
                  className={
                    "text-base font-bold text-white group-hover:text-purple-400 md:text-lg " +
                    "uppercase transition-colors"
                  }
                >
                  版本转换 (CONV)
                </h4>
                <span className="font-mono text-[10px] text-gray-800 uppercase md:text-xs">02</span>
              </div>
              <p className="mt-4 text-[11px] leading-relaxed text-gray-600 uppercase md:text-xs">
                跨版本投影转换，支持 MC 1.12 到最新版本
              </p>
            </a>

            <a
              href="/Extra-Function/litematic-preview"
              target="_blank"
              className="tech-panel group border-l-orange-900/50 p-6 hover:border-l-orange-500 md:p-8"
            >
              <div className="flex items-start justify-between">
                <h4
                  className={
                    "text-base font-bold text-white group-hover:text-orange-400 md:text-lg " +
                    "uppercase transition-colors"
                  }
                >
                  结构预览 (WebGL)
                </h4>
                <span className="font-mono text-[10px] text-gray-800 uppercase md:text-xs">03</span>
              </div>
              <p className="mt-4 text-[11px] leading-relaxed text-gray-600 uppercase md:text-xs">
                3D 预览投影，无需打开游戏即可查看机器细节
              </p>
            </a>

            <div className="space-y-4 rounded-sm border border-white/5 p-4 md:p-6">
              <div className="flex justify-between text-[7px] tracking-tighter md:text-[8px]">
                <span className="text-gray-700 uppercase">Buffer_Load</span>
                <span className="text-red-500 uppercase">Optimal</span>
              </div>
              <div className="flex gap-1">
                <div className="h-1 flex-1 bg-red-500/50" />
                <div className="h-1 flex-1 bg-red-500/30" />
                <div className="h-1 flex-1 bg-white/5" />
                <div className="h-1 flex-1 bg-white/5" />
              </div>
            </div>
          </div>
        </div>

        <footer
          className={
            "mt-24 flex flex-col border-t border-white/5 pt-8 md:mt-32 md:flex-row " +
            "items-center justify-between gap-8 md:gap-6"
          }
        >
          <div className="text-[9px] tracking-[0.2em] text-gray-700 uppercase md:tracking-[0.5em]">
            © 2026 OpenST-mc // Technical Storage Protocol
          </div>
          <div className="flex gap-8">
            <a
              href="https://github.com/OpenST-mc"
              className="text-[9px] tracking-widest text-gray-500 uppercase transition-colors hover:text-white"
            >
              Github_Repo
            </a>
            <a
              href="https://status.openstmc.com/"
              className="text-[9px] tracking-widest text-gray-500 uppercase transition-colors hover:text-white"
            >
              ST_Network
            </a>
            <a
              href="https://qm.qq.com/q/XrYt5ObyiQ"
              className="text-[9px] tracking-widest text-gray-500 uppercase transition-colors hover:text-white"
            >
              QQ_Group
            </a>
          </div>
        </footer>
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: toJsonLd({
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: "OpenST Portal",
            url: "https://openstmc.com",
            potentialAction: {
              "@type": "SearchAction",
              target: "https://openstmc.com/archive?search={search_term_string}",
              "query-input": "required name=search_term_string",
            },
          }),
        }}
      />
    </div>
  );
}
