import { createRequire } from "node:module";

import createDOMPurify, { type WindowLike } from "dompurify";
import { marked } from "marked";

import creditsMd from "../../content/credits.md?raw";

import "./credits.css";

const { JSDOM } = createRequire(import.meta.url)("jsdom") as {
  JSDOM: new () => { window: WindowLike & { close(): void } };
};

function renderCredits(): string {
  const { window } = new JSDOM();
  try {
    return createDOMPurify(window).sanitize(marked.parse(creditsMd, { async: false }));
  } finally {
    window.close();
  }
}

const creditsHtml = renderCredits();

/** Render the static credits and team information. */
export default function Page() {
  return (
    <div className="credits-page">
      <div id="portal">
        <div className="portal-btn">INIT OPENST</div>
      </div>

      <canvas id="starfield" />
      <div className="fade-overlay" />
      <div
        id="credits-wrap"
        className="markdown-body"
        dangerouslySetInnerHTML={{
          __html:
            creditsHtml + '<a href="https://openstmc.com" class="back-home">BACK TO ARCHIVE</a>',
        }}
      />
    </div>
  );
}
