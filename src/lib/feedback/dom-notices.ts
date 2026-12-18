import { dismissNotice, getNotices, subscribeNotices } from './notify';
import { noticeClasses, noticeKindStyles } from './notice-styles';

/** Connect shared notices to imperative pages and return cleanup. */
export function mountNotices(): void {
  const container = document.createElement('div');
  container.className = noticeClasses.container;
  const elements = new Map<number, HTMLElement>();
  document.getElementById('root')!.append(container);

  subscribeNotices(() => {
    const notices = getNotices();
    for (const [id, element] of elements) {
      if (!notices.some((notice) => notice.id === id)) {
        element.remove();
        elements.delete(id);
      }
    }
    for (const notice of notices) {
      if (elements.has(notice.id)) continue;
      const element = document.createElement('div');
      element.setAttribute('role', notice.kind === 'error' ? 'alert' : 'status');
      element.className = `${noticeClasses.notice} ${noticeKindStyles[notice.kind]}`;
      const message = document.createElement('span');
      message.className = noticeClasses.message;
      message.textContent = notice.message;
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.setAttribute('aria-label', '关闭通知');
      dismiss.className = noticeClasses.dismiss;
      dismiss.textContent = '✕';
      dismiss.addEventListener('click', () => dismissNotice(notice.id));
      element.append(message, dismiss);
      container.append(element);
      elements.set(notice.id, element);
    }
  });
}
