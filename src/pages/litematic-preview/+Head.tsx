// Preserve the preview page's legacy styles and script metadata.
/** Load the preview page's stylesheet and imperative client entry. */
export default function PreviewHead() {
  return (
    <>
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1.0" />
      <script src="/vendor/insights.bundle.js" defer></script>
    </>
  );
}
