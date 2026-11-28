#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { radar, defaultCutoff, parseCutoff } from "../src/analyze.js";
import { toText, toMarkdown } from "../src/format.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const HELP = `cutoff-radar v${pkg.version}
Find the dependencies your AI coding agent has never seen: packages whose installed
version (or whole major version) was released after the model's training cutoff.

Usage:
  cutoff-radar [dir] --cutoff 2025-03

Options:
  --cutoff <YYYY-MM>   The model's knowledge cutoff (or env MODEL_CUTOFF).
                       Default: 12 months ago (${defaultCutoff()}).
  --no-dev             Skip devDependencies / dev requirement files
  --all                Also list dependencies the model should already know
  --markdown           Markdown block for AGENTS.md / CLAUDE.md / the agent
  --json               Machine-readable output
  --fail-on <level>    new-api | new-release | never (default)
  --no-cache           Don't use the 12h registry cache (~/.cache/cutoff-radar)
  --npm-registry <url> --pypi <url>   Use another registry / mirror
  -h, --help  -v, --version

Reads package.json + package-lock.json / pnpm-lock.yaml / yarn.lock / node_modules,
and requirements*.txt / pyproject.toml + uv.lock / poetry.lock / pdm.lock.`;

let o;
try {
  ({ values: o, positionals: o._ } = parseArgs({
    allowPositionals: true,
    options: {
      cutoff: { type: "string" }, dev: { type: "boolean", default: true }, "no-dev": { type: "boolean" }, all: { type: "boolean" },
      markdown: { type: "boolean" }, json: { type: "boolean" }, "fail-on": { type: "string", default: "never" },
      cache: { type: "boolean", default: true }, "no-cache": { type: "boolean" },
      "npm-registry": { type: "string" }, pypi: { type: "string" }, help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" },
    },
  }));
} catch (e) { console.error(`${e.message}\n\n${HELP}`); process.exit(2); }
if (o.help) { console.log(HELP); process.exit(0); }
if (o.version) { console.log(pkg.version); process.exit(0); }

const root = resolve(o._[0] || ".");
const cutoff = o.cutoff || process.env.MODEL_CUTOFF || defaultCutoff();
try { parseCutoff(cutoff); } catch (e) { console.error(e.message); process.exit(2); }
if (!["new-api", "new-release", "never"].includes(o["fail-on"])) { console.error(`--fail-on must be new-api, new-release or never`); process.exit(2); }
if (!existsSync(root)) { console.error(`No such directory: ${root}`); process.exit(2); }

const opts = { cutoff, dev: !o["no-dev"], cache: !o["no-cache"] };
if (o["npm-registry"]) opts.npmRegistry = o["npm-registry"];
if (o.pypi) opts.pypi = o.pypi;
let report;
try { report = await radar(root, opts); }
catch (e) { console.error(`error: ${e.message}`); process.exit(2); } // e.g. malformed package.json or lockfile
if (!report.dependencies.length && !o.json) {
  console.error(`No npm or Python dependencies found in ${root}`);
  process.exit(0);
}
if (!o.cutoff && !process.env.MODEL_CUTOFF && !o.json) console.error(`(no --cutoff given, assuming ${cutoff}; pass your model's real cutoff for accurate results)`);
console.log(o.json ? JSON.stringify(report, null, 2) : o.markdown ? toMarkdown(report) : toText(report, { all: o.all }));
for (const e of report.errors) console.error(`warning: could not look up ${e.ecosystem}:${e.name}: ${e.error}`);
const s = report.summary;
const fail = o["fail-on"] === "new-api" ? s.newApi > 0 : o["fail-on"] === "new-release" ? s.newApi + s.newRelease > 0 : false;
process.exitCode = fail ? 1 : 0; // not process.exit(): it can cut off piped stdout
