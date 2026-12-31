// Masks the container logs CI keeps when a job fails (CR-12, AUD-CR12-02).
// Anyone can download an artifact of this repository, so nothing goes from
// the raw folder to the uploaded one except through here.
//
//   node scripts/ci/sanitizar-logs.mjs <raw folder> <masked folder>
//
// Two passes: every value the job knows is secret, taken from the environment
// (never from an argument, never printed), and every secret that can be told
// by its name or its shape. When in doubt it masks: a log line may lose a
// word, never keep a secret. On any failure it writes nothing and exits 1,
// and the workflow uploads nothing.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MASK = "[masked]";

// ---------------------------------------------------------------------------
// The values the job knows
// ---------------------------------------------------------------------------
// Without any of these the masking would be incomplete, so it does not run.
const REQUIRED = ["JWT_SECRET", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SESSION_SECRET"];
const OPTIONAL = ["PUBLISHABLE_KEY", "SECRET_KEY", "S3_PROTOCOL_ACCESS_KEY_ID", "S3_PROTOCOL_ACCESS_KEY_SECRET"];

/**
 * @param {Record<string, string | undefined>} env
 * @returns {string[]} the longest first, so a value inside another is not left in halves
 */
export function valoresConocidos(env) {
  const missing = [...REQUIRED, "DB_URL"].filter((name) => !env[name]);
  if (missing.length > 0) throw new Error(`Missing from the environment: ${missing.join(", ")}`);
  const dbPassword = decodeURIComponent(new URL(String(env.DB_URL)).password);
  if (!dbPassword) throw new Error("DB_URL has no password");
  const values = [
    ...[...REQUIRED, ...OPTIONAL].map((name) => env[name] ?? ""),
    dbPassword,
    // The passwords the e2e tests generated, one per line (e2e/secrets.ts).
    ...(env.E2E_GENERATED_PASSWORDS ?? "").split("\n"),
  ].filter(Boolean);
  // Each one also as a URL and as JSON would write it.
  const written = values.flatMap((value) => [value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)]);
  return [...new Set(written)].sort((a, b) => b.length - a.length);
}

