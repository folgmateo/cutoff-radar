import { mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { homedir } from "node:os";
import { normalizePy } from "./lockfiles.js";

export const DEFAULTS = {
  npmRegistry: process.env.CUTOFF_RADAR_NPM_REGISTRY || "https://registry.npmjs.org",
  pypi: process.env.CUTOFF_RADAR_PYPI || "https://pypi.org/pypi",
};

const cacheDir = () => join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "cutoff-radar");
const TTL_MS = 12 * 3600 * 1000;

const cleanRepo = (u) => (typeof u === "string" ? u : u?.url || "")
  .replace(/^git\+/, "").replace(/\.git$/, "").replace(/^git:\/\//, "https://").replace(/^ssh:\/\/git@/, "https://")
  .replace(/^github:/, "https://github.com/") || null;

/** Normalized metadata: { name, releases: { version: ISO date }, latest, links: { repo, homepage, changelog, docs } } */
export async function fetchMeta(ecosystem, name, { npmRegistry = DEFAULTS.npmRegistry, pypi = DEFAULTS.pypi, cache = true, fetchImpl = fetch } = {}) {
  // the registry is part of the key: a mirror must not serve (or be served) npm's cached data
  const base = ecosystem === "npm" ? npmRegistry : pypi;
  const key = `${ecosystem}-${createHash("sha1").update(base).digest("hex").slice(0, 8)}-${(ecosystem === "pypi" ? normalizePy(name) : name).replace(/[\/@]/g, "_")}.json`;
  const file = join(cacheDir(), key);
  if (cache) {
    try { if (Date.now() - statSync(file).mtimeMs < TTL_MS) return JSON.parse(readFileSync(file, "utf8")); } catch {} // cheat-guard: allow cache miss is normal
  }
  const url = ecosystem === "npm"
    ? `${npmRegistry.replace(/\/$/, "")}/${name.startsWith("@") ? `@${encodeURIComponent(name.slice(1))}` : encodeURIComponent(name)}`
    : `${pypi.replace(/\/$/, "")}/${encodeURIComponent(normalizePy(name))}/json`;
  const res = await getWithRetry(url, fetchImpl);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const j = await res.json();
  const meta = ecosystem === "npm" ? fromNpm(j) : fromPypi(j);
  if (cache) {
    try { mkdirSync(cacheDir(), { recursive: true }); writeFileSync(file, JSON.stringify(meta)); } catch {} // cheat-guard: allow cache is best-effort
  }
  return meta;
}

/** The useful code (ECONNREFUSED, ENOTFOUND...) sits deeper in fetch's cause chain. */
const errorCode = (e) => { for (let c = e; c; c = c.cause) if (c.code) return c.code; return e.message; };

async function getWithRetry(url, fetchImpl, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetchImpl(url, { headers: { accept: "application/json", "user-agent": "cutoff-radar (+https://github.com/folgmateo/cutoff-radar)" }, signal: AbortSignal.timeout(30_000) });
      if (res.status >= 500 && i < tries) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (e) {
      if (i >= tries) throw new Error(`${url}: ${errorCode(e)}`, { cause: e }); // "fetch failed" alone doesn't say what failed
      await new Promise((r) => setTimeout(r, 300 * i));
    }
  }
}

function fromNpm(j) {
  const releases = {};
  for (const [v, t] of Object.entries(j.time || {})) {
    if (v === "created" || v === "modified") continue;
    if (j.versions && !(v in j.versions)) continue; // unpublished
    releases[v] = t;
  }
  const repo = cleanRepo(j.repository);
  return {
    name: j.name,
    releases,
    latest: j["dist-tags"]?.latest || null,
    links: { repo, homepage: j.homepage || null, changelog: repo && /github\.com/.test(repo) ? `${repo}/releases` : null, docs: j.homepage || null },
  };
}

function fromPypi(j) {
  const releases = {};
  for (const [v, files] of Object.entries(j.releases || {})) {
    const times = (files || []).filter((f) => !f.yanked).map((f) => f.upload_time_iso_8601 || f.upload_time).filter(Boolean).sort();
    if (times.length) releases[v] = times[0];
  }
  const urls = j.info?.project_urls || {};
  const pick = (re) => Object.entries(urls).find(([k]) => re.test(k))?.[1] || null;
  return {
    name: j.info?.name,
    releases,
    latest: j.info?.version || null,
    links: { repo: pick(/source|repo|code|github/i), homepage: j.info?.home_page || pick(/home/i), changelog: pick(/change|release|history|news/i), docs: j.info?.docs_url || pick(/doc/i) },
  };
}
