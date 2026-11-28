import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { radar, parseCutoff, defaultCutoff, classify } from "../src/analyze.js";
import { readDependencies } from "../src/lockfiles.js";
import { fetchMeta } from "../src/registry.js";
import { toMarkdown } from "../src/format.js";
import { line, parse } from "../src/version.js";
import { project, fakeRegistry } from "./helpers.js";

const BIN = fileURLToPath(new URL("../bin/cutoff-radar.js", import.meta.url));
let reg;
before(async () => {
  reg = await fakeRegistry({
    npm: {
      zod: { "3.22.0": "2023-08-01", "3.24.0": "2024-12-01", "4.0.0-beta.1": "2025-04-01", "4.0.0": "2025-07-09", "4.1.0": "2025-09-01" },
      express: { "4.21.0": "2024-09-10", "5.0.0": "2024-09-10", "5.1.0": "2025-03-31" },
      lodash: { "4.17.21": "2021-02-20" },
      "@scope/ui": { "0.9.0": "2024-01-01", "0.10.0": "2025-06-01" },
    },
    pypi: {
      pydantic: { "1.10.0": "2022-08-30", "2.0": "2023-06-30", "2.9.2": "2024-09-17", "2.11.0": "2025-03-27" },
      "fast-thing": { "0.1.0": "2024-01-01", "0.2.0": "2025-05-01" },
      requests: { "2.32.3": "2024-05-29" },
    },
  });
});
after(() => reg.close());
const opts = (cutoff) => ({ cutoff, cache: false, npmRegistry: reg.npmRegistry, pypi: reg.pypi });

test("version lines: major, or 0.x minor", () => {
  assert.equal(line("4.1.0"), "4");
  assert.equal(line("0.10.3"), "0.10");
  assert.equal(line("2.0"), "2");
  assert.equal(parse("4.0.0-beta.1").pre, true);
  assert.equal(parse("2.0rc1").pre, true);
  assert.equal(parse("1.0.post1").pre, false);
});

test("cutoff parsing", () => {
  assert.equal(parseCutoff("2025-02").toISOString(), "2025-02-28T23:59:59.000Z");
  assert.equal(parseCutoff("2025-02-10").toISOString(), "2025-02-10T23:59:59.000Z");
  assert.throws(() => parseCutoff("March 2025"));
  assert.throws(() => parseCutoff("2025-13"));
  assert.equal(defaultCutoff(new Date("2026-11-28T00:00:00Z")), "2025-11");
});

test("npm with package-lock: new major line, newer release, known, 0.x minor line", async () => {
  const dir = project({
    "package.json": { dependencies: { zod: "^4.0.0", express: "^5.0.0", "@scope/ui": "^0.10.0" }, devDependencies: { lodash: "^4.17.21" } },
    "package-lock.json": { lockfileVersion: 3, packages: {
      "": {}, "node_modules/zod": { version: "4.0.0" }, "node_modules/express": { version: "5.1.0" },
      "node_modules/@scope/ui": { version: "0.10.0" }, "node_modules/lodash": { version: "4.17.21" }, "node_modules/foo/node_modules/zod": { version: "3.22.0" },
    } },
  });
  const r = await radar(dir, opts("2025-01"));
  const by = Object.fromEntries(r.dependencies.map((d) => [d.name, d]));
  assert.equal(by.zod.status, "new-api");
  assert.equal(by.zod.lineStarted, "2025-07-09"); // the beta doesn't count as the line start
  assert.equal(by.express.status, "new-release");
  assert.equal(by.express.lineStarted, "2024-09-10");
  assert.equal(by["@scope/ui"].status, "new-api");
  assert.equal(by.lodash.status, "known");
  assert.equal(by.lodash.dev, true);
  assert.deepEqual(r.summary, { total: 4, newApi: 2, newRelease: 1, known: 1, notFound: 0, errors: 0 });
  assert.equal(r.dependencies[0].status, "new-api"); // sorted by risk
});

test("a later cutoff makes everything known", async () => {
  const dir = project({ "package.json": { dependencies: { zod: "4.0.0" } } });
  const r = await radar(dir, opts("2025-12"));
  assert.equal(r.dependencies[0].status, "known");
});

test("no lockfile: a ^range resolves to the newest release of its line", async () => {
  const dir = project({ "package.json": { dependencies: { zod: "^3.22.0", express: "~5.0.0" } } });
  const r = await radar(dir, opts("2025-01"));
  const by = Object.fromEntries(r.dependencies.map((d) => [d.name, d]));
  assert.equal(by.zod.version, "3.24.0");
  assert.equal(by.zod.status, "known");
  assert.equal(by.zod.newerLineAfterCutoff, true); // zod 4 exists and is newer than the model
  assert.equal(by.express.version, "5.0.0");
});

