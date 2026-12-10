# 浏览器别名统一从项目根目录解析 Preact

Date: 2026-12-10
Source: agent

## Need

Vike 客户端和页面组件必须共用同一个 Preact 运行时。

## Tried

- pnpm 11 + Vite 7 按导入方解析别名，产物混入 Auth.js 间接依赖的 Preact 10.24.3：浏览器执行了 `hydrateRoot`，但是 Preact 10 忽略 Preact 11 JSX 节点，页面无交互。

## Decision

浏览器别名从项目根目录解析到直接依赖的 Preact 11。

## Revisit when

移除 React 兼容别名，或所有依赖改用同一版本的 Preact。
