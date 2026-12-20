import DOMPurify from "dompurify";
import { marked } from "marked";
import { useEffect, useEffectEvent, useMemo, useRef } from "react";

interface MarkdownDescriptionProps {
  markdown: string;
  onImageZoom: (url: string, name: string) => void;
}

/** Give sanitized Markdown images native keyboard zoom controls. */
export function MarkdownDescription({ markdown, onImageZoom }: MarkdownDescriptionProps) {
  const content = useRef<HTMLDivElement>(null);
  const html = useMemo(() => {
    if (!markdown)
      return '<p class="italic opacity-50 text-gray-600">作者没留下任何简介，一定是大佬吧！</p>';
    try {
      return DOMPurify.sanitize(marked.parse(markdown, { async: false, breaks: true, gfm: true }));
    } catch {
      return "";
    }
  }, [markdown]);
  const onZoom = useEffectEvent(onImageZoom);
  useEffect(() => {
    const controller = new AbortController();
    const buttons = Array.from(content.current?.querySelectorAll("img") ?? []).map((image) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "block max-w-full p-0 border-0 bg-transparent cursor-zoom-in";
      button.setAttribute("aria-label", `放大图片：${image.alt || "Preview"}`);
      button.addEventListener(
        "click",
        () => onZoom(image.currentSrc || image.src, image.alt || "Preview"),
        {
          signal: controller.signal,
        },
      );
      image.replaceWith(button);
      button.appendChild(image);
      return { button, image };
    });
    return () => {
      controller.abort();
      buttons.forEach(({ button, image }) => button.replaceWith(image));
    };
  }, [html]);
  return (
    <div
      ref={content}
      className="markdown-body text-sm leading-relaxed"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