test("pnpm and yarn lockfiles", () => {
  const pnpm = project({
    "package.json": { dependencies: { zod: "^4.0.0", "@scope/ui": "^0.10.0" } },
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n\nimporters:\n\n  .:\n    dependencies:\n      '@scope/ui':\n        specifier: ^0.10.0\n        version: 0.10.0(react@19.0.0)\n      zod:\n        specifier: ^4.0.0\n        version: 4.1.0\n",
  });
  assert.deepEqual(readDependencies(pnpm).map((d) => [d.name, d.version, d.source]), [["zod", "4.1.0", "pnpm-lock.yaml"], ["@scope/ui", "0.10.0", "pnpm-lock.yaml"]]);
  const yarn = project({
    "package.json": { dependencies: { zod: "^4.0.0", "@scope/ui": "^0.10.0" } },
    "yarn.lock": '# yarn lockfile v1\n\n"@scope/ui@^0.10.0":\n  version "0.10.0"\n  resolved "x"\n\nzod@^4.0.0, zod@^4.1.0:\n  version "4.1.0"\n',
  });
  assert.deepEqual(readDependencies(yarn).map((d) => [d.name, d.version]), [["zod", "4.1.0"], ["@scope/ui", "0.10.0"]]);
});

test("Python: requirements pins, pyproject + uv.lock, normalized names", async () => {
  const req = project({ "requirements.txt": "# app\npydantic==2.11.0  # pinned\nrequests[socks]==2.32.3\n-e .\nunpinned>=1\n", "requirements-dev.txt": "Fast_Thing==0.2.0\n" });
  const deps = readDependencies(req);
  assert.deepEqual(deps.map((d) => [d.name, d.version, d.dev]), [["Fast_Thing", "0.2.0", true], ["pydantic", "2.11.0", false], ["requests", "2.32.3", false]]);
  const r = await radar(req, opts("2025-01"));
  const by = Object.fromEntries(r.dependencies.map((d) => [d.name, d]));
  assert.equal(by.pydantic.status, "new-release");
  assert.equal(by.Fast_Thing.status, "new-api");
  assert.equal(by.Fast_Thing.links.changelog, "https://example.org/fast-thing/changelog");
  assert.equal(by.requests.status, "known");
  assert.equal((await radar(req, { ...opts("2025-01"), dev: false })).dependencies.length, 2);

  const uv = project({
    "pyproject.toml": '[project]\nname = "app"\ndependencies = [\n  "pydantic>=2",\n  "requests",\n]\n\n[dependency-groups]\ndev = ["fast-thing"]\n',
    "uv.lock": 'version = 1\n\n[[package]]\nname = "pydantic"\nversion = "2.9.2"\n\n[[package]]\nname = "requests"\nversion = "2.32.3"\n\n[[package]]\nname = "fast-thing"\nversion = "0.1.0"\n\n[[package]]\nname = "transitive"\nversion = "9.9.9"\n',
  });
  assert.deepEqual(readDependencies(uv).map((d) => [d.name, d.version, d.dev]), [["pydantic", "2.9.2", false], ["requests", "2.32.3", false], ["fast-thing", "0.1.0", true]]);

  const poetry = project({
    "pyproject.toml": '[tool.poetry.dependencies]\npython = "^3.11"\npydantic = "^2.0"\n\n[tool.poetry.group.dev.dependencies]\nfast-thing = "0.2.0"\n',
    "poetry.lock": '[[package]]\nname = "pydantic"\nversion = "2.11.0"\n\n[[package]]\nname = "fast-thing"\nversion = "0.2.0"\n',
  });
  assert.deepEqual(readDependencies(poetry).map((d) => [d.name, d.version]), [["pydantic", "2.11.0"], ["fast-thing", "0.2.0"]]);
});

test("Python: extras in pyproject arrays don't cut the list short; URL requirements are ignored", () => {
  const extras = project({
    "pyproject.toml": '[project]\ndependencies = [\n  "uvicorn[standard]>=0.30",\n  "pydantic==2.11.0",\n]\n',
    "uv.lock": '[[package]]\nname = "uvicorn"\nversion = "0.30.0"\n\n[[package]]\nname = "pydantic"\nversion = "2.11.0"\n',
  });
  assert.deepEqual(readDependencies(extras).map((d) => [d.name, d.version]), [["uvicorn", "0.30.0"], ["pydantic", "2.11.0"]]);
  const urls = project({ "requirements.txt": "git+https://github.com/a/git.git\nhttps://x.org/https-1.0.whl\nrequests==2.32.3\n", "uv.lock": '[[package]]\nname = "git"\nversion = "1.0.0"\n' });
  assert.deepEqual(readDependencies(urls).map((d) => d.name), ["requests"]);
});

