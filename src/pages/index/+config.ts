import type { Config } from 'vike/types';

export default {
  clientHooks: false,
  client: 'import:./portal-client.ts:default',
  title: 'OpenST | Portal',
  viewport: null,
} satisfies Config;
