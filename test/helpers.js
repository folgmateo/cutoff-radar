import { createServer } from "node:http";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

export function project(files) {
  const dir = mkdtempSync(join(tmpdir(), "cutoff-radar-"));
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), typeof c === "string" ? c : JSON.stringify(c, null, 2));
  }
  return dir;
}

/** Fake npm registry + PyPI. npm: { name: { "1.0.0": "2024-01-01", ... } }, same shape for pypi. */
export async function fakeRegistry({ npm = {}, pypi = {} }) {
  const server = createServer((req, res) => {
    const url = decodeURIComponent(req.url);
    let body = null;
    let m;
    if ((m = /^\/npm\/(.+)$/.exec(url)) && npm[m[1]]) {
      const rel = npm[m[1]];
      const versions = Object.keys(rel);
      body = {
        name: m[1],
        "dist-tags": { latest: versions.filter((v) => !v.includes("-")).at(-1) },
        time: { created: "2010-01-01T00:00:00Z", modified: "2026-01-01T00:00:00Z", ...Object.fromEntries(versions.map((v) => [v, `${rel[v]}T12:00:00Z`])) },
        versions: Object.fromEntries(versions.map((v) => [v, {}])),
        repository: { type: "git", url: `git+https://github.com/example/${m[1].replace("@", "").replace("/", "-")}.git` },
      };
    } else if ((m = /^\/pypi\/([^/]+)\/json$/.exec(url)) && pypi[m[1].toLowerCase()]) {
      const rel = pypi[m[1].toLowerCase()];
      body = {
        info: { name: m[1], version: Object.keys(rel).at(-1), project_urls: { Changelog: `https://example.org/${m[1]}/changelog` } },
        releases: Object.fromEntries(Object.entries(rel).map(([v, d]) => [v, [{ upload_time_iso_8601: `${d}T12:00:00Z`, yanked: false }]])),
      };
    }
    res.writeHead(body ? 200 : 404, { "content-type": "application/json" });
    res.end(JSON.stringify(body ?? { error: "not found" }));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { npmRegistry: `${base}/npm`, pypi: `${base}/pypi`, close: () => new Promise((r) => server.close(r)) };
}
