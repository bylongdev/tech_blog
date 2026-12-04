# Repository Instructions

## Project Overview

This repository is a TypeScript monorepo for a technology blog and its content-processing pipeline.

- Use pnpm workspaces under `apps/*` and `packages/*`.
- Use Node.js ESM with `moduleResolution: nodenext`.
- Use Prisma with PostgreSQL for persistence.
- Use BullMQ with Redis for asynchronous queue processing.
- Reuse the project's existing AI providers and clients. Do not introduce another AI SDK unless the task requires it.
- Use Docker Compose for local infrastructure.

## Working Principles

- Make the smallest change that fully addresses the request.
- Before editing, read the affected module and the closest comparable implementation in the same package. Use the existing codebase as the style reference and apply the rules in this file when patterns differ.
- Reuse existing services, utilities, and types that already own the behavior.
- Prefer modifying existing code over rewriting it.
- Apply these conventions to related code in the function being changed. Preserve its behavior outside the requested change.
- Avoid unrelated refactors, unnecessary renames, and public API changes unless requested.
- Suggest alternatives when they make the code easier to read, change, or test. Explain the concrete benefit and discuss changes to shared conventions before applying them broadly.
- Preserve clear package boundaries and avoid unnecessary cross-package coupling.
- Do not edit generated Prisma client code under `packages/database/generated`.
- Do not rewrite migration history unless the task explicitly requires it.
- Preserve unrelated user changes in the working tree.

## Architecture

- Put shared contracts and DTOs in `packages/shared`.
- Keep database access and Prisma integration in `packages/database`.
- Access Prisma through the shared `prisma` client.
- Do not duplicate inline database logic when an existing service layer owns that behavior.
- Keep queue producers, job orchestration, and workers separated by responsibility.
- Handle deduplication and idempotency in persistence flows, such as unique links and slug-based upserts.

## Code Organization and Object-Oriented Design

- Organize files around a single responsibility. Keep related methods and helpers together and split a file when it takes on a distinct responsibility.
- Prefer focused classes for services that own a workflow, state, or dependencies. Use standalone functions for small stateless operations such as parsing or field mapping.
- Expose the operations callers need and keep internal state and implementation details private. Pass collaborators through the constructor, following the package's existing wiring conventions.
- Prefer composition when combining behaviors. Use inheritance when the subclass can fulfill the same contract as the base class.
- Extract a helper or service when the logic has a distinct responsibility or multiple callers need it.
- Group related fixed values near the top of the module that owns them. Keep settings shared across modules in the existing configuration layer and declare temporary variables close to their use.

## External Integrations

- Put non-AI external calls in `clients/`. Clients own provider requests, authentication, and response handling. Services call clients and own application decisions.
- Keep AI integrations, including model-specific clients, in `agents/`. Agents assemble inputs, call models through the existing client, and validate the responses they return to callers.
- Store prompt text and templates in dedicated files under `agents/prompts/`, separate from model invocation and response validation.

## TypeScript and Naming

- Follow the existing strict TypeScript style with `async`/`await` and semicolons.
- Include the `.js` extension in local ESM import paths.
- Prefer guard clauses for invalid input and exit conditions. Use an early `throw` or `return` and keep the normal path at the main indentation level where practical.
- Keep mappings between DTOs, domain values, and Prisma models explicit.
- Use `kebab-case` file names.
- Use role-based suffixes such as `*.service.ts`, `*.job.ts`, `*.worker.ts`, `*.source.ts`, `*.client.ts`, and `*.agent.ts`.
- Use `PascalCase` for classes, interfaces, and type aliases.
- Use `camelCase` for variables, functions, methods, and properties. Use meaningful abbreviations for temporary variables in a small, clear scope, such as `fName` and `lName`. Spell out the name when that makes the code clearer.
- Use `UPPER_SNAKE_CASE` for fixed constants such as `MAX_RETRY_ATTEMPTS`. Use `camelCase` for ordinary local variables declared with `const`.
- Give DTOs explicit names, such as `CreateRawArticleDto` and `FetchLogDto`.

## Configuration, Errors, and Cleanup

- Read secrets and environment-specific configuration from environment variables only.
- Validate required environment variables early and fail with explicit errors.
- Throw explicit errors for invalid input or configuration.
- Catch errors only to add context, update state, or recover safely; otherwise let them propagate.
- Do not return success-shaped defaults that conceal failures.
- Preserve failure visibility across fetching, persistence, embedding, grouping, and queue stages.
- Close queue, database, and other long-running connections in `finally` blocks when appropriate.
- Log useful operational context such as source names, candidate or article IDs, and job purpose.

## Security

- Never commit secrets, API keys, credentials, or `.env` contents.
- Keep personal data, private source material, and production logs or database exports out of commits. Use synthetic or redacted fixtures.
- Review staged changes before committing. Every commit must pass the repository's Gitleaks pre-commit hook. Resolve findings before retrying the commit.
- Treat remote content as untrusted input and clean or sanitize it before downstream AI processing or persistence.
- Scope dependency and API access to the least data and permissions required.
- Do not hardcode environment-specific URLs, credentials, or tokens.

## Validation and Testing

- Define acceptance scenarios in the feature spec. When new or updated automated tests are needed, track them as a separate task under the same spec and keep test changes independently reviewable. Run the relevant checks before marking the feature complete.
- Match the validation effort to the risk and scope of the change.
- The repository does not currently have a mature root test suite; do not add a new test framework for a small change.
- Use existing package checks and documented workflows where relevant.
- Run backend type checking with `pnpm be:typecheck` for backend changes.
- Run frontend linting or builds with the existing frontend scripts for frontend changes.
- For worker behavior, use the relevant worker commands documented in `README.md` when dependencies are available.
- For database changes, verify that the Prisma schema and migrations are coherent and that client generation succeeds.
- Add targeted tests only where the affected package already has suitable test infrastructure, unless the task explicitly requests new infrastructure.

## Documentation

- Start each source file with a short comment describing its main responsibility.
- Add a short JSDoc block to each function and class method. Describe its purpose, use `@param` to document each argument, and use `@returns` to describe what the function returns. Declare parameter and return types explicitly in the TypeScript signature. Document side effects or thrown errors when callers need to know about them.
- Use inline comments near non-obvious values and complex logic to explain why the value or approach is needed.
- Update `README.md` when a change affects setup, environment variables, worker flows, or run commands.
- Document new queues, jobs, and services with a concise description of their purpose and execution expectations.
- Limit changes to user-facing documentation to changes in behavior, setup, or public APIs.

## Common Commands

- Install dependencies: `pnpm install`
- Start the backend: `pnpm be:dev`
- Type-check the backend: `pnpm be:typecheck`
- Start the frontend: `pnpm fe:dev`
- Start the worker: `pnpm wk:dev`
- Listen to worker queues: `pnpm wk:queue:listen`
- Register worker sources: `pnpm wk:source:register`
- Open Prisma Studio: `pnpm db:studio`
- Generate the Prisma client: `pnpm db:generate`
- Create or apply a development migration: `pnpm db:migrate`

