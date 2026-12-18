# Organize application code by feature

Date: 2026-12-18
Source: user

Business components and hooks previously shared a flat component directory
or lived beside Vike route files. Group related implementation files so
each feature can be maintained together and route ownership stays clear.

## Directory responsibilities

| Directory                            | Responsibility                                                      |
| ------------------------------------ | ------------------------------------------------------------------- |
| `pages/`                             | Vike route entries, configuration, metadata and server data loading |
| `features/archive/`                  | Archive browsing, filters, cards, details and favorites             |
| `features/auth/`                     | Session hooks and sign-in controls                                  |
| `features/submission/`               | Submission forms, validation workflow and previews                  |
| `features/admin/editor/`             | Archive editing and its form model                                  |
| `features/admin/packer/`             | Archive packaging form                                              |
| `features/health/`                   | Service health page and endpoint checks                             |
| `features/litematic-converter/`      | Conversion form and browser entry                                   |
| `features/litematic-preview/engine/` | Three.js renderer, decoding and mesh worker                         |
| `features/litematic-preview/ui/`     | Preview controls, loading and settings                              |
| `features/litematic-preview/lib/`    | Litematic parsing helpers and resource adapters                     |
| `components/feedback/`               | Notices, status panels and error boundaries                         |
| `components/forms/`                  | Shared labeled form controls                                        |
| `components/icons/`                  | Shared icon rendering                                               |
| `components/layout/`                 | Shared navigation and layout                                        |
| `components/markdown/`               | Markdown rendering and previews                                     |
| `components/media/`                  | Shared image interactions                                           |
| `hooks/`                             | Hooks independent of a business feature                             |
| `lib/archive/`                       | Archive metadata, image variants, tags and search                   |
| `lib/auth/`                          | Sessions, permissions, proxy signing and Worker keys                |
| `lib/contracts/`                     | Shared types and runtime data validation                            |
| `lib/feedback/`                      | Notification state, styles and standalone DOM notices               |
| `lib/files/`                         | File validation, packaging and downloads                            |
| `lib/http/`                          | HTTP helpers and same-origin API requests                           |
| `lib/litematic/`                     | NBT encoding and litematic version conversion                       |

Feature roots contain their page implementation, local styles and small
supporting modules. Introduce `components/` and `hooks/` when those roles
need their own files; avoid adding empty directories as placeholders.

## File ownership and imports

- Keep Vike `+` files in `pages/`. Route page entries re-export the feature
  page without adding another component or changing rendering behavior.
- Put feature-specific components and hooks beside their feature. Promote
  code to shared directories when it serves independent features.
- Import the required file directly. Avoid broad barrel exports that can
  couple browser entries to server-only or heavyweight renderer modules.
- Keep feature styles with their feature. Shared Tailwind entry styles
  remain in the repository's `css/` directory, which scans all of `src/`.
- Configure standalone converter and preview clients in their route's
  `+config.ts`; those pages retain their existing static HTML behavior.
- When moving a worker entry, update both `scripts/build-vendor.js` and
  `scripts/build-viewer-wasm.js`. Worker resource URLs remain relative to
  the generated resource bundle rather than the source directory.
- Import shared library files directly from their category. Keep browser
  code separate from server authentication modules when adding imports;
  an authentication barrel would pull both into the same dependency tree.
- Update library consumers outside `src/` too: Vercel routes, Workers,
  build scripts and data importers share modules.
  Preserve extensionless Vercel API imports for Edge deployment.

## Test directories

Tests live under the repository's `test/` directory, grouped by the
behavior they verify rather than the runner or file extension.

| Directory         | Coverage                                                     |
| ----------------- | ------------------------------------------------------------ |
| `test/archive/`   | Archive APIs, importing, images, search, favorites and URLs  |
| `test/auth/`      | Authentication, proxy signatures and upload authorization    |
| `test/contracts/` | Data validation and shared response types                    |
| `test/files/`     | Upload validation, ZIP metadata and object URL cleanup       |
| `test/health/`    | Service health checks                                        |
| `test/http/`      | Fetch handling and upstream error propagation                |
| `test/litematic/` | Conversion, decoding, rendering helpers and material safety  |
| `test/ui/`        | Components, notices, dialogs, accessibility and SSR          |
| `test/tooling/`   | Source guards, build configuration and Edge import rules     |
| `test/workers/`   | Worker routes, review, uploads, edits and permission caching |

When moving a test that uses `import.meta.url`, preserve its resolved
repository root as well as ordinary imports and mock paths.

The Vitest include patterns remain recursive and still collect every
TypeScript test. The existing Node URL suite stays separate and runs with
`node --test test/archive/url.test.js`. Browser end-to-end tests stay in
the repository's `e2e/` directory.

This changes source ownership and imports while preserving route URLs,
public assets, server data loading and existing component behavior.
