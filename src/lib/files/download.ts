/** Release a download blob after the browser consumes its click. */
export async function downloadFile(blob: Blob, name: string, delayMs = 0): Promise<void> {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  try {
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    await new Promise<void>((resolve) => window.setTimeout(resolve, delayMs));
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
}
