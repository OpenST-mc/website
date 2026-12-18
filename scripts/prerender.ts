// Vike 的自动预渲染只在 Vite CLI 下触发；vite-plus 的 vp build 走 Vite JS API，
// 因此显式调用 API 生成 dist/client 的 SSG HTML。
import { prerender } from 'vike/api';

await prerender();
