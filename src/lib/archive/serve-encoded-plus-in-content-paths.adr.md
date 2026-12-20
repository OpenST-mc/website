# 內容網址的加號使用百分比編碼

Date: 2026-12-20
Source: agent

## Need

含半形 `+` 的 `/content/` 路徑須在 Vercel 和本機預覽可用。

## Tried

- Vercel production（2026-12-19，回報）：同一圖檔的 `+` 回傳 404，`%2B` 回傳 200。
- Vite Plus 1.10.0 預覽：同一圖檔和投影檔的 `+` 回傳 200，`%2B` 回傳 404。

## Decision

一律產生 `%2B`，只在本機靜態伺服器查找 `/content/` 檔案前轉回 `+`。

## Revisit when

本機靜態伺服器可直接查找使用 `%2B` 的路徑。
