// Archive CI generates the corresponding image sizes and filenames.
/** Image variants emitted by archive CI for cards and details. */
export const archiveImages = {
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
