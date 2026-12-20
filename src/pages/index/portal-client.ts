import { logConsoleWarning } from '../../lib/feedback/console-warning';

const bypassLogs = ['SPOOFING_IP...', 'DECRYPTING_V_FILES...', 'BYPASSING_GATE...', 'ACCESS_GRANTED'];
const template = document.querySelector<HTMLTemplateElement>('#credits-transition')!;
let count = 0;
let lastClick = 0;

function showTransition(): void {
  const overlay = template.content.cloneNode(true) as DocumentFragment;
  const status = overlay.querySelector('[data-bypass-status]')!;
  let step = 0;
  status.textContent = `STATUS: ${bypassLogs[step]}`;
  template.after(overlay);
  window.scrollTo(0, 0);
  document.documentElement.style.overflow = 'hidden';
  const timer = window.setInterval(() => {
    step += 1;
    if (step === bypassLogs.length) {
      window.clearInterval(timer);
      window.location.assign('/profile/april/december');
      return;
    }
    status.textContent = `STATUS: ${bypassLogs[step]}`;
  }, 600);
}

for (const trigger of document.querySelectorAll<HTMLElement>('[data-credits-trigger]')) {
  trigger.addEventListener('click', () => {
    const now = Date.now();
    if (now - lastClick > 800) count = 0;
    count += 1;
    lastClick = now;
    trigger.style.filter = 'brightness(2)';
    trigger.style.transition = 'filter 0.1s';
    window.setTimeout(() => {
      trigger.style.filter = 'brightness(1)';
    }, 100);
    if (count === 5) showTransition();
  });
}

logConsoleWarning();