test("cache is keyed by registry: a mirror never reads npm's cached data", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cutoff-radar-cache-"));
  const oldCache = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = dir;
  const mirror = await fakeRegistry({ npm: { zod: { "9.0.0": "2030-01-01" } } });
  try {
    assert.equal((await fetchMeta("npm", "zod", { npmRegistry: reg.npmRegistry })).latest, "4.1.0");
    assert.equal((await fetchMeta("npm", "zod", { npmRegistry: mirror.npmRegistry })).latest, "9.0.0");
  } finally {
    await mirror.close();
    process.env.XDG_CACHE_HOME = oldCache;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("unreachable registry: the error names the URL and the cause", async () => {
  const dead = await fakeRegistry({}); // a port that was just closed
  await dead.close();
  const r = await radar(project({ "package.json": { dependencies: { zod: "4.0.0" } } }), { cutoff: "2025-01", cache: false, npmRegistry: dead.npmRegistry });
  assert.equal(r.summary.errors, 1);
  assert.equal(r.errors[0].error, `${dead.npmRegistry}/zod: ECONNREFUSED`);
});

test("skips non-registry deps, reports unknown packages", async () => {
  const dir = project({ "package.json": { dependencies: { local: "file:../local", gh: "github:a/b", ws: "workspace:*", ghost: "1.0.0" } } });
  const r = await radar(dir, opts("2025-01"));
  assert.deepEqual(r.dependencies.map((d) => [d.name, d.status]), [["ghost", "not-found"]]);
});

test("classify handles a version missing from the registry data", () => {
  const meta = { latest: "2.0.0", links: {}, releases: { "1.0.0": "2020-01-01T00:00:00Z", "2.0.0": "2025-06-01T00:00:00Z" } };
  assert.equal(classify({ name: "x", version: "2.0.1" }, meta, parseCutoff("2025-01")).status, "new-api");
  assert.equal(classify({ name: "x", version: "3.0.0" }, meta, parseCutoff("2025-01")).status, "unknown-version");
});

test("markdown block for AGENTS.md", async () => {
  const dir = project({ "package.json": { dependencies: { zod: "4.0.0", express: "5.1.0", lodash: "4.17.21" } } });
  const md = toMarkdown(await radar(dir, opts("2025-01")));
  assert.match(md, /cutoff 2025-01/);
  assert.match(md, /\| `zod` \(npm\) \| 4\.0\.0 \| 2025-07-09 \| \[changelog\/docs\]\(https:\/\/github\.com\/example\/zod\/releases\)/);
  assert.match(md, /`express@5\.1\.0` \(2025-03-31\)/);
  assert.doesNotMatch(md, /lodash/);
});

// async on purpose: the fake registry runs in this process, so a sync spawn would deadlock
function cli(args, env = {}) {
  return new Promise((resolve) => {
    execFile(process.execPath, [BIN, ...args, "--no-cache", "--npm-registry", reg.npmRegistry, "--pypi", reg.pypi], { encoding: "utf8", env: { ...process.env, MODEL_CUTOFF: "", ...env } },
      (err, stdout, stderr) => resolve({ status: err ? err.code : 0, stdout, stderr }));
  });
}

test("CLI: text, json, fail-on, env cutoff, bad input", async () => {
  const dir = project({ "package.json": { dependencies: { zod: "4.0.0", lodash: "4.17.21" } } });
  const t = await cli([dir, "--cutoff", "2025-01"]);
  assert.equal(t.status, 0, t.stderr);
  assert.match(t.stdout, /NEW API\s+zod@4\.0\.0\s+2025-07-09/);
  assert.doesNotMatch(t.stdout, /lodash/);
  assert.match((await cli([dir, "--cutoff", "2025-01", "--all"])).stdout, /known\s+lodash@4\.17\.21/);
  assert.equal(JSON.parse((await cli([dir, "--cutoff", "2025-01", "--json"])).stdout).summary.newApi, 1);
  assert.equal((await cli([dir, "--cutoff", "2025-01", "--fail-on", "new-api"])).status, 1);
  assert.equal((await cli([dir, "--cutoff", "2025-12", "--fail-on", "new-api"])).status, 0);
  assert.match((await cli([dir], { MODEL_CUTOFF: "2025-12" })).stdout, /cutoff: 2025-12/);
  assert.match((await cli([dir])).stderr, /no --cutoff given/);
  assert.equal((await cli([dir, "--cutoff", "soon"])).status, 2);
  assert.equal((await cli([dir, "--fail-on", "maybe"])).status, 2);
});

test("CLI: malformed package.json is a clean error, not a stack trace", async () => {
  const dir = project({ "package.json": '{ "dependencies": ' });
  const r = await cli([dir, "--cutoff", "2025-01"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^error: /m);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});
