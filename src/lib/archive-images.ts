// 尺寸和文件名由 archive/scripts/build.js 生成。
export const ARCHIVE_IMAGES = {
  detail: {
    small: "display-640",
    large: "display-1000",
    media: "(max-width: 1200px) and (max-resolution: 1dppx)",
  },
  card: {
    small: "thumb-320",
    large: "thumb-480",
    media: "(max-width: 1600px) and (max-resolution: 1dppx)",
  },
} as const;
