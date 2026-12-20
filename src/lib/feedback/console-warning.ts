/** Warn users about running untrusted scripts in their session. */
export function logConsoleWarning(): void {
  console.log(
    '%c如果你并非网页开发人员，请勿在控制台内输入任何人传给你的脚本！\n' +
      '%c在控制台输入脚本可能会让攻击者利用你已登录的会话，以你的身份执行操作或篡改数据。',
    'color: #333; font-size: 16px; font-weight: bold;',
    'color: red; font-size: 14px;',
  );
}
