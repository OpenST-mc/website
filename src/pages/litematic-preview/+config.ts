import type { Config } from 'vike/types';

export default {
  clientHooks: false,
  client: 'import:../../features/litematic-preview/preview-client.ts:default',
  title: 'OpenST | Litematic Viewer',
  description: '在浏览器中 3D 预览 Litematica 投影文件，查看结构、材料清单与逐层切片。',
  viewport: null,
} satisfies Config;
