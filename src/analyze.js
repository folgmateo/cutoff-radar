import { readDependencies } from "./lockfiles.js";
import { fetchMeta } from "./registry.js";
import { parse, line, compare } from "./version.js";

/** "2025-03" → end of March 2025 (training data usually runs through the named month). */
export function parseCutoff(s) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(String(s || "").trim());
  if (!m) throw new Error(`Invalid cutoff "${s}", expected YYYY-MM or YYYY-MM-DD`);
  const [y, mo, d] = [+m[1], +m[2], m[3] ? +m[3] : null];
  if (mo < 1 || mo > 12) throw new Error(`Invalid month in cutoff "${s}"`);
  return d ? new Date(Date.UTC(y, mo - 1, d, 23, 59, 59)) : new Date(Date.UTC(y, mo, 0, 23, 59, 59));
}

export function defaultCutoff(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 12, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Classify one dependency against the cutoff.
 *  - "new-api":     the installed major (or 0.x minor) line first shipped after the cutoff → the model has never seen this API
 *  - "new-release": the installed version shipped after the cutoff, but its major line is older → mostly known, recent additions unknown
 *  - "known":       released before the cutoff
 */
export function classify(dep, meta, cutoff) {
  if (meta && dep.range) dep = { ...dep, version: resolveRange(dep.range, dep.version, meta) };
  const base = { ...dep, latest: meta?.latest ?? null, links: meta?.links ?? {} };
  if (!meta) return { ...base, status: "not-found" };
  const released = meta.releases[dep.version] ? new Date(meta.releases[dep.version]) : null;
  const myLine = line(dep.version);
  const lineDates = Object.entries(meta.releases)
    .filter(([v]) => { const p = parse(v); return p && !p.pre && line(p) === myLine; })
    .map(([, t]) => new Date(t));
  const lineStart = lineDates.length ? new Date(Math.min(...lineDates)) : released;
  const latestDate = meta.latest && meta.releases[meta.latest] ? new Date(meta.releases[meta.latest]) : null;
  const status = !released && !lineStart ? "unknown-version"
    : lineStart && lineStart > cutoff ? "new-api"
    : released && released > cutoff ? "new-release"
    : "known";
  const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
  const newerLineAfterCutoff = meta.latest && parse(meta.latest) && !parse(meta.latest).pre && line(meta.latest) !== myLine
    && compare(meta.latest, dep.version) > 0 && latestDate && latestDate > cutoff;
  return { ...base, status, line: myLine, released: iso(released), lineStarted: iso(lineStart), latestReleased: iso(latestDate), newerLineAfterCutoff: Boolean(newerLineAfterCutoff) };
}

/** Without a lockfile, `^1.2.3` / `~1.2.3` installs the newest release of that line, so check that one. */
function resolveRange(range, floor, meta) {
  const f = parse(floor);
  const ok = Object.keys(meta.releases).filter((v) => {
    const p = parse(v);
    if (!p || p.pre || compare(v, floor) < 0) return false;
    return range.startsWith("~") ? p.major === f.major && p.minor === f.minor : line(p) === line(f);
  });
  return ok.sort(compare).at(-1) || floor;
}

const ORDER = { "new-api": 0, "new-release": 1, "unknown-version": 2, "not-found": 3, known: 4 };

export async function radar(root, { cutoff, dev = true, concurrency = 8, ...fetchOpts } = {}) {
  const cutoffDate = parseCutoff(cutoff);
  const deps = readDependencies(root, { dev });
  const results = new Array(deps.length);
  const errors = [];
  let next = 0;
  async function worker() {
    while (next < deps.length) {
      const i = next++;
      const d = deps[i];
      try { results[i] = classify(d, await fetchMeta(d.ecosystem, d.name, fetchOpts), cutoffDate); }
      catch (e) { errors.push({ name: d.name, ecosystem: d.ecosystem, error: e.message }); results[i] = { ...d, status: "error", error: e.message, links: {} }; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, deps.length) || 1 }, worker));
  results.sort((a, b) => (ORDER[a.status] ?? 5) - (ORDER[b.status] ?? 5) || a.name.localeCompare(b.name));
  const count = (s) => results.filter((r) => r.status === s).length;
  return { cutoff, dependencies: results, errors, summary: { total: results.length, newApi: count("new-api"), newRelease: count("new-release"), known: count("known"), notFound: count("not-found") + count("unknown-version"), errors: errors.length } };
}
