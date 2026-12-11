// nlToSql.ts
// Turns plain-English commands into structured, safe SQL "intents".
// Pure TypeScript: no React, no Tauri. Everything here can be unit-tested in Node.
//
// Design rules:
//   1. Never guess silently. If something is ambiguous or unknown, throw a ParseError that says what to type instead.
//   2. Column names must exist in the table. Values are always escaped. Only known identifiers reach the SQL.
//   3. Identity conditions ("13", "nirbhay", "id 13") are "single" scope; anything wider is "set" scope.
//      The app decides about confirmations, limits and Undo based on that scope.

export type Engine = "postgres" | "mysql" | "sqlite";
export type Col = { name: string; data_type: string; is_primary_key: boolean };
export type Ctx = { table: string; columns: Col[]; engine: Engine };

export type SetItem = { col: string; literal?: string; mult?: number; add?: number };

export type Intent =
  | { kind: "undo" }
  | { kind: "redo" }
  | { kind: "select"; sql: string; title: string }
  | { kind: "insert"; table: string; columns: string[]; values: string[]; sql: string }
  | { kind: "update"; table: string; sets: SetItem[]; where: string; scope: "single" | "set"; sql: string }
  | { kind: "delete"; table: string; where: string; scope: "single" | "set"; sql: string }
  | { kind: "addColumn"; table: string; name: string; sql: string }
  | { kind: "dropColumn"; table: string; name: string; sql: string }
  | { kind: "renameColumn"; table: string; from: string; to: string; sql: string };

export class ParseError extends Error {}

/* =====================================================
   Tokenizer
===================================================== */
type Tok = { k: "word" | "num" | "str" | "op" | "comma" | "lp" | "rp"; raw: string; l: string; v?: number; pct?: boolean };

