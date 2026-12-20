import { useEffect, useMemo, useState } from "react";

import { notify } from "../../lib/feedback/notify";

interface MarkdownPreviewProps {
  markdown: string;
  breaks?: boolean;
}

/** Load the Markdown renderer on demand and sanitize at the sink. */
export function MarkdownPreview({ markdown, breaks = false }: MarkdownPreviewProps) {
  const [renderMarkdown, setRenderMarkdown] = useState<((text: string) => string) | null>(null);
  useEffect(() => {
    let active = true;
    Promise.all([import("marked"), import("dompurify")])
      .then(([{ marked }, { default: DOMPurify }]) => {
        if (active) {
          setRenderMarkdown(
            () => (text: string) =>
              DOMPurify.sanitize(marked.parse(text, { async: false, breaks })),
          );
        }
      })
      .catch(() => {
        if (active) notify("error", "无法加载 Markdown 预览，请刷新页面后重试");
      });
    return () => {
      active = false;
    };
  }, [breaks]);
  const html = useMemo(() => {
    try {
      return renderMarkdown ? renderMarkdown(markdown) : null;
    } catch {
      return null;
    }
  }, [markdown, renderMarkdown]);
  return html === null ? <div>{markdown}</div> : <div dangerouslySetInnerHTML={{ __html: html }} />;
}
