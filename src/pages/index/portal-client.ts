const bypassLogs = [
  "SPOOFING_IP...",
  "DECRYPTING_V_FILES...",
  "BYPASSING_GATE...",
  "ACCESS_GRANTED",
];
const template = document.querySelector<HTMLTemplateElement>("#credits-transition")!;
let count = 0;
let lastClick = 0;

function showTransition(): void {
  const overlay = template.content.cloneNode(true) as DocumentFragment;
  const status = overlay.querySelector("[data-bypass-status]")!;
  let step = 0;
  status.textContent = `STATUS: ${bypassLogs[step]}`;
  template.after(overlay);
  window.scrollTo(0, 0);
  document.documentElement.style.overflow = "hidden";
  const timer = window.setInterval(() => {
    step += 1;
    if (step === bypassLogs.length) {
      window.clearInterval(timer);
      window.location.assign("/profile/april/december");
      return;
    }
    status.textContent = `STATUS: ${bypassLogs[step]}`;
  }, 600);
}

for (const trigger of document.querySelectorAll<HTMLElement>("[data-credits-trigger]")) {
  trigger.addEventListener("click", () => {
    const now = Date.now();
    if (now - lastClick > 800) count = 0;
    count += 1;
    lastClick = now;
    trigger.style.filter = "brightness(2)";
    trigger.style.transition = "filter 0.1s";
    window.setTimeout(() => {
      trigger.style.filter = "brightness(1)";
    }, 100);
    if (count === 5) showTransition();
  });
}

console.log(
  "%c如果你并非网页开发人员，请勿在控制台内输入任何人传给你的脚本！\n%c在控制台输入脚本可能会让攻击者盗取你的 GitHub 访问令牌（Token），从而控制你的仓库或篡改数据。",
  "color: #333; font-size: 16px; font-weight: bold;",
  "color: red; font-size: 14px;",
);
