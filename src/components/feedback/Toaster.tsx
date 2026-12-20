import { useSyncExternalStore } from "react";

import { noticeClasses, noticeKindStyles } from "../../lib/feedback/notice-styles";
import {
  dismissNotice,
  getNotices,
  subscribeNotices,
  emptyNotices,
} from "../../lib/feedback/notify";

// Mount notices in the wrapper; keep the SSG snapshot empty.
/**
 * Subscribe to shared notices while preserving an empty SSG snapshot.
 */
export function Toaster() {
  const notices = useSyncExternalStore(subscribeNotices, getNotices, () => emptyNotices);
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
