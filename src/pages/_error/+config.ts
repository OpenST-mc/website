import type { Config } from 'vike/types';

export default {
  clientHooks: false,
  client: 'import:./error-client.ts:default',
  title: 'OpenST | 定位失败',
} satisfies Config;
