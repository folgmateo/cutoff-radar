import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (p) => readFileSync(p, "utf8");
const readJson = (p) => JSON.parse(read(p));
/** PyPI names are case-insensitive and treat -, _ and . as equal (PEP 503). */
export const normalizePy = (n) => n.toLowerCase().replace(/[-_.]+/g, "-");

/**
 * Find the dependencies a project actually uses, with exact installed/locked versions.
 * Returns [{ ecosystem: "npm"|"pypi", name, version, dev, source }].
 */
export function readDependencies(root, { dev = true } = {}) {
  return [...readNpm(root, { dev }), ...readPython(root, { dev })];
}

// ---------- npm ----------

function readNpm(root, { dev }) {
  const pkgPath = join(root, "package.json");
  if (!existsSync(pkgPath)) return [];
  const pkg = readJson(pkgPath);
  const direct = new Map();
  for (const [name] of Object.entries(pkg.dependencies || {})) direct.set(name, false);
  for (const [name] of Object.entries(pkg.optionalDependencies || {})) direct.set(name, false);
  if (dev) for (const [name] of Object.entries(pkg.devDependencies || {})) if (!direct.has(name)) direct.set(name, true);
  const ranges = { ...pkg.optionalDependencies, ...pkg.devDependencies, ...pkg.dependencies };

  const locked = npmLocked(root);
  const out = [];
  for (const [name, isDev] of direct) {
    const range = ranges[name];
    if (/^(?:file:|link:|workspace:|git|github:|https?:)/.test(range) || /^[\w-]+\/[\w.-]+(?:#.*)?$/.test(range)) continue; // not from the registry
    let version = locked.get(name), source = version ? locked.source : null;
    const installed = join(root, "node_modules", name, "package.json");
    if (!version && existsSync(installed)) { version = readJson(installed).version; source = "node_modules"; }
    if (!version) { const m = /(\d+\.\d+\.\d+[\w.+-]*)/.exec(range || ""); if (m) { version = m[1]; source = "package.json range"; } }
    if (version) out.push({ ecosystem: "npm", name, version, dev: isDev, source, ...(source === "package.json range" && /^[\^~]/.test(range) ? { range } : {}) });
  }
  return out;
}

function npmLocked(root) {
  const map = new Map();
  const lock = join(root, "package-lock.json");
  if (existsSync(lock)) {
    const j = readJson(lock);
    for (const [k, v] of Object.entries(j.packages || {})) {
      const m = /^node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(k); // top-level installs only
      if (m && v.version && !v.link) map.set(m[1], v.version);
    }
    for (const [k, v] of Object.entries(j.dependencies || {})) if (!map.has(k) && v.version) map.set(k, v.version); // lockfile v1
    map.source = "package-lock.json";
    return map;
  }
  const pnpm = join(root, "pnpm-lock.yaml");
  if (existsSync(pnpm)) {
    // importers['.'].dependencies.<name>.version: "1.2.3(peer@x)"
    const text = read(pnpm);
    const re = /^ {6}'?((?:@[^/\s']+\/)?[^\s:']+)'?:\n {8}specifier: .*\n {8}version: '?(\d[^\s('"]*)/gm;
    for (const m of text.matchAll(re)) if (!map.has(m[1])) map.set(m[1], m[2]);
    map.source = "pnpm-lock.yaml";
    return map;
  }
  const yarn = join(root, "yarn.lock");
  if (existsSync(yarn)) {
    // classic + berry: header line(s) of specifiers, then `version "x"` / `version: x`
    const text = read(yarn);
    const re = /^"?((?:@[^@/\s"]+\/)?[^@\s",]+)@[^\n]*:\n(?:\s+[^\n]*\n)*?\s+version:? "?([^"\s]+)"?/gm;
    for (const m of text.matchAll(re)) if (!map.has(m[1])) map.set(m[1], m[2]);
    map.source = "yarn.lock";
    return map;
  }
  return map;
}

// ---------- Python ----------

function readPython(root, { dev }) {
  const direct = pyDirect(root, { dev });
  const locked = pyLocked(root);
  const out = [];
  const seen = new Set();
  for (const d of direct) {
    const key = normalizePy(d.name);
    if (seen.has(key)) continue;
    seen.add(key);
    const version = locked.get(key) || d.pinned;
    if (version) out.push({ ecosystem: "pypi", name: d.name, version, dev: d.dev, source: locked.get(key) ? locked.source : d.from });
  }
  return out;
}

function pyDirect(root, { dev }) {
  const out = [];
  for (const f of readdirSync(root)) {
    if (!/^requirements.*\.txt$/.test(f)) continue;
    const isDev = /dev|test|lint|doc/i.test(f);
    if (isDev && !dev) continue;
    for (const raw of read(join(root, f)).split(/\r?\n/)) {
      const lineText = raw.replace(/\s+#.*$/, "").trim();
      if (!lineText || lineText.startsWith("#") || lineText.startsWith("-") || lineText.includes("://")) continue; // URLs and git refs have no registry name
      const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*(?:===?\s*([0-9][^\s;,]*))?/.exec(lineText);
      if (m) out.push({ name: m[1], pinned: m[2] && !m[2].includes("*") ? m[2] : null, dev: isDev, from: f });
    }
  }
  const pyproject = join(root, "pyproject.toml");
  if (existsSync(pyproject)) {
    const text = read(pyproject);
    const add = (block, isDev) => {
      if (!block || (isDev && !dev)) return;
      for (const m of block.matchAll(/["']([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*(?:==\s*([0-9][^"',;\s]*))?[^"']*["']/g)) out.push({ name: m[1], pinned: m[2] || null, dev: isDev, from: "pyproject.toml" });
    };
    // arrays end at the first `]` outside quotes, so `"uvicorn[standard]"` doesn't cut the list short
    add(/^\s*dependencies\s*=\s*\[((?:"[^"]*"|'[^']*'|[^\]"'])*)\]/m.exec(text)?.[1], false);
    // PEP 735 dependency groups and uv's dev-dependencies
    for (const m of text.matchAll(/^\s*(?:dev|test|lint|docs?)\s*=\s*\[((?:"[^"]*"|'[^']*'|[^\]"'])*)\]/gm)) add(m[1], true);
    for (const m of text.matchAll(/^\s*dev-dependencies\s*=\s*\[((?:"[^"]*"|'[^']*'|[^\]"'])*)\]/gm)) add(m[1], true);
    // Poetry tables
    const poetry = (header, isDev) => {
      const sec = new RegExp(`^\\[${header.replace(/\./g, "\\.")}\\]\\s*\\n([\\s\\S]*?)(?=^\\[|(?![\\s\\S]))`, "m").exec(text)?.[1];
      if (!sec || (isDev && !dev)) return;
      for (const m of sec.matchAll(/^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=\s*(?:"=?=?\s*([0-9][^"*^~<>,]*)"|.*)$/gm)) if (m[1] !== "python") out.push({ name: m[1], pinned: m[2] && /^[0-9.]+$/.test(m[2]) ? m[2] : null, dev: isDev, from: "pyproject.toml" });
    };
    poetry("tool.poetry.dependencies", false);
    poetry("tool.poetry.group.dev.dependencies", true);
    poetry("tool.poetry.dev-dependencies", true);
  }
  return out;
}

function pyLocked(root) {
  const map = new Map();
  for (const f of ["uv.lock", "poetry.lock", "pdm.lock"]) {
    const p = join(root, f);
    if (!existsSync(p)) continue;
    for (const m of read(p).matchAll(/\[\[package\]\]\s*\nname\s*=\s*"([^"]+)"\s*\nversion\s*=\s*"([^"]+)"/g)) map.set(normalizePy(m[1]), m[2]);
    map.source = f;
    return map;
  }
  return map;
}
