# cutoff-radar

[![CI](https://github.com/folgmateo/cutoff-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/folgmateo/cutoff-radar/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Node.js >= 22](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)](package.json)

**Find the dependencies your AI coding agent has never seen.**

Every model stops learning at its training cutoff, but your `node_modules` and `uv.lock` keep moving. When a project uses `zod@4`, `openai@3` or `pytest@9` and the model only remembers the previous major, it confidently writes code against an API that no longer exists. Then it "fixes" the error by guessing again.

`cutoff-radar` compares the exact versions in your lockfile with their release dates on npm and PyPI, and tells you (and your agent) which packages are newer than the model's knowledge.

```text
$ npx -y github:folgmateo/cutoff-radar --cutoff 2025-01   # a React/Express app + a FastAPI service
Model knowledge cutoff: 2025-01

STATUS    PACKAGE           RELEASED    LINE SINCE  ECOSYSTEM
NEW API   fastapi@0.165.0   2026-11-18  2026-11-18  pypi
NEW API   openai@3.60.0     2026-11-26  2026-08-12  pypi
NEW API   pytest@9.2.0      2026-10-27  2025-11-08  pypi
NEW API   zod@4.6.7         2026-10-12  2025-07-09  npm
NEWER     express@5.3.0     2026-10-09  2024-09-10  npm
NEWER     lodash@4.18.1     2026-04-01  2016-01-12  npm
NEWER     pydantic@2.14.4   2026-11-19  2023-06-30  pypi
NEWER     react@19.3.1      2026-10-14  2024-12-05  npm
NEWER     typescript@5.9.3  2025-09-30  2023-03-16  npm
NEWER     vitest@3.2.7      2026-07-06  2025-01-16  npm

10 dependencies: 4 with an API newer than the cutoff, 6 with a newer release, 0 known.
NEW API = the installed major version shipped after the cutoff. Read its docs or types before writing code with it.
```

| Status | Meaning | What the agent should do |
| --- | --- | --- |
| **NEW API** | The installed **major** (or 0.x minor) line first shipped after the cutoff | Never code from memory: read the installed types/README/changelog first |
| **NEWER** | Same major the model knows, newer release | Core API is fine; double-check recent features and deprecations |
| known | Released before the cutoff | Nothing to do |

It pairs well with docs tools like [Context7](https://context7.com): cutoff-radar tells the agent **which** libraries to look up, so it doesn't fetch docs for everything or, worse, for nothing.

## Quickstart

Requires Node.js 22+. There is nothing to install: run it from your project root with your model's training cutoff (`YYYY-MM`).

```bash
# 1. Scan the project
npx -y github:folgmateo/cutoff-radar --cutoff 2025-03

# 2. Optional: save the findings where your agent reads them in every session
npx -y github:folgmateo/cutoff-radar --cutoff 2025-03 --markdown >> AGENTS.md
```

Prefer a local copy? `git clone https://github.com/folgmateo/cutoff-radar && node cutoff-radar/bin/cutoff-radar.js ./my-app --cutoff 2025-03`

## Examples

**An npm app without a lockfile.** `--all` also lists the packages the model already knows.

```text
$ npx -y github:folgmateo/cutoff-radar ./app --cutoff 2025-01 --all
Model knowledge cutoff: 2025-01

STATUS    PACKAGE         RELEASED    LINE SINCE  ECOSYSTEM
NEW API   zod@4.0.0       2025-07-09  2025-07-09  npm
NEWER     express@5.3.0   2026-10-09  2024-09-10  npm
known     lodash@4.17.21  2021-02-20  2016-01-12  npm

No lockfile found for some packages: checked the newest release their package.json range allows.

3 dependencies: 1 with an API newer than the cutoff, 1 with a newer release, 1 known.
NEW API = the installed major version shipped after the cutoff. Read its docs or types before writing code with it.
```

`zod@4` started in July 2025, after this model's cutoff, so the agent should read the package's types before using it. `express` resolved to 5.3.0 because `^5.0.0` picks the newest release of its line when there is no lockfile.

**A Python service.** Pinned versions are checked exactly.

```text
$ npx -y github:folgmateo/cutoff-radar ./api --cutoff 2024-06
Model knowledge cutoff: 2024-06

STATUS    PACKAGE          RELEASED    LINE SINCE  ECOSYSTEM
NEW API   fastapi@0.115.0  2024-09-17  2024-09-17  pypi
NEWER     pydantic@2.9.2   2024-09-17  2023-06-30  pypi

3 dependencies: 1 with an API newer than the cutoff, 1 with a newer release, 1 known.
NEW API = the installed major version shipped after the cutoff. Read its docs or types before writing code with it.
```

`fastapi` is a 0.x line whose first release came after the cutoff, so it is a NEW API. `pydantic` is still major version 2, which the model knows, but this release is newer. `requests` is known, so it is hidden unless you pass `--all`.

**A block for `AGENTS.md`** (`--markdown`):

```text
$ npx -y github:folgmateo/cutoff-radar ./app --cutoff 2025-01 --markdown
## Dependencies newer than the model's knowledge (cutoff 2025-01)

**New major versions.** Your memory of these APIs is likely outdated. Do not write code from memory. Read the installed types/docs or the changelog first.

| Package | Installed | Major line since | Read before coding |
| --- | --- | --- | --- |
| `zod` (npm) | 4.0.0 | 2025-07-09 | [changelog/docs](https://github.com/colinhacks/zod/releases), `node_modules/zod/ (README, CHANGELOG, *.d.ts)` |

**Newer releases of a known major.** The core API is familiar, but features added recently may be missing from memory.

`express@5.3.0` (2026-10-09)

_Generated by [cutoff-radar](https://github.com/folgmateo/cutoff-radar)._
```

## Install & use

Requires Node.js 22+. Zero dependencies. Needs network access to the npm registry and PyPI (responses are cached for 12 h in `~/.cache/cutoff-radar`).

```bash
npx -y github:folgmateo/cutoff-radar --cutoff 2025-03            # current directory
npx -y github:folgmateo/cutoff-radar ./api --cutoff 2025-03 --all
MODEL_CUTOFF=2025-03 npx -y github:folgmateo/cutoff-radar --json
npx -y github:folgmateo/cutoff-radar --cutoff 2025-03 --markdown >> AGENTS.md
```

| Option | |
| --- | --- |
| `--cutoff YYYY-MM[-DD]` | The model's training cutoff (or env `MODEL_CUTOFF`). `YYYY-MM` means the end of that month. Default: 12 months ago. |
| `--all` | Also list packages the model should know |
| `--no-dev` | Skip devDependencies and dev/test requirement files |
| `--markdown` | A block for `AGENTS.md`, `CLAUDE.md` or `.cursor/rules`, with changelog links |
| `--json` | Machine-readable report |
| `--fail-on new-api\|new-release` | Exit 1 when such packages exist (default `never`) |
| `--npm-registry <url>`, `--pypi <url>` | Mirrors / private registries |
| `--no-cache` | Always hit the registries |

**What it reads**

- **npm:** `package.json` + `package-lock.json` (v1–v3), `pnpm-lock.yaml`, `yarn.lock` (classic and berry) or `node_modules`. Without a lockfile, `^`/`~` ranges are checked at the newest release they allow. `file:`, `link:`, `workspace:` and git dependencies are skipped.
- **Python:** `requirements*.txt` (`==` pins), `pyproject.toml` (PEP 621, PEP 735 dependency groups, Poetry) + `uv.lock`, `poetry.lock` or `pdm.lock`.

Only direct dependencies are reported: those are the APIs the code (and the agent) actually calls.

**Which cutoff?** Use the training-data cutoff your model provider publishes for the model you run. Agents usually know their own; the bundled skill asks the agent to pass it.

## Agent Skill

`skills/cutoff-radar/SKILL.md` makes the agent scan the project at the start of the work and before adding or upgrading a dependency, and makes it read the real docs/types of every NEW API package before coding against it.

| Agent | Install |
| --- | --- |
| Any (skills CLI) | `npx skills add folgmateo/cutoff-radar` |
| Claude Code | `cp -r skills/cutoff-radar ~/.claude/skills/` (or `.claude/skills/` in the project) |
| Cursor | `cp -r skills/cutoff-radar .cursor/skills/` |
| Codex / others | Copy `skills/cutoff-radar/` into the agent's skills folder, or put the `--markdown` output in `AGENTS.md` |
| Grok Bot | Send it the repo link and ask it to save the `cutoff-radar` skill |

## Library

```js
import { radar } from "cutoff-radar";
import { toMarkdown } from "cutoff-radar/format";
const report = await radar(".", { cutoff: "2025-03" });
console.log(report.summary, toMarkdown(report));
```

## Development

```bash
npm test   # node:test against a fake npm/PyPI server, no network
```

CI runs the tests on Node 22, 24 and 26, a weekly live check against the real npm registry and PyPI, and lints the skill with [agent-skills-lint](https://github.com/folgmateo/agent-skills-lint).

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Planned work and good first issues are in [ROADMAP.md](ROADMAP.md).

---

## Español

**Descubrí qué dependencias tu agente de IA nunca ha visto.**

Cada modelo deja de aprender en su fecha de corte, pero tus dependencias siguen saliendo. Si el proyecto usa `zod@4`, `openai@3` o `pytest@9` y el modelo solo conoce la versión anterior, escribe código con una API que ya no existe y después "lo arregla" adivinando otra vez.

`cutoff-radar` compara las versiones exactas de tu lockfile con sus fechas de publicación en npm y PyPI, y te dice qué paquetes son más nuevos que el conocimiento del modelo:

- **NEW API**: la versión mayor instalada salió después del corte. El agente no debe escribir de memoria; primero lee los tipos, el README o el changelog.
- **NEWER**: misma versión mayor que conoce, pero una release más nueva. Revisá funciones recientes.

```bash
npx -y github:folgmateo/cutoff-radar --cutoff 2025-03
npx -y github:folgmateo/cutoff-radar --cutoff 2025-03 --markdown >> AGENTS.md
```

Funciona con npm (package-lock, pnpm, yarn, node_modules) y Python (requirements, pyproject, uv.lock, poetry.lock, pdm.lock). Node.js 22+, sin dependencias.

**Skill:** `npx skills add folgmateo/cutoff-radar` (o copiá `skills/cutoff-radar/` a `.cursor/skills/` o `~/.claude/skills/`). Le enseña al agente a revisar el proyecto al empezar y a leer la documentación real de cada paquete "NEW API" antes de programar con él.

**Inicio rápido** (Node.js 22+, sin instalación; ejecutalo desde la raíz del proyecto con el corte de tu modelo, `YYYY-MM`):

```bash
npx -y github:folgmateo/cutoff-radar --cutoff 2025-03
npx -y github:folgmateo/cutoff-radar --cutoff 2025-03 --markdown >> AGENTS.md
```

Ejemplos con salida real y todas las opciones: ver la sección en inglés arriba.

Licencia MIT. Hecho en Guatemala 🇬🇹 por [@folgmateo](https://github.com/folgmateo).
