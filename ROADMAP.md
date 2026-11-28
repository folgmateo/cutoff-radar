# Roadmap

Ideas for cutoff-radar, most useful first. Nothing here is promised; open an issue to discuss one before starting a large change.

## Good first issues

### 1. Read pnpm lockfiles from pnpm 7 and older

**Why:** pnpm 7 and older write `lockfileVersion: 5.x`. That format has no per-importer `specifier:` lines, so the current parser finds no versions. Those projects fall back to the `package.json` range, which can point at a different version than the one installed.

**Where:** `src/lockfiles.js`, the pnpm branch of `npmLocked()`. Its regex expects the pnpm 9 layout. Add a v5 branch (or a looser regex) and a fixture next to the existing pnpm test in `test/cutoff-radar.test.js`.

### 2. Retry rate-limited registry requests (HTTP 429)

**Why:** A large project can hit the npm or PyPI rate limit. Right now only 5xx responses are retried, so a 429 becomes an error for that package and the report is incomplete.

**Where:** `getWithRetry()` in `src/registry.js`. Retry on `429` too, and honor the `Retry-After` header when it is a number of seconds. Test it by teaching the fake server in `test/helpers.js` to return a 429 once, then the normal response.

### 3. Say where an invalid cutoff came from

**Why:** `MODEL_CUTOFF=soon cutoff-radar` prints `Invalid cutoff "soon"`, which doesn't say that the bad value came from the environment variable.

**Where:** `bin/cutoff-radar.js`, where `cutoff` is resolved from `--cutoff`, `MODEL_CUTOFF` or the default, and then passed to `parseCutoff()`. Track the source and include it in the error. Add a CLI test next to the existing "bad input" test.

## Next ideas

- Cargo (`Cargo.lock`, crates.io) and Go modules (`go.sum`, proxy.golang.org) as new ecosystems
- An opt-in `--transitive` flag for indirect dependencies, which is noisy and is off by default
- A GitHub Action that comments on pull requests that add a NEW API package
- An ignore list for packages the team has already reviewed
