import { useSyncExternalStore } from "react";

import { noticeClasses, noticeKindStyles } from "../lib/notice-styles";
import { dismissNotice, getNotices, subscribeNotices, EMPTY_NOTICES } from "../lib/notify";

// 全局通知容器：挂在页面级 Wrapper 内，SSG 首屏为空（无水合差异）。
export function Toaster() {
  const notices = useSyncExternalStore(subscribeNotices, getNotices, () => EMPTY_NOTICES);
  if (notices.length === 0) return null;

  return (
    <div className={noticeClasses.container}>
      {notices.map((notice) => (
        <div
          key={notice.id}
          role={notice.kind === "error" ? "alert" : "status"}
          className={`${noticeClasses.notice} ${noticeKindStyles[notice.kind]}`}
        >
          <span className={noticeClasses.message}>{notice.message}</span>
          <button
            type="button"
            aria-label="关闭通知"
            onClick={() => dismissNotice(notice.id)}
            className={noticeClasses.dismiss}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