function tokenize(input: string): Tok[] {
  const s = input.trim().replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch) || ch === ";" || ch === ":") { i++; continue; }
    if (ch === "." && (i + 1 >= s.length || /\s/.test(s[i + 1]))) { i++; continue; }
    if (ch === ",") { out.push({ k: "comma", raw: ",", l: "," }); i++; continue; }
    if (ch === "(") { out.push({ k: "lp", raw: "(", l: "(" }); i++; continue; }
    if (ch === ")") { out.push({ k: "rp", raw: ")", l: ")" }); i++; continue; }

    const two = s.slice(i, i + 2);
    if (two === ">=" || two === "<=" || two === "!=" || two === "<>" || two === "==") {
      const op = two === "<>" ? "!=" : two === "==" ? "=" : two;
      out.push({ k: "op", raw: op, l: op }); i += 2; continue;
    }
    if (ch === "=" || ch === ">" || ch === "<") { out.push({ k: "op", raw: ch, l: ch }); i++; continue; }

    if (ch === "'" || ch === '"') {
      let end = -1;
      for (let q = i + 1; q < s.length; q++) {
        if (s[q] === ch) {
          if (s[q + 1] === ch) { q++; continue; }   // doubled quote = a literal quote character
          end = q; break;
        }
      }
      if (end !== -1) {
        const v = s.slice(i + 1, end).split(ch + ch).join(ch);
        out.push({ k: "str", raw: v, l: v.toLowerCase() });
        i = end + 1; continue;
      }
    }

    const rest = s.slice(i);
    // number: optional sign/currency, optional single thousands group (5,000), decimals, optional k suffix
    const m = rest.match(/^[-+]?[$₹€£]?(?:\d{1,3},\d{3}(?!,?\d)|\d+)(?:\.\d+)?[kK]?/);
    if (m) {
      const after = rest[m[0].length];
      const okBoundary = after === undefined || /[\s,()%;]/.test(after) || (after === "." && (rest[m[0].length + 1] === undefined || /\s/.test(rest[m[0].length + 1])));
      if (okBoundary) {
        let body = m[0].replace(/[$₹€£,]/g, "");
        let mult = 1;
        if (/[kK]$/.test(body)) { mult = 1000; body = body.slice(0, -1); }
        const v = Number(body) * mult;
        let len = m[0].length;
        let pct = false;
        if (rest[len] === "%") { pct = true; len++; }
        out.push({ k: "num", raw: m[0] + (pct ? "%" : ""), l: m[0].toLowerCase(), v, pct });
        i += len; continue;
      }
    }

    const w = rest.match(/^(?:[^\s,()=<>"!;]|!(?!=))+/);
    let word = w ? w[0] : ch;
    i += word.length;
    word = word.replace(/[.?!:]+$/, "");
    if (!word) continue;
    const poss = word.match(/^(.+?)'s$/i);
    if (poss && poss[1].length > 0) {
      out.push({ k: "word", raw: poss[1], l: poss[1].toLowerCase() });
      out.push({ k: "word", raw: "'s", l: "'s" });
    } else {
      out.push({ k: "word", raw: word, l: word.toLowerCase() });
    }
  }
  return out;
}

const joinTokens = (toks: Tok[]) =>
  toks.map((t) => t.raw).join(" ").replace(/ 's\b/g, "'s").replace(/ ,/g, ",").trim();

/* =====================================================
   Small helpers
===================================================== */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
    {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
    }
  return dp[a.length][b.length];
}

type Kind = "num" | "bool" | "date" | "text";
function kindOf(c: Col): Kind {
  const t = c.data_type.toLowerCase();
  if (/bool/.test(t)) return "bool";
  if (/(^|[^a-z])(tiny|small|medium|big)?int(eger)?\d*($|[^a-z])|serial|numeric|decimal|float|double|real|money|number/.test(t)) return "num";
  if (/date|time|year/.test(t) && !/interval/.test(t)) return "date";
  return "text";
}

const TRUE_W = new Set(["true", "yes", "y", "on", "1", "active", "enabled", "t"]);
const FALSE_W = new Set(["false", "no", "n", "off", "0", "inactive", "disabled", "f"]);
const NULL_W = new Set(["null", "none", "nothing", "empty", "blank", "nil", "n/a", "undefined"]);
const boolWord = (s: string): boolean | null => (TRUE_W.has(s) ? true : FALSE_W.has(s) ? false : null);

function quote(ctx: Ctx, s: string): string {
  let out = s.replace(/'/g, "''");
  if (ctx.engine === "mysql") out = out.replace(/\\/g, "\\\\");
  return `'${out}'`;
}
const boolLit = (ctx: Ctx, b: boolean) => (ctx.engine === "sqlite" ? (b ? "1" : "0") : b ? "TRUE" : "FALSE");
const numStr = (n: number) => String(n);

function pkCol(ctx: Ctx): Col | null {
  return ctx.columns.find((c) => c.is_primary_key) || null;
}
function idCol(ctx: Ctx): Col | null {
  return (
    pkCol(ctx) ||
    ctx.columns.find((c) => norm(c.name) === "id") ||
    ctx.columns.find((c) => /id$/.test(norm(c.name))) ||
    null
  );
}
function nameCol(ctx: Ctx): Col | null {
  return (
    ctx.columns.find((c) => /name/i.test(c.name) && kindOf(c) === "text") ||
    ctx.columns.find((c) => !c.is_primary_key && kindOf(c) === "text") ||
    null
  );
}

const colList = (ctx: Ctx) => ctx.columns.map((c) => c.name).join(", ");

function suggest(ctx: Ctx, word: string): string {
  const n = norm(word);
  let best: Col | null = null;
  let bestD = 99;
  for (const c of ctx.columns) {
    const d = levenshtein(n, norm(c.name));
    if (d < bestD) { bestD = d; best = c; }
  }
  const limit = Math.max(2, Math.floor(n.length / 3));
  return best && bestD <= limit ? ` Did you mean "${best.name}"?` : "";
}
function unknownColumn(ctx: Ctx, word: string): ParseError {
  return new ParseError(`I don't see a column called "${word}" in ${ctx.table}.${suggest(ctx, word)} Columns: ${colList(ctx)}.`);
}

/* =====================================================
   Column lookup
===================================================== */
const NOT_COLUMNS = new Set(["and", "or", "to", "of", "for", "in", "on", "by", "the", "a", "an", "is", "are", "where", "with", "set", "as", "at", "all", "not", "from"]);

function colAt(ctx: Ctx, toks: Tok[], i: number): { col: Col; len: number } | null {
  for (let len = Math.min(3, toks.length - i); len >= 1; len--) {
    const part = toks.slice(i, i + len);
    if (part.some((t) => t.k !== "word")) continue;
    if (len === 1 && NOT_COLUMNS.has(part[0].l)) continue;
    const key = norm(part.map((t) => t.raw).join(""));
    if (!key) continue;
    const variants = new Set([key]);
    if (key.length > 3 && key.endsWith("s")) variants.add(key.slice(0, -1));
    if (key.endsWith("ies")) variants.add(key.slice(0, -3) + "y");
    for (const v of variants) {
      const hit = ctx.columns.find((c) => norm(c.name) === v);
      if (hit) return { col: hit, len };
    }
    if (len === 1) {
      if (key === "id") { const p = idCol(ctx); if (p) return { col: p, len }; }
      if (key === "name" || key === "names") { const n = nameCol(ctx); if (n) return { col: n, len }; }
    }
  }
  return null;
}

const isConn = (t?: Tok) => !!t && t.k === "word" && (t.l === "and" || t.l === "or");

/* =====================================================
   Values -> SQL literals
===================================================== */
function toLiteral(ctx: Ctx, col: Col, toks: Tok[]): string {
  const text = joinTokens(toks);
  const lower = text.toLowerCase();
  if (toks.length === 0) throw new ParseError(`Missing a value for ${col.name}.`);
  if (toks.length === 1 && toks[0].k !== "str" && NULL_W.has(lower)) return "NULL";
  const kind = kindOf(col);
  if (kind === "num") {
    if (toks.length === 1 && toks[0].k === "num" && toks[0].v !== undefined) return numStr(toks[0].v);
    const b = boolWord(lower);
    if (b !== null && toks.length === 1) return b ? "1" : "0";
    const n = Number(text.replace(/[,$₹€£\s]/g, ""));
    if (text !== "" && Number.isFinite(n)) return numStr(n);
    throw new ParseError(`"${text}" is not a number, but column ${col.name} holds numbers.`);
  }
  if (kind === "bool") {
    const b = boolWord(lower);
    if (b === null) throw new ParseError(`"${text}" is not true or false, but column ${col.name} holds true/false values.`);
    return boolLit(ctx, b);
  }
  if (kind === "date") {
    if (lower === "today") return /^date$/i.test(col.data_type) ? "CURRENT_DATE" : "CURRENT_TIMESTAMP";
    if (lower === "now") return "CURRENT_TIMESTAMP";
  }
  return quote(ctx, text);
}

function textOf(ctx: Ctx, col: Col): string {
  if (kindOf(col) === "text") return col.name;
  return ctx.engine === "mysql" ? `CAST(${col.name} AS CHAR)` : `CAST(${col.name} AS TEXT)`;
}

/* =====================================================
   Conditions (WHERE)
===================================================== */
const FILL = new Set([
  "where", "whose", "who", "which", "that", "with", "having", "if", "when", "whenever", "for", "of", "in", "on", "at", "from",
  "the", "a", "an", "this", "these", "those", "user", "users", "employee", "employees", "person", "people", "member", "members",
  "customer", "customers", "row", "rows", "record", "records", "entry", "entries", "item", "items", "named", "called", "has", "have",
  "had", "is", "are", "'s", "matching", "match", "matches", "set", "please", "there", "table", "do", "does",
]);
const ALLW = new Set(["all", "everyone", "everybody", "everything", "every", "entire", "whole"]);

const OPS: [string[], string][] = ([
  [["is", "greater", "than", "or", "equal", "to"], ">="], [["greater", "than", "or", "equal", "to"], ">="],
  [["is", "less", "than", "or", "equal", "to"], "<="], [["less", "than", "or", "equal", "to"], "<="],
  [["is", "not", "equal", "to"], "<>"], [["not", "equal", "to"], "<>"], [["is", "equal", "to"], "="], [["equal", "to"], "="],
  [["is", "greater", "than"], ">"], [["greater", "than"], ">"], [["is", "more", "than"], ">"], [["more", "than"], ">"],
  [["is", "bigger", "than"], ">"], [["bigger", "than"], ">"], [["is", "higher", "than"], ">"], [["higher", "than"], ">"],
  [["is", "larger", "than"], ">"], [["larger", "than"], ">"],
  [["is", "less", "than"], "<"], [["less", "than"], "<"], [["is", "lower", "than"], "<"], [["lower", "than"], "<"],
  [["is", "smaller", "than"], "<"], [["smaller", "than"], "<"], [["is", "fewer", "than"], "<"], [["fewer", "than"], "<"],
  [["is", "at", "least"], ">="], [["at", "least"], ">="], [["is", "at", "most"], "<="], [["at", "most"], "<="],
  [["no", "more", "than"], "<="], [["no", "less", "than"], ">="], [["not", "more", "than"], "<="], [["not", "less", "than"], ">="],
  [["is", "above"], ">"], [["above"], ">"], [["is", "over"], ">"], [["over"], ">"], [["exceeds"], ">"],
  [["is", "after"], ">"], [["after"], ">"],
  [["is", "below"], "<"], [["below"], "<"], [["is", "under"], "<"], [["under"], "<"],
  [["is", "before"], "<"], [["before"], "<"],
  [["is", "not"], "<>"], [["isnt"], "<>"], [["isn't"], "<>"], [["not"], "<>"],
  [["equals"], "="], [["is"], "="], [["are"], "="], [["was"], "="], [["named"], "="], [["called"], "="], [["as"], "="],
] as [string[], string][]).sort((a, b) => b[0].length - a[0].length);

function phraseAt(toks: Tok[], i: number, phrase: string[]): boolean {
  for (let j = 0; j < phrase.length; j++) {
    const t = toks[i + j];
    if (!t || t.k !== "word" || t.l !== phrase[j]) return false;
  }
  return true;
}
function anyPhrase(toks: Tok[], i: number, phrases: string[][]): number {
  for (const p of phrases) if (phraseAt(toks, i, p)) return p.length;
  return 0;
}

const NULL_PHRASES = [["is", "null"], ["is", "empty"], ["is", "missing"], ["is", "blank"], ["is", "not", "set"], ["has", "no", "value"], ["is", "nothing"], ["empty"], ["missing"], ["blank"], ["null"]];
const NOTNULL_PHRASES = [["is", "not", "null"], ["is", "not", "empty"], ["is", "not", "missing"], ["is", "not", "blank"], ["has", "a", "value"], ["is", "set"], ["is", "filled"], ["not", "empty"], ["not", "null"], ["not", "blank"]];
const NOTCONTAIN = [["does", "not", "contain"], ["doesnt", "contain"], ["doesn't", "contain"], ["not", "containing"], ["not", "contains"], ["without"]];
const CONTAIN = [["contains"], ["containing"], ["contain"], ["includes"], ["including"], ["like"], ["has"]];
const STARTS = [["starts", "with"], ["starting", "with"], ["begins", "with"], ["beginning", "with"]];
const ENDS = [["ends", "with"], ["ending", "with"]];
const INW = [["is", "one", "of"], ["one", "of"], ["is", "in"], ["in"]];

type Term = { sql: string; next: number; eqOn: "pk" | "name" | null };

function readValue(ctx: Ctx, toks: Tok[], i: number): { toks: Tok[]; next: number } {
  const out: Tok[] = [];
  let j = i;
  while (j < toks.length) {
    const t = toks[j];
    if (isConn(t)) break;
    if (t.k === "comma" || t.k === "rp") break;
    // a new "<column> <operator>" begins: stop (implicit AND)
    if (out.length > 0) {
      const c = colAt(ctx, toks, j);
      if (c && (toks[j + c.len]?.k === "op" || OPS.some(([p]) => phraseAt(toks, j + c.len, p)))) break;
    }
    out.push(t); j++;
  }
  return { toks: out, next: j };
}

function cmp(ctx: Ctx, col: Col, op: string, valueToks: Tok[]): string {
  const lit = toLiteral(ctx, col, valueToks);
  if (lit === "NULL") {
    if (op === "=") return `${col.name} IS NULL`;
    if (op === "<>") return `${col.name} IS NOT NULL`;
  }
  const kind = kindOf(col);
  if (kind === "text" && (op === "=" || op === "<>")) {
    return `LOWER(${col.name}) ${op} ${lit.toLowerCase()}`;
  }
  return `${col.name} ${op} ${lit}`;
}

function likeSql(ctx: Ctx, col: Col, valueToks: Tok[], pattern: "contains" | "starts" | "ends", negate: boolean): string {
  const raw = joinTokens(valueToks).toLowerCase();
  if (!raw) throw new ParseError(`Missing text to look for in ${col.name}.`);
  const body = pattern === "contains" ? `%${raw}%` : pattern === "starts" ? `${raw}%` : `%${raw}`;
  return `LOWER(${textOf(ctx, col)}) ${negate ? "NOT LIKE" : "LIKE"} ${quote(ctx, body)}`;
}

function boolAdjective(ctx: Ctx, word: string): { col: Col; value: boolean } | null {
  const w = norm(word);
  for (const c of ctx.columns) {
    if (kindOf(c) !== "bool") continue;
    const base = norm(c.name).replace(/^(is|has)/, "");
    if (base === w) return { col: c, value: true };
    if ((w.startsWith("in") || w.startsWith("non") || w.startsWith("not")) && base === w.replace(/^(in|non|not)/, "")) return { col: c, value: false };
  }
  return null;
}

function parseTerm(ctx: Ctx, toks: Tok[], i: number): Term {
  // "not is_active"
  if (toks[i]?.k === "word" && toks[i].l === "not") {
    const nc = colAt(ctx, toks, i + 1);
    if (nc && kindOf(nc.col) === "bool") return { sql: `${nc.col.name} = ${boolLit(ctx, false)}`, next: i + 1 + nc.len, eqOn: null };
  }
  const c = colAt(ctx, toks, i);
  if (c) {
    const col = c.col;
    let j = i + c.len;
    const end = j >= toks.length || isConn(toks[j]) || toks[j].k === "comma";
    if (end) {
      if (kindOf(col) === "bool") return { sql: `${col.name} = ${boolLit(ctx, true)}`, next: j, eqOn: null };
      throw new ParseError(`What should ${col.name} be? For example: ${col.name} = 5, or ${col.name} over 5.`);
    }

    // null / not null phrases
    let n = anyPhrase(toks, j, NOTNULL_PHRASES);
    if (n) return { sql: kindOf(col) === "text" ? `(${col.name} IS NOT NULL AND ${col.name} <> '')` : `${col.name} IS NOT NULL`, next: j + n, eqOn: null };
    n = anyPhrase(toks, j, NULL_PHRASES);
    if (n) return { sql: kindOf(col) === "text" ? `(${col.name} IS NULL OR ${col.name} = '')` : `${col.name} IS NULL`, next: j + n, eqOn: null };

    // between
    const bi = phraseAt(toks, j, ["is", "between"]) ? 2 : phraseAt(toks, j, ["between"]) ? 1 : 0;
    if (bi) {
      j += bi;
      const a: Tok[] = [];
      while (j < toks.length && !(toks[j].k === "word" && toks[j].l === "and")) a.push(toks[j++]);
      if (j >= toks.length) throw new ParseError(`Use: ${col.name} between 10 and 20.`);
      j++;
      const b: Tok[] = [];
      while (j < toks.length && !isConn(toks[j])) b.push(toks[j++]);
      return { sql: `${col.name} BETWEEN ${toLiteral(ctx, col, a)} AND ${toLiteral(ctx, col, b)}`, next: j, eqOn: null };
    }

    // text matching
    for (const [phr, pat, neg] of [
      [NOTCONTAIN, "contains", true], [CONTAIN, "contains", false], [STARTS, "starts", false], [ENDS, "ends", false],
    ] as [string[][], "contains" | "starts" | "ends", boolean][]) {
      n = anyPhrase(toks, j, phr);
      if (n) {
        const v = readValue(ctx, toks, j + n);
        return { sql: likeSql(ctx, col, v.toks, pat, neg), next: v.next, eqOn: null };
      }
    }

    // IN lists
    n = anyPhrase(toks, j, INW);
    if (n) {
      j += n;
      if (toks[j]?.k === "lp") j++;
      const vals: string[] = [];
      let cur: Tok[] = [];
      const flush = () => { if (cur.length) { vals.push(toLiteral(ctx, col, cur)); cur = []; } };
      while (j < toks.length) {
        const t = toks[j];
        if (t.k === "rp") { j++; break; }
        if (t.k === "comma" || (t.k === "word" && t.l === "or")) { flush(); j++; continue; }
        if (t.k === "word" && t.l === "and") {
          if (colAt(ctx, toks, j + 1)) break;
          flush(); j++; continue;
        }
        cur.push(t); j++;
      }
      flush();
      if (vals.length === 0) throw new ParseError(`Give a list of values for ${col.name}, e.g. ${col.name} in 1, 2, 3.`);
      const lowered = kindOf(col) === "text" ? vals.map((v) => v.toLowerCase()) : vals;
      const lhs = kindOf(col) === "text" ? `LOWER(${col.name})` : col.name;
      return { sql: `${lhs} IN (${lowered.join(", ")})`, next: j, eqOn: null };
    }

    // symbol operator
    let op: string | null = null;
    if (toks[j].k === "op") {
      op = toks[j].l === "!=" ? "<>" : toks[j].l;
      j++;
    } else {
      for (const [phr, sym] of OPS) {
        if (phraseAt(toks, j, phr)) { op = sym; j += phr.length; break; }
      }
    }
    // no operator: "emp_id 13", "first_name nirbhay"
    if (op === null) op = "=";
    const v = readValue(ctx, toks, j);
    if (v.toks.length === 0) throw new ParseError(`Missing a value after ${col.name}.`);
    const sql = cmp(ctx, col, op, v.toks);
    const eqOn = op === "=" ? (col.is_primary_key ? "pk" : null) : null;
    return { sql, next: v.next, eqOn };
  }

  // bare id(s): 13  /  13, 14 and 15
  const t0 = toks[i];
  if (t0.k === "num") {
    const nums: Tok[] = [t0];
    let j = i + 1;
    while (j + 1 < toks.length && (toks[j].k === "comma" || isConn(toks[j])) && toks[j + 1].k === "num") { nums.push(toks[j + 1]); j += 2; }
    const id = idCol(ctx);
    if (!id) throw new ParseError(`This table has no ID column, so a bare number can't pick a row. Use: where <column> = <value>.`);
    if (nums.length === 1) {
      return { sql: `${id.name} = ${toLiteral(ctx, id, [t0])}`, next: j, eqOn: id.is_primary_key ? "pk" : null };
    }
    return { sql: `${id.name} IN (${nums.map((x) => toLiteral(ctx, id, [x])).join(", ")})`, next: j, eqOn: null };
  }

  // bare word(s) / quoted text = a name
  const nc = nameCol(ctx);
  if (!nc) throw new ParseError(`I can't tell which column holds names in ${ctx.table}. Use: where <column> = <value>.`);
  const words: Tok[] = [];
  let j = i;
  while (j < toks.length) {
    const t = toks[j];
    if (isConn(t) || t.k === "comma") break;
    if (t.k === "word" && t.l === "'s") { j++; continue; }
    if (words.length > 0) {
      const c2 = colAt(ctx, toks, j);
      if (c2 && (toks[j + c2.len]?.k === "op" || OPS.some(([p]) => phraseAt(toks, j + c2.len, p)))) break;
    }
    words.push(t); j++;
  }
  if (words.length === 0) throw new ParseError("I couldn't understand which rows you mean.");
  if (words.length === 1 && words[0].k === "word") {
    const adj = boolAdjective(ctx, words[0].raw);
    if (adj) return { sql: `${adj.col.name} = ${boolLit(ctx, adj.value)}`, next: j, eqOn: null };
  }
  return { sql: cmp(ctx, nc, "=", words), next: j, eqOn: "name" };
}

type CondResult = { sql: string; scope: "single" | "set"; all: boolean; empty: boolean };

function parseCond(ctx: Ctx, toks: Tok[]): CondResult {
  const terms: Term[] = [];
  const joins: ("AND" | "OR")[] = [];
  let all = false;
  let i = 0;
  const tableKey = norm(ctx.table);
  const tableSing = tableKey.endsWith("s") ? tableKey.slice(0, -1) : tableKey;
  while (i < toks.length) {
    const c = colAt(ctx, toks, i);
    const t = toks[i];
    if (!c) {
      if (t.k === "word" && ALLW.has(t.l)) { all = true; i++; continue; }
      if (t.k === "word" && (FILL.has(t.l) || norm(t.raw) === tableKey || norm(t.raw) === tableSing)) { i++; continue; }
      if (t.k === "comma") { i++; continue; }
      if (isConn(t)) { i++; continue; }
    }
    const term = parseTerm(ctx, toks, i);
    terms.push(term);
    i = term.next;
    if (i < toks.length && isConn(toks[i])) { joins.push(toks[i].l === "or" ? "OR" : "AND"); i++; }
    else if (i < toks.length && toks[i].k === "comma") { joins.push("AND"); i++; }
    else if (i < toks.length) joins.push("AND");
  }
  while (joins.length > 0 && joins.length >= terms.length) joins.pop();

  if (terms.length === 0) {
    return all ? { sql: "1 = 1", scope: "set", all: true, empty: false } : { sql: "", scope: "set", all: false, empty: true };
  }
  let sql: string;
  if (joins.includes("OR") && joins.includes("AND")) {
    const groups: string[][] = [[terms[0].sql]];
    joins.forEach((jn, idx) => {
      if (jn === "OR") groups.push([terms[idx + 1].sql]);
      else groups[groups.length - 1].push(terms[idx + 1].sql);
    });
    sql = groups.map((g) => (g.length > 1 ? `(${g.join(" AND ")})` : g[0])).join(" OR ");
  } else {
    sql = terms[0].sql;
    joins.forEach((jn, idx) => { sql += ` ${jn} ${terms[idx + 1].sql}`; });
  }
  const single = terms.length === 1 && !all && terms[0].eqOn !== null;
  return { sql, scope: single ? "single" : "set", all, empty: false };
}

/* =====================================================
   Politeness / verbs
===================================================== */
const POLITE: string[][] = [
  ["please"], ["kindly"], ["can", "you"], ["could", "you"], ["would", "you"], ["will", "you"], ["i", "want", "to"], ["i", "wanna"],
  ["i", "would", "like", "to"], ["i'd", "like", "to"], ["i", "need", "to"], ["lets"], ["let's"], ["go", "ahead", "and"], ["just"], ["now"], ["hey"], ["hi"],
];
function stripPoliteness(toks: Tok[]): Tok[] {
  let t = [...toks];
  let changed = true;
  while (changed && t.length) {
    changed = false;
    for (const p of POLITE) {
      if (phraseAt(t, 0, p)) { t = t.slice(p.length); changed = true; break; }
    }
  }
  while (t.length && t[t.length - 1].k === "word" && (t[t.length - 1].l === "please" || t[t.length - 1].l === "thanks")) t.pop();
  return t;
}

const SELECT_V = new Set(["show", "list", "display", "get", "find", "search", "select", "view", "see", "fetch", "give", "print", "lookup", "count", "how", "what", "whats", "which", "who", "whos", "total", "sum", "average", "avg", "mean", "min", "max", "minimum", "maximum", "highest", "lowest", "top", "bottom", "first", "last", "distinct", "unique", "number", "tell", "check", "read", "browse"]);
const INSERT_V = new Set(["add", "insert", "create", "new", "put", "register", "enroll", "append"]);
const UPDATE_V = new Set(["set", "change", "update", "modify", "edit", "fix", "correct", "replace"]);
const ARITH_UP = new Set(["increase", "raise", "boost", "bump", "grow", "hike", "increment"]);
const ARITH_DOWN = new Set(["decrease", "reduce", "lower", "cut", "subtract", "deduct", "decrement", "discount"]);
const ARITH_MULT: Record<string, number> = { double: 2, triple: 3, halve: 0.5 };
const DELETE_V = new Set(["delete", "remove", "erase", "drop", "clear", "wipe", "purge", "truncate", "destroy", "discard"]);
const ALL_VERBS = [...SELECT_V, ...INSERT_V, ...UPDATE_V, ...ARITH_UP, ...ARITH_DOWN, ...Object.keys(ARITH_MULT), ...DELETE_V, "rename", "undo", "redo"];

const EXAMPLES =
  `Try: "show all", "add first_name sara salary 4500", "set salary of 13 to 5000", "delete 13", "add column city text", or open the Guide for every command.`;

/* =====================================================
   Entry point
===================================================== */
export function parseCommand(text: string, ctx: Ctx): Intent {
  if (!ctx.table) throw new ParseError("Please select a table first.");
  let toks = stripPoliteness(tokenize(text));
  if (toks.length === 0) throw new ParseError("Type a command first.");
  const first = toks[0].k === "word" ? toks[0].l : "";
  const lowerAll = toks.map((t) => t.l).join(" ");

  if (first === "undo" || lowerAll === "go back" || lowerAll === "revert") return { kind: "undo" };
  if (first === "redo") return { kind: "redo" };

  if (first === "select" && /^\s*select\s[\s\S]+\sfrom\s/i.test(text)) return rawSelect(text);

  // "add 500 to salary of 13"
  if ((first === "add" || first === "raise" || first === "increase") && toks[1]?.k === "num" && toks[2]?.l === "to" && colAt(ctx, toks, 3)) {
    return parseUpdate(ctx, [toks[0], ...toks.slice(3), { k: "word", raw: "by", l: "by" }, toks[1]], "increase");
  }

  if (first === "rename") return parseRename(ctx, toks.slice(1));

  if (INSERT_V.has(first) && first !== "new") {
    let k = 1;
    while (toks[k] && toks[k].k === "word" && ["a", "an", "new", "the", "another", "one"].includes(toks[k].l)) k++;
    const w = toks[k]?.l;
    if (w === "column" || w === "field" || w === "col") return parseAddColumn(ctx, toks.slice(k + 1));
    if (w === "table") throw new ParseError(`Creating tables isn't supported yet. Use your database tool for that. ${EXAMPLES}`);
    return parseInsert(ctx, toks.slice(1));
  }
  if (first === "new") return parseInsert(ctx, toks.slice(1));

  if (UPDATE_V.has(first)) return parseUpdate(ctx, toks, first);
  if (ARITH_UP.has(first) || ARITH_DOWN.has(first) || first in ARITH_MULT) return parseUpdate(ctx, toks, first);

  if (DELETE_V.has(first)) return parseDelete(ctx, toks, first);

  if (SELECT_V.has(first)) return parseSelect(ctx, toks, text);

  // unknown first word: typo? otherwise treat as a (read-only) search
  let bestV = ""; let bestD = 99;
  for (const v of ALL_VERBS) { const d = levenshtein(first, v); if (d < bestD) { bestD = d; bestV = v; } }
  if (first.length >= 3 && bestD <= (first.length >= 6 ? 2 : 1) && !colAt(ctx, toks, 0)) {
    throw new ParseError(`I don't know the word "${toks[0].raw}". Did you mean "${bestV}"? ${EXAMPLES}`);
  }
  return parseSelect(ctx, toks, text);
}

/* =====================================================
   SELECT
===================================================== */
function rawSelect(text: string): Intent {
  const clean = text.trim().replace(/;+\s*$/, "");
  const stripped = clean.replace(/'(?:[^']|'')*'/g, "''").replace(/"[^"]*"/g, '""');
  if (stripped.includes(";")) throw new ParseError("Only one statement at a time, please.");
  if (/\b(insert|update|delete|drop|alter|truncate|create|grant|revoke|exec|execute|call|copy|attach|pragma|into|vacuum|replace|merge|set)\b/i.test(stripped))
    throw new ParseError("Raw SQL here is read-only: only plain SELECT statements are allowed.");
  const sql = /\blimit\s+\d+/i.test(stripped) ? clean : `${clean} LIMIT 500`;
  return { kind: "select", sql: sql + ";", title: clean.length > 70 ? clean.slice(0, 70) + "..." : clean };
}

const SEL_LEAD = new Set(["show", "list", "display", "get", "find", "search", "select", "view", "see", "fetch", "give", "print", "lookup", "me", "all", "the", "of", "what", "whats", "which", "who", "whos", "are", "is", "there", "do", "we", "have", "any", "tell", "about", "rows", "row", "records", "record", "users", "user", "employees", "employee", "entries", "from", "in", "table", "check", "read", "browse", "everything", "every", "a", "an", "for", "to", "us", "my", "our", "data", "has", "had", "does", "with"]);
const COND_START = new Set(["where", "whose", "with", "that", "having", "if", "when", "whenever", "who", "which"]);
const LIMIT_STOP = new Set(["order", "ordered", "sort", "sorted", "limit", "group", "grouped"]);

function hasOpAt(toks: Tok[], j: number): boolean {
  const t = toks[j];
  if (!t) return false;
  if (t.k === "op") return true;
  if (anyPhrase(toks, j, [...NULL_PHRASES, ...NOTNULL_PHRASES, ...NOTCONTAIN, ...CONTAIN, ...STARTS, ...ENDS, ...INW, ["between"], ["is", "between"]])) return true;
  return OPS.some(([p]) => phraseAt(toks, j, p) && !(p.length === 1 && ["as", "named", "called", "are"].includes(p[0])));
}

const NOT_VALUE_WORDS = new Set(["and", "or", "by", "per", "each", "sorted", "ordered", "order", "sort", "desc", "asc", "descending", "ascending", "top", "bottom", "first", "last", "limit", "group", "grouped", "distinct", "unique", "of", "from", "in", "for", "to", "as", "at", "on", "the", "a", "an", "where", "whose", "with", "that", "having", "if", "when", "whenever", "who", "which", "'s", "is", "are"]);
// "show city paris": a column directly followed by a value means "city = paris", not a projection
function valueFollows(ctx: Ctx, toks: Tok[], j: number): boolean {
  const t = toks[j];
  if (!t) return false;
  if (t.k === "comma" || t.k === "op" || t.k === "lp" || t.k === "rp") return false;
  if (t.k === "word" && (NOT_VALUE_WORDS.has(t.l) || SEL_LEAD.has(t.l))) return false;
  return !colAt(ctx, toks, j);
}

type AggFn = "COUNT" | "SUM" | "AVG" | "MIN" | "MAX";

function parseSelect(ctx: Ctx, toks: Tok[], original: string): Intent {
  const first = toks[0].k === "word" ? toks[0].l : "";
  const rowIntent = ["show", "list", "display", "get", "find", "search", "view", "see", "fetch", "give", "print", "lookup", "who", "which", "whos", "tell", "check", "read", "browse"].includes(first);
  const t = toks;
  let agg = null as AggFn | null;
  let aggWord = "";
  let aggCol = null as Col | null;
  let groupCol = null as Col | null;
  let distinct = false;
  let limit = null as number | null;
  let topKind = null as "top" | "bottom" | "first" | "last" | null;
  const cols: Col[] = [];
  const order: { col: Col; dir: "ASC" | "DESC" }[] = [];
  let condToks: Tok[] = [];
  const loose: Tok[] = [];
  const tableKey = norm(ctx.table);
  const tableSing = tableKey.endsWith("s") ? tableKey.slice(0, -1) : tableKey;

  const setAgg = (fn: AggFn, word: string) => { if (!agg) { agg = fn; aggWord = word; } };
  let i = 0;
  while (i < t.length) {
    const tk = t[i];
    const l = tk.k === "word" ? tk.l : "";

    if (l === "limit" && t[i + 1]?.k === "num") { limit = t[i + 1].v ?? null; i += 2; continue; }
    if ((l === "top" || l === "first" || l === "bottom" || l === "last") && t[i + 1]?.k === "num") {
      topKind = l as typeof topKind; limit = t[i + 1].v ?? null; i += 2; continue;
    }
    if ((l === "top" || l === "bottom") && !limit) { topKind = l as typeof topKind; limit = 1; i++; continue; }

    if (["order", "ordered", "sort", "sorted", "sorting"].includes(l)) {
      i++;
      if (t[i]?.l === "by") i++;
      while (i < t.length) {
        const c = colAt(ctx, t, i);
        if (!c) {
          if (t[i]?.k === "comma" || t[i]?.l === "and") { i++; continue; }
          break;
        }
        i += c.len;
        let dir: "ASC" | "DESC" = "ASC";
        const nxt = t[i]?.l;
        if (nxt === "desc" || nxt === "descending") { dir = "DESC"; i++; }
        else if (nxt === "asc" || nxt === "ascending") { i++; }
        else if (phraseAt(t, i, ["highest", "first"]) || phraseAt(t, i, ["largest", "first"]) || phraseAt(t, i, ["newest", "first"]) || phraseAt(t, i, ["z", "to", "a"])) { dir = "DESC"; i += nxt === "z" ? 3 : 2; }
        else if (phraseAt(t, i, ["lowest", "first"]) || phraseAt(t, i, ["smallest", "first"]) || phraseAt(t, i, ["oldest", "first"]) || phraseAt(t, i, ["a", "to", "z"])) { i += nxt === "a" ? 3 : 2; }
        order.push({ col: c.col, dir });
      }
      continue;
    }
    if ((l === "group" || l === "grouped") && t[i + 1]?.l === "by") {
      const c = colAt(ctx, t, i + 2);
      if (!c) throw new ParseError(`Group by which column? Columns: ${colList(ctx)}.`);
      groupCol = c.col; i += 2 + c.len; continue;
    }
    if (l === "how" && t[i + 1]?.l === "many") { setAgg("COUNT", "count"); i += 2; continue; }
    if (l === "number" && t[i + 1]?.l === "of") { setAgg("COUNT", "count"); i += 2; continue; }
    if (l === "count" || l === "counts") { setAgg("COUNT", "count"); i++; continue; }
    if (l === "sum") { setAgg("SUM", "sum"); i++; continue; }
    if (l === "total") { setAgg("SUM", "total"); i++; continue; }
    if (l === "average" || l === "avg" || l === "mean") { setAgg("AVG", "average"); i++; continue; }
    if (["min", "minimum", "lowest", "smallest", "least"].includes(l)) { setAgg("MIN", l); i++; continue; }
    if (["max", "maximum", "highest", "largest", "biggest", "most"].includes(l)) { setAgg("MAX", l); i++; continue; }
    if (l === "distinct" || l === "unique") { distinct = true; i++; continue; }

    // grouping: "... by department", "per city", "for each city", "of each city"
    if (agg && (l === "by" || l === "per" || l === "each" || (l === "for" && t[i + 1]?.l === "each"))) {
      let k = i + 1;
      if (l === "for") k++;
      if (t[k]?.l === "each") k++;
      const c = colAt(ctx, t, k);
      if (!c) throw new ParseError(`Group by which column? Columns: ${colList(ctx)}.`);
      groupCol = c.col; i = k + c.len; continue;
    }

    if (COND_START.has(l) && i > 0) {
      let k = i + 1;
      const seg: Tok[] = [];
      while (k < t.length && !(t[k].k === "word" && LIMIT_STOP.has(t[k].l))) {
        if ((t[k].l === "top" || t[k].l === "first") && t[k + 1]?.k === "num") break;
        seg.push(t[k]); k++;
      }
      condToks = condToks.concat(seg); i = k; continue;
    }

    if (l === "by" && !agg) {
      const oc = colAt(ctx, t, i + 1);
      if (oc) { order.push({ col: oc.col, dir: topKind === "top" ? "DESC" : "ASC" }); i += 1 + oc.len; continue; }
    }

    const c = colAt(ctx, t, i);
    if (c && i > 0 && (hasOpAt(t, i + c.len) || valueFollows(ctx, t, i + c.len))) {
      let k = i;
      const seg: Tok[] = [];
      while (k < t.length && !(t[k].k === "word" && LIMIT_STOP.has(t[k].l))) {
        if ((t[k].l === "top" || t[k].l === "first") && t[k + 1]?.k === "num") break;
        seg.push(t[k]); k++;
      }
      condToks = condToks.concat(seg); i = k; continue;
    }
    if (c) {
      if (agg && agg !== "COUNT" && !aggCol) aggCol = c.col;
      else if (!cols.includes(c.col)) cols.push(c.col);
      i += c.len; continue;
    }
    if (l && (SEL_LEAD.has(l) || norm(tk.raw) === tableKey || norm(tk.raw) === tableSing)) { i++; continue; }
    if (tk.k === "comma" || l === "and") { i++; continue; }
    loose.push(tk); i++;
  }

  if (condToks.length === 0 && loose.length > 0) condToks = loose;
  let where = "";
  if (condToks.length) {
    const cr = parseCond(ctx, condToks);
    if (!cr.empty) where = cr.sql;
  }
  const whereSql = where ? ` WHERE ${where}` : "";
  const cap = (n: number | null, dflt: number) => Math.max(1, Math.min(n ?? dflt, 1000));
  const title = original.trim().length > 70 ? original.trim().slice(0, 70) + "..." : original.trim();

  // superlative rows: "who has the highest salary", "show lowest salary"
  if (agg && (agg === "MAX" || agg === "MIN") && rowIntent && (aggCol || cols.length) && !groupCol) {
    const oc = (aggCol || cols[0]) as Col;
    const dir = agg === "MAX" ? "DESC" : "ASC";
    return { kind: "select", sql: `SELECT * FROM ${ctx.table}${whereSql} ORDER BY ${oc.name} ${dir} LIMIT ${cap(limit, 1)};`, title };
  }

  if (agg) {
    let expr: string;
    let alias: string;
    const a: AggFn = agg;
    if (a === "COUNT") { expr = "COUNT(*)"; alias = "row_count"; }
    else {
      if (!aggCol && aggWord === "total") { expr = "COUNT(*)"; alias = "row_count"; }
      else {
        if (!aggCol) throw new ParseError(`${aggWord} of which column? Example: "average salary". Columns: ${colList(ctx)}.`);
        if (kindOf(aggCol) !== "num") throw new ParseError(`${aggCol.name} isn't a number column, so I can't take its ${aggWord}.`);
        expr = `${a}(${aggCol.name})`;
        alias = `${aggWord === "total" ? "total" : a.toLowerCase()}_${aggCol.name}`;
      }
    }
    if (groupCol) {
      const ord = alias === "row_count" ? `${alias} DESC` : groupCol.name;
      return { kind: "select", sql: `SELECT ${groupCol.name}, ${expr} AS ${alias} FROM ${ctx.table}${whereSql} GROUP BY ${groupCol.name} ORDER BY ${ord} LIMIT ${cap(limit, 200)};`, title };
    }
    return { kind: "select", sql: `SELECT ${expr} AS ${alias} FROM ${ctx.table}${whereSql};`, title };
  }

  // plain row listing
  let orderSql = "";
  if (topKind === "top" || topKind === "bottom") {
    const oc = order[0]?.col || cols.find((c) => kindOf(c) === "num") || cols[0];
    if (!oc) throw new ParseError(`${topKind} by which column? Example: "top 5 by salary".`);
    orderSql = ` ORDER BY ${oc.name} ${topKind === "top" ? "DESC" : "ASC"}`;
  } else if (order.length) {
    orderSql = ` ORDER BY ${order.map((o) => `${o.col.name} ${o.dir}`).join(", ")}`;
  } else if (topKind === "last") {
    const id = idCol(ctx);
    if (id) orderSql = ` ORDER BY ${id.name} DESC`;
  } else if (topKind === "first") {
    const id = idCol(ctx);
    if (id) orderSql = ` ORDER BY ${id.name} ASC`;
  }
  const proj = cols.length ? cols.map((c) => c.name).join(", ") : "*";
  if (distinct && cols.length === 0) throw new ParseError(`Distinct values of which column? Example: "distinct city". Columns: ${colList(ctx)}.`);
  return { kind: "select", sql: `SELECT ${distinct ? "DISTINCT " : ""}${proj} FROM ${ctx.table}${whereSql}${orderSql} LIMIT ${cap(limit, 200)};`, title };
}

/* =====================================================
   INSERT
===================================================== */
const MARKERS_IN = new Set(["is", "are", "as", "to", "equals", "=", "of", "be", "with"]);
const INS_FILL = new Set(["a", "an", "new", "another", "the", "one", "user", "users", "employee", "employees", "person", "member", "customer", "row", "record", "entry", "item", "into", "in", "to", "with", "values", "and", "also", "from"]);

function parseInsert(ctx: Ctx, toks: Tok[]): Intent {
  const columns: string[] = [];
  const values: string[] = [];
  const tableKey = norm(ctx.table);
  let i = 0;
  const push = (col: Col, vt: Tok[]) => {
    if (columns.includes(col.name)) throw new ParseError(`You gave ${col.name} twice.`);
    columns.push(col.name);
    values.push(toLiteral(ctx, col, vt));
  };
  while (i < toks.length) {
    const t = toks[i];
    if (t.k === "comma") { i++; continue; }
    const c = colAt(ctx, toks, i);
    if (!c) {
      const l = t.k === "word" ? t.l : "";
      if (l === "named" || l === "called") {
        const nc = nameCol(ctx);
        if (!nc) throw new ParseError(`I can't tell which column holds names. Use: first_name john.`);
        const vt: Tok[] = [];
        let j = i + 1;
        while (j < toks.length && !colAt(ctx, toks, j) && !isConn(toks[j]) && toks[j].k !== "comma") vt.push(toks[j++]);
        if (!vt.length) throw new ParseError(`Missing the name after "${l}".`);
        push(nc, vt); i = j; continue;
      }
      if (l && (INS_FILL.has(l) || norm(t.raw) === tableKey || norm(t.raw) === (tableKey.endsWith("s") ? tableKey.slice(0, -1) : tableKey))) { i++; continue; }
      throw unknownColumn(ctx, t.raw);
    }
    i += c.len;
    while (i < toks.length && (toks[i].k === "op" && toks[i].l === "=" || (toks[i].k === "word" && MARKERS_IN.has(toks[i].l)))) i++;
    const vt: Tok[] = [];
    while (i < toks.length) {
      const x = toks[i];
      if (isConn(x) || x.k === "comma") break;
      if (vt.length > 0 && colAt(ctx, toks, i)) break;
      vt.push(x); i++;
    }
    if (vt.length === 0) {
      if (kindOf(c.col) === "bool") { push(c.col, [{ k: "word", raw: "true", l: "true" }]); continue; }
      throw new ParseError(`Missing a value for ${c.col.name}. Example: add ${c.col.name} <value>.`);
    }
    push(c.col, vt);
  }
  if (columns.length === 0) throw new ParseError(`Say which columns to fill. Example: add first_name sara salary 4500. Columns: ${colList(ctx)}.`);
  return { kind: "insert", table: ctx.table, columns, values, sql: `INSERT INTO ${ctx.table} (${columns.join(", ")}) VALUES (${values.join(", ")});` };
}

/* =====================================================
   UPDATE
===================================================== */
const VAL_STOP = new Set(["where", "whose", "when", "if", "for", "of", "whenever"]);

function parseUpdate(ctx: Ctx, toks: Tok[], verb: string): Intent {
  const up = ARITH_UP.has(verb);
  const down = ARITH_DOWN.has(verb);
  const mult = ARITH_MULT[verb];
  const arith = up || down || mult !== undefined;
  const t = toks.slice(1);
  const sets: SetItem[] = [];
  const loose: Tok[] = [];
  const ofToks: Tok[] = [];
  let condToks: Tok[] = [];
  const hasExplicitMarker = t.some((x) => (x.k === "op" && x.l === "=") || (x.k === "word" && (x.l === "to" || x.l === "by" || x.l === "as")));

  const markerAt = (j: number): "to" | "by" | null => {
    const x = t[j];
    if (!x) return null;
    if (x.k === "op" && x.l === "=") return "to";
    if (x.k === "word" && (x.l === "to" || x.l === "as")) return "to";
    if (x.k === "word" && x.l === "by") return "by";
    return null;
  };

  const addSet = (col: Col, marker: "to" | "by" | "none", vt: Tok[]) => {
    if (sets.some((s) => s.col === col.name)) throw new ParseError(`You set ${col.name} twice.`);
    if (col.is_primary_key) throw new ParseError(`${col.name} is the primary key. It can't be changed with a command.`);
    if (mult !== undefined && marker === "none") { sets.push({ col: col.name, mult }); return; }
    if (marker === "by") {
      if (kindOf(col) !== "num") throw new ParseError(`${col.name} isn't a number column, so I can't ${verb} it by an amount.`);
      const n = vt[0];
      if (!n || n.k !== "num" || n.v === undefined || vt.length !== 1) throw new ParseError(`Say the amount as a number, e.g. "${verb} ${col.name} by 500" or "by 10%".`);
      const sign = down ? -1 : 1;
      if (n.pct) sets.push({ col: col.name, mult: 1 + (sign * n.v) / 100 });
      else sets.push({ col: col.name, add: sign * n.v });
      return;
    }
    if (vt.length === 0) throw new ParseError(`Missing the new value for ${col.name}. Example: set ${col.name} of 13 to 5.`);
    sets.push({ col: col.name, literal: toLiteral(ctx, col, vt) });
  };

  let i = 0;
  while (i < t.length) {
    const c = colAt(ctx, t, i);
    if (c) {
      let j = i + c.len;
      const nl = t[j]?.k === "word" ? t[j].l : "";
      let targetFound = false;
      if (["of", "for", "in", "on", "where"].includes(nl)) {
        let m = j + 1;
        while (m < t.length && !markerAt(m)) m++;
        if (m < t.length) { ofToks.push(...t.slice(j + 1, m)); j = m; targetFound = true; }
        else if (mult !== undefined) { ofToks.push(...t.slice(j + 1)); addSet(c.col, "none", []); i = t.length; continue; }
        else throw new ParseError(`Say the new value with "to", e.g. set ${c.col.name} of 13 to 5.`);
      }
      const mk = markerAt(j);
      if (mk) {
        j++;
        const vs = j;
        while (j < t.length) {
          const x = t[j];
          if (x.k === "word" && VAL_STOP.has(x.l)) break;
          if (x.k === "word" && x.l === "and" && colAt(ctx, t, j + 1) && markerOrImplicit(ctx, t, j + 1 + (colAt(ctx, t, j + 1) as { len: number }).len, hasExplicitMarker, markerAt)) break;
          if (x.k === "comma" && colAt(ctx, t, j + 1)) break;
          j++;
        }
        addSet(c.col, mk, t.slice(vs, j));
        i = j;
        if (t[i]?.k === "comma" || (t[i]?.k === "word" && t[i].l === "and")) i++;
        continue;
      }
      if (mult !== undefined && !targetFound) { addSet(c.col, "none", []); i = j; continue; }
      // implicit marker: "set salary 5000 where id 13"
      if (!hasExplicitMarker && !arith && (t[j]?.k === "num" || t[j]?.k === "str")) {
        const vs = j;
        j++;
        while (j < t.length && !(t[j].k === "word" && VAL_STOP.has(t[j].l)) && !isConn(t[j]) && t[j].k !== "comma") j++;
        addSet(c.col, "to", t.slice(vs, j));
        i = j;
        if (t[i]?.k === "comma" || isConn(t[i])) i++;
        continue;
      }
      loose.push(...t.slice(i, i + c.len));
      i += c.len; continue;
    }
    const x = t[i];
    if (x.k === "word" && VAL_STOP.has(x.l)) { condToks = t.slice(i + 1); break; }
    loose.push(x); i++;
  }

  if (sets.length === 0) {
    throw new ParseError(`I couldn't tell what to change. Example: set salary of 13 to 5000, or "increase salary by 10% for all". Columns: ${colList(ctx)}.`);
  }

  const parts: Tok[] = [];
  const andTok: Tok = { k: "word", raw: "and", l: "and" };
  for (const grp of [loose, ofToks, condToks]) {
    if (grp.length) { if (parts.length) parts.push(andTok); parts.push(...grp); }
  }
  const cr = parseCond(ctx, parts);
  if (cr.empty) throw new ParseError(`Which rows? Add "of 13", "where salary > 5000", or "all" to change every row.`);

  const exprs = sets.map((s) => {
    const col = ctx.columns.find((c) => c.name === s.col) as Col;
    if (s.literal !== undefined) return `${s.col} = ${s.literal}`;
    const base = s.mult !== undefined ? `${s.col} * ${numStr(Number(s.mult.toFixed(6)))}` : `${s.col} + ${numStr(s.add as number)}`;
    const isInt = /int|serial/i.test(col.data_type) && !/point/i.test(col.data_type);
    return `${s.col} = ${isInt ? `ROUND(${base})` : base}`;
  });
  return {
    kind: "update", table: ctx.table, sets, where: cr.sql, scope: cr.scope,
    sql: `UPDATE ${ctx.table} SET ${exprs.join(", ")} WHERE ${cr.sql};`,
  };
}

function markerOrImplicit(_ctx: Ctx, t: Tok[], j: number, hasExplicit: boolean, markerAt: (j: number) => "to" | "by" | null): boolean {
  if (markerAt(j)) return true;
  if (!hasExplicit && (t[j]?.k === "num" || t[j]?.k === "str")) return true;
  return false;
}

/* =====================================================
   DELETE
===================================================== */
function parseDelete(ctx: Ctx, toks: Tok[], verb: string): Intent {
  let k = 1;
  while (toks[k] && toks[k].k === "word" && ["the", "a", "an", "this"].includes(toks[k].l)) k++;
  const w = toks[k]?.l;
  if (w === "column" || w === "field" || w === "col") return parseDropColumn(ctx, toks.slice(k + 1));
  if (w === "table" && (verb === "drop" || verb === "delete" || verb === "remove" || verb === "destroy"))
    throw new ParseError("Dropping a whole table is not available here because it can't be undone safely. To empty a table, say \"delete all\".");
  if (w === "database" || w === "db") throw new ParseError("Dropping a database is not available here because it can't be undone.");

  const rest = toks.slice(1);
  const cr = parseCond(ctx, rest);
  const wipeVerb = ["truncate", "clear", "wipe", "purge"].includes(verb);
  if (cr.empty) {
    if (wipeVerb) return { kind: "delete", table: ctx.table, where: "1 = 1", scope: "set", sql: `DELETE FROM ${ctx.table} WHERE 1 = 1;` };
    throw new ParseError(`Which rows should I ${verb}? Examples: ${verb} 13 / ${verb} nirbhay / ${verb} where salary < 1000 / ${verb} all.`);
  }
  return { kind: "delete", table: ctx.table, where: cr.sql, scope: cr.scope, sql: `DELETE FROM ${ctx.table} WHERE ${cr.sql};` };
}

/* =====================================================
   ALTER: add / drop / rename column
===================================================== */
function parseDropColumn(ctx: Ctx, toks: Tok[]): Intent {
  let i = 0;
  while (toks[i] && toks[i].k === "word" && ["the", "a", "named", "called", "from"].includes(toks[i].l)) i++;
  const c = colAt(ctx, toks, i);
  if (!c) {
    const w = toks[i]?.raw || "";
    if (!w) throw new ParseError(`Which column? Example: drop column city. Columns: ${colList(ctx)}.`);
    throw unknownColumn(ctx, w);
  }
  return { kind: "dropColumn", table: ctx.table, name: c.col.name, sql: `ALTER TABLE ${ctx.table} DROP COLUMN ${c.col.name};` };
}

const TYPE_START = new Set(["as", "of", "type", "with", "default", "not", "text", "string", "varchar", "char", "int", "integer", "number", "numeric", "decimal", "float", "double", "real", "bool", "boolean", "date", "datetime", "timestamp", "time", "json", "uuid", "bigint", "smallint", "money", "long", "paragraph", "that", "which", "storing", "holding", "for"]);

const KNOWN_TYPES = ["text", "string", "varchar", "integer", "number", "numeric", "decimal", "float", "double", "boolean", "date", "datetime", "timestamp", "bigint", "smallint", "money", "json", "uuid"];

function validName(ctx: Ctx, raw: string): string {
  const name = raw.trim().replace(/\s+/g, "_");
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new ParseError(`"${raw}" can't be a column name. Use letters, numbers and underscores, starting with a letter.`);
  if (name.length > 60) throw new ParseError("That column name is too long.");
  if (ctx.columns.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new ParseError(`Column "${name}" already exists in ${ctx.table}.`);
  return name;
}

function parseType(ctx: Ctx, toks: Tok[]): { type: string; extra: string } {
  const words = toks.filter((t) => !(t.k === "word" && ["as", "of", "type", "with", "a", "an", "the", "that", "which", "stores", "holds", "storing", "holding", "datatype", "data", "for"].includes(t.l)));
  const e = ctx.engine;
  let extra = "";
  // default / not null
  const di = words.findIndex((t) => t.k === "word" && t.l === "default");
  let typeToks = words;
  if (di !== -1) {
    const dv = words.slice(di + 1).filter((t) => !(t.k === "word" && t.l === "not"));
    typeToks = words.slice(0, di);
    const dtext = joinTokens(dv);
    if (dtext) {
      const n = Number(dtext);
      const b = boolWord(dtext.toLowerCase());
      extra += ` DEFAULT ${dv.length === 1 && dv[0].k === "num" ? numStr(dv[0].v as number) : Number.isFinite(n) && dtext !== "" ? dtext : b !== null && /^(true|false)$/i.test(dtext) ? boolLit(ctx, b) : quote(ctx, dtext)}`;
    }
  }
  if (words.some((t, idx) => t.k === "word" && t.l === "not" && words[idx + 1]?.l === "null")) extra = " NOT NULL" + extra;
  typeToks = typeToks.filter((t, idx) => !(t.k === "word" && (t.l === "not" || (t.l === "null" && typeToks[idx - 1]?.l === "not"))));

  const s = joinTokens(typeToks).toLowerCase();
  if (!s) return { type: e === "sqlite" ? "TEXT" : "VARCHAR(255)", extra };
  const sized = s.match(/^(varchar|char|text|string)\s*\(?\s*(\d{1,4})\s*\)?$/);
  if (sized) return { type: e === "sqlite" ? "TEXT" : `VARCHAR(${sized[2]})`, extra };
  const dec = s.match(/^(decimal|numeric|money)\s*\(?\s*(\d+)\s*,?\s*(\d+)?\s*\)?$/);
  if (dec) return { type: e === "sqlite" ? "REAL" : `DECIMAL(${dec[2]},${dec[3] || 2})`, extra };
  const first = s.split(/\s+/)[0];
  if (/^(long|paragraph)/.test(s) || ["longtext", "notes", "description", "paragraph", "blob"].includes(first)) return { type: "TEXT", extra };
  if (["text", "string", "varchar", "char", "words", "name", "email", "phone"].includes(first)) return { type: e === "sqlite" ? "TEXT" : "VARCHAR(255)", extra };
  if (["bigint", "long"].includes(first)) return { type: e === "sqlite" ? "INTEGER" : "BIGINT", extra };
  if (["smallint"].includes(first)) return { type: e === "sqlite" ? "INTEGER" : "SMALLINT", extra };
  if (["int", "integer", "number", "numeric", "whole", "count", "age", "year"].includes(first)) return { type: e === "sqlite" ? "INTEGER" : "INT", extra };
  if (["decimal", "money", "price", "amount", "currency", "cost"].includes(first)) return { type: e === "sqlite" ? "REAL" : "DECIMAL(12,2)", extra };
  if (["float", "double", "real", "fraction"].includes(first)) return { type: e === "sqlite" ? "REAL" : e === "mysql" ? "DOUBLE" : "DOUBLE PRECISION", extra };
  if (["bool", "boolean", "flag", "yes", "true"].includes(first)) return { type: "BOOLEAN", extra };
  if (first === "date") return { type: "DATE", extra };
  if (first === "time") return { type: "TIME", extra };
  if (["datetime", "timestamp"].includes(first)) return { type: e === "mysql" ? "DATETIME" : "TIMESTAMP", extra };
  if (first === "uuid") return { type: e === "postgres" ? "UUID" : "VARCHAR(36)", extra };
  if (first === "json") return { type: e === "postgres" ? "JSONB" : e === "mysql" ? "JSON" : "TEXT", extra };
  throw new ParseError(`I don't know the type "${s}". Use text, number, decimal, boolean, date, timestamp, json or uuid.`);
}

function parseAddColumn(ctx: Ctx, toks: Tok[]): Intent {
  let i = 0;
  while (toks[i] && toks[i].k === "word" && ["named", "called", "the", "a", "an"].includes(toks[i].l)) i++;
  const nameToks: Tok[] = [];
  if (toks[i]?.k === "str") { nameToks.push(toks[i]); i++; }
  else {
    while (i < toks.length && toks[i].k === "word" && (nameToks.length === 0 || !TYPE_START.has(toks[i].l))) { nameToks.push(toks[i]); i++; }
  }
  if (nameToks.length === 0) throw new ParseError(`What should the column be called? Example: add column city text.`);
  if (nameToks.length > 3) throw new ParseError("That column name has too many words. Use 1 to 3 words, e.g. add column home city text.");
  if (nameToks.length > 1) {
    const lastWord = nameToks[nameToks.length - 1].l;
    for (const ty of KNOWN_TYPES) {
      if (lastWord.length >= 4 && levenshtein(lastWord, ty) <= 1 && lastWord !== ty) {
        throw new ParseError(`Is "${nameToks[nameToks.length - 1].raw}" meant to be a type? Did you mean "${ty}"? Example: add column ${nameToks[0].raw} ${ty}.`);
      }
    }
  }
  const name = validName(ctx, nameToks.map((t) => t.raw).join(" "));
  const ty = parseType(ctx, toks.slice(i));
  return { kind: "addColumn", table: ctx.table, name, sql: `ALTER TABLE ${ctx.table} ADD COLUMN ${name} ${ty.type}${ty.extra};` };
}

function parseRename(ctx: Ctx, toks: Tok[]): Intent {
  let i = 0;
  if (toks[i]?.l === "table") throw new ParseError("Renaming tables isn't supported yet. Rename columns with: rename column old to new.");
  if (toks[i]?.l === "column" || toks[i]?.l === "field") i++;
  const c = colAt(ctx, toks, i);
  if (!c) {
    const w = toks[i]?.raw;
    if (!w) throw new ParseError("Example: rename column city to town.");
    throw unknownColumn(ctx, w);
  }
  i += c.len;
  if (!(toks[i]?.l === "to" || toks[i]?.l === "as")) throw new ParseError(`Say the new name: rename column ${c.col.name} to <new name>.`);
  i++;
  const nameToks = toks.slice(i).filter((t) => t.k === "word" || t.k === "str" || t.k === "num");
  if (nameToks.length === 0) throw new ParseError("What should the new name be?");
  const to = validName({ ...ctx, columns: ctx.columns.filter((x) => x !== c.col) }, nameToks.map((t) => t.raw).join(" "));
  return { kind: "renameColumn", table: ctx.table, from: c.col.name, to, sql: `ALTER TABLE ${ctx.table} RENAME COLUMN ${c.col.name} TO ${to};` };
}
