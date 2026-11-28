# Contributing to cutoff-radar

Thanks for helping! Bug reports, fixes, new lockfile formats and docs are all welcome. For larger changes, open an issue first so we can agree on the approach. The [ROADMAP](ROADMAP.md) lists good first issues.

## Setup

Requires Node.js 22+. There are no runtime dependencies, and please keep it that way: don't add one without discussing it first.

```bash
git clone https://github.com/folgmateo/cutoff-radar
cd cutoff-radar
npm test
```

The tests use `node:test` and a fake npm/PyPI server (`test/helpers.js`), so they run without network access.

## Where things live

| Path | What it does |
| --- | --- |
| `bin/cutoff-radar.js` | The CLI: flags, exit codes, output selection |
| `src/lockfiles.js` | Reads dependencies and locked versions (npm, pnpm, yarn, Python) |
| `src/registry.js` | Fetches release dates from npm and PyPI, with the 12 h cache |
| `src/analyze.js` | Classifies each dependency against the cutoff (`new-api`, `new-release`, `known`) |
| `src/format.js` | Text and markdown output |
| `src/version.js` | Version parsing (semver and PEP 440) |
| `skills/cutoff-radar/SKILL.md` | The agent skill; its rules must match the CLI's statuses |

## Guidelines

- **Tests for behavior changes.** Every bug fix gets a test that fails without the fix. New parsing rules need a fixture in the test file.
- **Public output is an interface.** The `--json` shape, the status names and the exit codes are used by scripts and CI. Changing them needs a discussion and a note in the README.
- **Keep the status table in sync.** If you change what a status means, update the README table and `skills/cutoff-radar/SKILL.md`.
- **Small pull requests.** One fix or feature per PR, with a short description of what changed and why.

## Pull requests

1. Fork and branch from `main`.
2. Run `npm test` on Node 22 or newer.
3. Open a PR and fill in the template. CI runs the tests on Node 22, 24 and 26, and lints the skill.

## Reporting bugs

Use the bug report template. Include the command you ran, the cutoff, the output, and the lockfile type. A minimal `package.json` or `requirements.txt` that reproduces the problem is ideal.

---

## Español

¡Gracias por ayudar! Son bienvenidos los reportes de errores, las correcciones, los formatos de lockfile nuevos y la documentación. Para cambios grandes, abrí primero un issue para acordar el enfoque. El [ROADMAP](ROADMAP.md) tiene ideas para empezar.

- **Requisitos:** Node.js 22+. No tiene dependencias de ejecución; no agregues ninguna sin discutirlo antes.
- **Tests:** `npm test`. Usan `node:test` y un servidor falso de npm y PyPI, así que no necesitan red.
- **Correcciones:** cada corrección de un error necesita un test que falle sin el cambio.
- **Salida pública:** el formato de `--json`, los nombres de estado y los códigos de salida son una interfaz. Cambiarlos requiere discusión.
- **Pull requests:** un cambio por PR, con una descripción de qué cambió y por qué. CI corre los tests en Node 22, 24 y 26.
