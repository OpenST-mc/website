import type { Config } from 'vike/types';

export default {
  clientHooks: false,
  client: 'import:./credits-client.ts:default',
  title: 'OpenST Credits',
  description: 'OpenST 贡献者、维护者与致谢名单。',
  viewport: null,
} satisfies Config;