// ---------------------------------------------------------------------------
// Values told by their name: password=x, "token": "x", secret_key x
// ---------------------------------------------------------------------------
const NAME = /(?:password|passwd|passphrase|pwd|secret|token|key|credential|signature)s?/gi;
// What may follow the name before its value: the rest of the identifier, its
// closing quote, and the separator.
const ASSIGNMENT = /[\w.-]*(?:\\*["'`]|[)\]])?\s*(?:=>|:=|==?|:|%3D|%3A)\s*/iy;
const SPACE = /(?:\s+(?:to|is|was|as))?\s+/iy;
// Ordinary words after "key", "token" or "password" in a sentence or in SQL.
const ORDINARY =
  /^(?:a|an|and|any|are|as|at|authentication|by|cannot|can|change|changed|check|column|constraint|constraints|default|does|duplicate|exists|expired|failed|for|from|has|hash|in|invalid|is|length|mismatch|missing|must|not|of|on|or|references|required|requires|reset|still|that|the|to|type|update|updated|used|value|values|was|with|without|HTTP\/[\d.]+)[.:]?$/i;
const PAIRS = /** @type {Record<string, string>} */ ({ "(": ")", "[": "]", "{": "}" });

// The end of a quoted value: the same quote, no more escaped than the one
// that opened it. Without one, the rest of the line.
function finDeCita(/** @type {string} */ line, /** @type {number} */ from, /** @type {string} */ quote, /** @type {number} */ escapes) {
  for (let i = from; i < line.length; i += 1) {
    if (line[i] !== quote) continue;
    let run = 0;
    while (i - 1 - run >= from && line[i - 1 - run] === "\\") run += 1;
    if (run > escapes) continue;
    // SQL writes a quote inside a string twice.
    if (quote === "'" && escapes === 0 && line[i + 1] === "'") {
      i += 1;
      continue;
    }
    return i - run;
  }
  return line.length;
}

function finDeGrupo(/** @type {string} */ line, /** @type {number} */ from) {
  const open = line[from];
  let depth = 0;
  for (let i = from; i < line.length; i += 1) {
    if (line[i] === open) depth += 1;
    else if (line[i] === PAIRS[open]) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return line.length;
}

function porNombre(/** @type {string} */ line) {
  let out = "";
  let done = 0;
  NAME.lastIndex = 0;
  for (let name = NAME.exec(line); name; name = NAME.exec(line)) {
    const after = NAME.lastIndex;
    ASSIGNMENT.lastIndex = after;
    const assigned = ASSIGNMENT.exec(line);
    SPACE.lastIndex = after;
    const separator = assigned ?? SPACE.exec(line);
    if (!separator) continue;
    let start = after + separator[0].length;
    let end;
    const quoted = /^(\\*)(["'`])/.exec(line.slice(start, start + 16));
    if (quoted) {
      start += quoted[0].length;
      end = finDeCita(line, start, quoted[2], quoted[1].length);
    } else if (assigned && line[start] in PAIRS) {
      end = finDeGrupo(line, start);
      start += 1;
    } else {
      // A bare value runs to the next space; to the next & in a query, and to
      // the next comma after a quoted JSON name.
      const before = /[\w.%-]*$/.exec(line.slice(Math.max(0, name.index - 100), name.index));
      const previous = line[name.index - (before?.[0].length ?? 0) - 1];
      const inQuery = previous === "?" || previous === "&";
      const inJson = /["']\s*:\s*$/.test(separator[0]);
      const stop = inQuery ? /[\s&"']/ : inJson ? /[\s,}\]]/ : /\s/;
      const length = line.slice(start).search(stop);
      end = length === -1 ? line.length : start + length;
      const value = line.slice(start, end);
      if (inJson && /^(?:true|false|null)$/.test(value)) continue;
      if (!assigned && (/^[^\w$+/=!#%&*@^~.-]/.test(value) || ORDINARY.test(value.replace(/["',;)]+$/, "")))) continue;
    }
    if (end <= start || line.startsWith(MASK, start)) continue;
    out += line.slice(done, start) + MASK;
    done = end;
    NAME.lastIndex = end;
  }
  return out + line.slice(done);
}

// ---------------------------------------------------------------------------
// Values told by their shape
// ---------------------------------------------------------------------------
/** @type {[RegExp, string][]} */
const FORMAS = [
  // Headers, to the closing quote or the end of the line.
  [/((?:authorization|(?:set-)?cookie)(\\*["'])\s*[:=]\s*\2)(?:(?!\2).)*/gi, `$1${MASK}`],
  [/((?:authorization|\b(?:set-)?cookie)\s*[:=]\s*)(?!\\*["']).+/gi, `$1${MASK}`],
  [/\b(bearer\s+)(?!token\b|auth)[^\s"'\\,]+/gi, `$1${MASK}`],
  [/\b(basic\s+)(?=[A-Za-z0-9+/_-]*[A-Z0-9+/=])(?!auth)[A-Za-z0-9+/_-]{6,}=*/g, `$1${MASK}`],
  [/\b(Basic\s+)(?!auth)[A-Za-z0-9+/_-]{6,}=*/g, `$1${MASK}`],
  // The app's session cookies outside a header.
  [/\b((?:sb-[\w.-]+|tsm-actividad|session|sid|jsessionid)=)[^\s;"']+/gi, `$1${MASK}`],
  // Tokens and keys.
  [/eyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*){0,4}/g, MASK],
  [/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, MASK],
  [/sbp_[A-Za-z0-9_-]+/g, MASK],
  // Postgres' DETAIL of a row with a secret column: all of its values.
  [/(Key \((?=[^)]*(?:password|secret|token|key|credential|hash))[^)]*\)=\().*(?=\))/gi, `$1${MASK}`],
  // Hashes.
  [/\$2[abxy]?\$\d\d?\$[A-Za-z0-9./]+/g, MASK],
  [/\$argon2(?:id|i|d)\$[^\s"'\\]+/gi, MASK],
  [/(?:\$(?:fb)?scrypt\$|\$s[01]\$|\$7\$|\bscrypt:)[^\s"'\\]+/gi, MASK],
  [/SCRAM-SHA-(?:1|256|512)\$[^\s"'\\]+/gi, MASK],
  [/\$[156]\$[^\s"'\\$]+\$[A-Za-z0-9./]+/g, MASK],
  [/md5(\s*[:=]?\s*\\*["']?)[0-9a-f]{32}/gi, `md5$1${MASK}`],
  // Credentials inside a URL. A database password may hold any character.
  [/(postgres(?:ql)?:\/\/[^\s:@/"']*:)[^\s"']*@/gi, `$1${MASK}@`],
  [/([a-z][a-z0-9+.-]*:\/\/[^\s:@/"']*:)[^\s/"']*@/gi, `$1${MASK}@`],
  // Query parameters whose name says nothing by itself.
  [/([?&](?:code|sig|otp|jwt|auth|hash|pass|state)=)[^\s&"']+/gi, `$1${MASK}`],
  // Emails, also as a URL or JSON writes the @.
  [/(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+(?:@|%40|\\u0040)[\p{L}\p{N}.-]+\.\p{L}{2,}/giu, "[email]"],
];

/**
 * @param {string} text
 * @param {string[]} [conocidos] from valoresConocidos
 */
export function sanitizar(text, conocidos = []) {
  // Before the patterns, so none leaves half of a known value; the short ones
  // (the local database password is a common word) after them, or they would
  // hide the shapes the patterns look for.
  const reemplazar = (/** @type {string} */ from, /** @type {string[]} */ values) =>
    values.reduce((result, value) => result.replaceAll(value, MASK), from);
  let inPem = false;
  const lines = reemplazar(text, conocidos.filter((value) => value.length >= 16)).split("\n");
  const masked = lines.map((line) => {
    if (inPem || /-----BEGIN [A-Z ]*PRIVATE KEY/.test(line)) {
      const single = /-----BEGIN [A-Z ]*PRIVATE KEY.*-----END [A-Z ]*PRIVATE KEY-----/;
      if (!inPem && single.test(line)) line = line.replace(single, MASK);
      else {
        inPem = !/-----END [A-Z ]*PRIVATE KEY/.test(line);
        return MASK;
      }
    }
    return porNombre(FORMAS.reduce((result, [pattern, by]) => result.replace(pattern, by), line));
  });
  return reemplazar(masked.join("\n"), conocidos);
}

function main() {
  const [from, to] = process.argv.slice(2);
  if (!from || !to) throw new Error("Usage: sanitizar-logs.mjs <raw folder> <masked folder>");
  const conocidos = valoresConocidos(process.env);
  const partial = `${to}.partial`;
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(partial, { recursive: true });
  try {
    const files = readdirSync(from).sort();
    if (files.length === 0) throw new Error("No logs to mask");
    for (const file of files) {
      const masked = sanitizar(readFileSync(path.join(from, file), "utf8"), conocidos);
      if (conocidos.some((value) => masked.includes(value))) throw new Error("A known value is still there");
      writeFileSync(path.join(partial, file), masked);
      console.log(`${file}: ${masked.split("\n").length} lines, ${masked.split(MASK).length - 1} masked`);
    }
    if (existsSync(to)) throw new Error("The masked folder already exists");
    renameSync(partial, to);
  } finally {
    rmSync(partial, { recursive: true, force: true });
  }
  console.log(`${conocidos.length} known values checked: none left.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    // The message alone: never the input.
    console.error(`Logs not masked, nothing to upload: ${error instanceof Error ? error.message : "unknown error"}`);
    process.exit(1);
  }
}
