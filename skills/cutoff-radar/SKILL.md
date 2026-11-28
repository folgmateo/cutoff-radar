---
name: cutoff-radar
description: Use at the start of coding work in an npm or Python project, before adding or upgrading a dependency, and whenever code that uses a library fails with "is not a function", "has no attribute", "unexpected keyword", or a type error that suggests the API changed. Finds which installed packages are newer than your training data, so you read their real docs instead of guessing from memory.
license: MIT
metadata:
  author: folgmateo
  version: "1.0.0"
---

# Cutoff radar

Your knowledge of libraries stops at your training cutoff. Packages keep shipping: a project may use `zod@4`, `openai@3` or `pytest@9` while you only remember the previous major. Writing code from memory then produces calls that look right and fail. This skill finds those packages first.

## 1. Scan the project

Use your own training cutoff (year and month). If you are not sure, take the most recent month you are confident about.

```bash
npx -y github:folgmateo/cutoff-radar --cutoff YYYY-MM
```

Run it in the project root (or pass the directory). It reads `package.json` with `package-lock.json` / `pnpm-lock.yaml` / `yarn.lock` / `node_modules`, and `requirements*.txt` / `pyproject.toml` with `uv.lock` / `poetry.lock` / `pdm.lock`. It needs network access to the npm registry and PyPI.

Statuses:

- **NEW API**: the installed major version (or 0.x minor) was first released after your cutoff. You have never seen this API.
- **NEWER**: same major you know, but this release is newer. Core API is familiar; recent additions and deprecations may be missing.
- **known**: released before your cutoff.

## 2. Before writing code with a NEW API package

Do not write it from memory. In this order:

1. Read the installed package itself: `node_modules/<pkg>/package.json` (`exports`, `types`), its `README.md`/`CHANGELOG.md`, and the `.d.ts` files for the functions you need. For Python: the package in `site-packages`, its docstrings and `py.typed` stubs (`python -c "import pkg, inspect; print(inspect.signature(pkg.func))"`).
2. Read the migration guide / changelog linked in the report (`--markdown` prints the links).
3. If you have a docs tool (Context7, web fetch), use it for that exact version.
4. Write a tiny check (type-check, a one-line script or a test) that proves the call works before building on it.

For NEWER packages, do the same when you use a feature you are not sure existed in the version you remember, or when you hit an error.

## 3. Share it with the next session

Offer to save the result so future sessions (and other agents) see it:

```bash
npx -y github:folgmateo/cutoff-radar --cutoff YYYY-MM --markdown >> AGENTS.md
```

(or `CLAUDE.md`, or a file in `.cursor/rules/`). Ask the user before editing these files.

## Notes

- Without a lockfile, a `^`/`~` range is checked at the newest release it allows, which is what a fresh install gets.
- 0.x packages count each minor as a new API line, as semver says breaking changes may land there.
- Use `--no-dev` to skip dev tools, `--all` to see every dependency, `--json` for scripts.
