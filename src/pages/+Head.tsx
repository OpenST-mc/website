// Share referrer and favicon metadata; pages add their own SEO.
// Vike renders this cumulative head together with the page head.
/** Set shared referrer and favicon metadata for all pages. */
export default function GlobalHead() {
  return (
    <>
      <meta name="referrer" content="no-referrer" />
      <link rel="icon" href="/images/favicon.png" sizes="any" />
      <link rel="icon" type="image/png" sizes="48x48" href="/images/favicon-2.png" />
      <link rel="icon" type="image/png" sizes="64x64" href="/images/favicon-2.png" />
      <link rel="icon" type="image/png" sizes="96x96" href="/images/favicon-2.png" />
      <link rel="icon" type="image/png" sizes="128x128" href="/images/favicon-2.png" />
      <link rel="icon" type="image/png" sizes="196x196" href="/images/favicon-2.png" />
      <link rel="apple-touch-icon" href="/images/favicon.png" sizes="any" />
    </>
  );
}
