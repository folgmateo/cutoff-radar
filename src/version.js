/** Loose version parsing that works for semver (npm) and PEP 440 (PyPI) release strings. */
export function parse(v) {
  const m = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(.*)$/.exec(String(v).trim());
  if (!m) return null;
  const rest = m[4] || "";
  // pre-releases: semver "-beta.1", PEP 440 "a1", "b2", "rc1", ".dev0"
  const pre = /^(?:-|\.?(?:a|b|rc|alpha|beta|pre|dev|c)\d*)/i.test(rest) && !/^\.post\d+/i.test(rest) && !/^\+/.test(rest);
  return { major: +m[1], minor: +(m[2] || 0), patch: +(m[3] || 0), pre };
}

/**
 * The "API line" a version belongs to: its major, or major.minor for 0.x releases,
 * because 0.x minors are breaking under semver (and in practice on PyPI too).
 */
export function line(v) {
  const p = typeof v === "string" ? parse(v) : v;
  if (!p) return null;
  return p.major === 0 ? `0.${p.minor}` : String(p.major);
}

export function compare(a, b) {
  const x = parse(a), y = parse(b);
  return x.major - y.major || x.minor - y.minor || x.patch - y.patch || (x.pre === y.pre ? 0 : x.pre ? -1 : 1);
}
