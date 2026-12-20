// Vike's automatic prerendering runs under the Vite CLI, while vp
// build uses the JavaScript API.
// Explicitly prerender through the API to emit the SSG HTML.
import { prerender } from "vike/api";

await prerender();
