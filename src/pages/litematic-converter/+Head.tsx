// Load the converter's page-specific styles and scripts
// with the same head metadata as the legacy converter page.
/** Load the converter's page-specific stylesheet and entry point. */
export default function ConverterHead() {
  return (
    <>
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <script src="/vendor/insights.bundle.js" defer></script>
    </>
  );
}
