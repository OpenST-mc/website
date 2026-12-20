import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vite-plus/test";
import { afterEach } from "vite-plus/test";

import { useDialog } from "../../src/hooks/useDialog.ts";

afterEach(cleanup);

function Dialog({ onClose }: { onClose: () => void }) {
  const ref = useDialog<HTMLDivElement>(true, onClose);
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-label="测试弹层" tabIndex={-1}>
      <button type="button">第一个</button>
      <button type="button">最后一个</button>
    </div>
  );
}

describe("useDialog", () => {
  it("focuses the first focusable element on open", () => {
    render(<Dialog onClose={() => {}} />);
    expect(document.activeElement?.textContent).toBe("第一个");
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("traps Tab focus inside the container", () => {
    render(<Dialog onClose={() => {}} />);
    const first = screen.getByText("第一个");
    const last = screen.getByText("最后一个");

    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("restores focus to the previously focused element on unmount", () => {
    const trigger = document.createElement("button");
    trigger.textContent = "trigger";
    document.body.appendChild(trigger);
    trigger.focus();

    const { unmount } = render(<Dialog onClose={() => {}} />);
    expect(document.activeElement?.textContent).toBe("第一个");

    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it("keeps focus and Escape in the top layer when a covered layer is removed", () => {
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    trigger.focus();
    const closeParent = vi.fn();
    const closeChild = vi.fn();
    const { rerender, unmount } = render(<Dialog key="parent" onClose={closeParent} />);
    rerender(
      <>
        <Dialog key="parent" onClose={closeParent} />
        <Dialog key="child" onClose={closeChild} />
      </>,
    );
    const childControl = screen.getAllByText("第一个")[1]!;
    expect(document.activeElement).toBe(childControl);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(closeParent).not.toHaveBeenCalled();
    expect(closeChild).toHaveBeenCalledOnce();

    rerender(
      <>
        {null}
        <Dialog key="child" onClose={closeChild} />
      </>,
    );
    expect(document.activeElement).toBe(childControl);
    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });
});
