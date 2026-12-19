import type { Config } from 'vike/types';

export default {
  clientHooks: false,
  client: 'import:../../features/litematic-converter/converter-client.ts:default',
  title: 'OpenST | Litematica Converter',
  description: '在线转换 Minecraft Litematica 投影文件的数据版本（NBT），支持 1.12 – 1.21。',
  viewport: null,
} satisfies Config;
