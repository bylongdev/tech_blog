# Required-body Ingestion Verification

Date: 2026-12-08. Branch: `codex/001-required-body`. These results cover revision T014–T021; original T001–T013 results remain historical.

## Environment and commands

- Dedicated PostgreSQL 17 and Redis 7 containers on loopback ports 55473/56383, using only synthetic credentials/data. No existing application database was migrated or reset.
- `pnpm install --offline --frozen-lockfile --ignore-scripts --store-dir D:/.pnpm-store --config.confirmModulesPurge=false --filter @techblog/database...` linked the shared workspace dependency. The package manager verified all 862 lockfile entries against its supply-chain policies. System CA trust resolved the initial local TLS issue; TLS/policy validation remained enabled.
- `pnpm db:generate` passed with Prisma 7.8.0.
- `pnpm exec tsc --noEmit --ignoreConfig --module nodenext --moduleResolution nodenext --target esnext --types node --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes --skipLibCheck apps/workers/index.ts` passed.
- `pnpm be:typecheck` passed.
- `pnpm --filter @techblog/database prisma migrate deploy` passed the complete 21-migration chain on the fresh disposable database.
- Temporary, ignored harnesses ran with `node --import ./node_modules/tsx/dist/loader.mjs node_modules/.cache/body-verification/ingestion.ts` and `node node_modules/.cache/body-verification/upgrade.mjs`. Harnesses are local verification tools, not a new committed framework/package command.

## Acceptance evidence

All 12 ingestion harness groups passed against actual disposable PostgreSQL/Redis with no OpenAI calls:

| Coverage | Observed result |
| --- | --- |
| Normalization | Comments/script/style removed; word boundaries and comparison text preserved; named/numeric/nonbreaking-space entities decoded once; encoded literal code retained. Stored text validation does not decode again. |
| Navigation policy | All four phrases and every supported separator/case/repeated-phrase variant reject. One-word substantive and mixed article/navigation text remain valid; unsupported whole-field patterns are not accidentally matched. |
| RSS provenance | Native encoded body is tagged; a description-only entry has generic parser content but no body marker and is rejected. |
| Atom provenance | Native content is tagged and accepted; summary-only entries are rejected. |
| Entry rejection | Missing/unverified/empty/navigation-only bodies fail shared/persistence validation. Invalid normalized feed entries do not enter raw storage; direct invalid persistence creates no raw/candidate/queue work. Persistence rejection retains the original feed position. |
| First-20 window | Twenty invalid entries consume the window; a valid entry at position 21 is not admitted. |
| Identity and attribution | Repeat GUID/URL and both GUID transition directions leave stored rows unchanged. Another source may retain the same publisher URL. Stored body/source marker match the genuine input. |
| AI modes | AI-off stores accepted raw rows without candidates; AI-on queues only an accepted committed row once using the existing candidate job identity. No model consumer was invoked. |
| Logging and isolation | A valid source succeeds, an all-rejected nonempty source is PARTIAL with zero stored count, an empty feed is SUCCESS, and a failing source is FAILED. Disabled RSS/HTML endpoints receive no request. |
| Log-write failure | Injected FetchLog start failure is reported through operator context while the valid article still persists; no publisher body appears in the failure diagnostic. |

## Migration upgrade

The upgrade harness deployed the original 20-migration history to a second empty disposable database, seeded synthetic historical rows (including null/nonempty content and a related candidate), then deployed the new migration. IDs, links, content, relationships, candidate summary, and original states were preserved; every historical bodySource remained null. No guessed backfill or deletion occurred.

## Scope and readiness

The body-required ingestion invariant is implemented and its targeted acceptance checks passed. Original scheduling behavior was not modified; its historical scheduling evidence remains applicable. This is scoped verification of admission/data/logging behavior, not certification of the entire application's CIA posture or AI summary display approval. Feature 003 can now use the new body provenance and shared policy after this revision baseline is integrated.
