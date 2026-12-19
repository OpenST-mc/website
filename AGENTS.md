# Agent Skills

This project uses skills installed under `.agents/skills/` (or a compatible path).

## Core Rules

- If a task matches a skill, invoke it with the `skill` tool before acting.
- Skills are located in `.agents/skills/<skill-name>/SKILL.md`.
- Follow the skill workflow strictly; do not partially apply it.
- Never skip required steps such as spec, plan, or test when a skill demands them.

## Intent -> Skill Mapping

Map the user's intent to the matching skill automatically:

- Feature / new functionality -> `spec-driven-development`, then `incremental-implementation` and `test-driven-development`
- Planning / breakdown -> `planning-and-task-breakdown`
- Bug / failure / unexpected behavior -> `debugging-and-error-recovery`
- Code review -> `code-review-and-quality`
- Refactoring / simplification -> `code-simplification`
- API or interface design -> `api-and-interface-design`
- UI work -> `frontend-ui-engineering`

## Execution Model

## Code Style

For ts/tsx

1. Use lowerCamelCase; preserve the original formatting for external data fields (e.g., `sub_id`, NBT, OAuth).
2. Use `//` for standard comments; use JSDoc (`/** */`) for exported APIs.
3. Emojis are prohibited, with the sole exception of default text for input fields (`DEFAULT_DESC`).
4. Formatting is standardized via `Oxfmt` (configured in `vite.config.ts`): 120-character line limit, 70-character limit for comments (excluding unbreakable strings/URLs), and a maximum of 800 lines per file including comments and blank lines. Compliance is enforced via `format:check`, `lint` (including `check:style`), and `check:emoji`.
5. React components, classes and types use PascalCase. Keep external protocol fields and imported or ambient vendor names unchanged. `DEFAULT_DESC` retains its name for the input-default emoji exception.
6. JSX comments and compiler annotations retain their required block syntax. Exported declarations require nonempty JSDoc; overloads may share one documented signature, and re-exports use their original declaration's documentation.

For every request:

1. Determine if any skill applies (even a small chance).
2. Load the skill with `skill({ name: "<skill-name>" })`.
3. Follow the skill workflow exactly.
4. Only proceed to implementation once required steps are complete.

- Never bypass types with `as any`, `@ts-ignore`, or `@ts-expect-error`; fix root types.

All languages:

- Comments must explain intent, not restate code.
- Use the language's conventional comment syntax.
- Keep files at or below 800 lines; split by module when larger.
- Write comments and identifiers in English; preserve localized user-facing text and external data.
- Do not use emojis unless explicitly permitted.

## Quality Gates

- Never weaken existing quality gates.
- Never manually edit generated artifacts.
- Run applicable checks before declaring completion.
- Report failed or skipped checks explicitly.
- Never deploy or perform destructive operations without explicit user approval.

## Run Server

```bash
pnpm run dev
pnpm run build
pnpm run preview
pnpm run worker:dev
pnpm run worker:check
pnpm run worker:deploy
pnpm run doctor
```
