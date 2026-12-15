# Review instructions

FiveM Portal Push: an Electron + TypeScript desktop app that uploads FiveM resources to the Cfx.re portal, commits to GitHub, posts update notes, and serves an MCP server on 127.0.0.1. What it uploads reaches paying customers, so a wrong file in a zip is a leak. Public repository, MIT + Commons Clause.

## What Important means here

- Important: a file that must stay private reaching an upload (source of an encrypted script, a secret, `server.cfg`), a push or post the user did not ask for, a secret stored or logged in clear text, the MCP server reachable without its token, a crash during an upload, or a broken rule from "Always check".
- Everything else is a Nit at most. Report at most five Nits per review.
- A behaviour claim needs a `file:line` in the source, not an inference from a name.

## Always check

- MCP HTTP server (`src/main/mcp/http.ts`): listens on `127.0.0.1` only, accepts only a `127.0.0.1` / `localhost` Host on its port, refuses any request with an `Origin` header, compares the Bearer token with `timingSafeEqual`.
- Secrets go through `safeStorage` (`src/main/secrets.ts`); when encryption is unavailable nothing is saved. No secret in a log, an error message or the settings sync.
- Zips: every text file is scanned for keys and webhooks before upload; a `.tlua` never goes into a zip where its built `.lua` is encrypted; the zip is written only after every check passed.
- Update API (`docs/update-api.md`): called only after the portal version is live; https only (localhost and 127.0.0.1 allowed); the key compared in constant time; no request accepted when no key is configured.
- Fixes go into the code path that owns the behaviour. Report as Important a fix that only hides the symptom: a new timer, retry loop or delay sized to win a race, a flag that undoes another handler, a `catch` that swallows why a value is wrong. Name the function that owns the real fix.

## Do not report

- Images and build output: `build/icon.*`, `docs/*.gif`, `docs/*.png`, `extension/icons/`, `dist/`, `out/`, `package-lock.json`.
- Style, naming and comments.
