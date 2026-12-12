// hashing.ts
// VerbaDB hashing engine: digests, salts, peppers, HMAC and password-hashing functions.
// Pure TypeScript (no React, no Tauri). Runs in the app's webview and in Node for tests.
//
// Install once in your project:   npm i @noble/hashes bcryptjs
//
// Overview
//   * FAST digests (md5, sha1, sha2, sha3, blake2/3, ripemd160, keccak256): good for checksums and fingerprints,
//     NOT for passwords, because they are cheap to brute-force.
//   * PASSWORD hashes (argon2id/i/d, bcrypt, scrypt, pbkdf2): slow on purpose, salted automatically, the result is
//     one self-contained string (salt + settings + hash), so it can be verified later with just the password.
//   * SALT: random per value, so identical passwords give different hashes. Stored in a separate salt column if the
//     table has one, otherwise embedded in the value ("$sha256$s=...$digest").
//   * PEPPER: a secret kept OUTSIDE the database. The password is first run through HMAC-SHA256 keyed with the pepper.
//   * HMAC: a keyed hash (needs a key instead of a salt).

import { md5, sha1, ripemd160 } from "@noble/hashes/legacy.js";
import { sha224, sha256, sha384, sha512, sha512_256 } from "@noble/hashes/sha2.js";
import { sha3_224, sha3_256, sha3_384, sha3_512, keccak_256 } from "@noble/hashes/sha3.js";
import { blake2b, blake2s } from "@noble/hashes/blake2.js";
import { blake3 } from "@noble/hashes/blake3.js";
import { hmac } from "@noble/hashes/hmac.js";
import { argon2idAsync, argon2iAsync, argon2dAsync } from "@noble/hashes/argon2.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import bcrypt from "bcryptjs";

export class HashError extends Error {}

/* =====================================================
   Algorithm catalogue
===================================================== */
type Digest = (data: Uint8Array) => Uint8Array;

const FAST: Record<string, { fn: Digest; bytes: number; note: string }> = {
  md5: { fn: md5, bytes: 16, note: "broken: checksums only" },
  sha1: { fn: sha1, bytes: 20, note: "broken: checksums only" },
  sha224: { fn: sha224, bytes: 28, note: "fast digest" },
  sha256: { fn: sha256, bytes: 32, note: "fast digest" },
  sha384: { fn: sha384, bytes: 48, note: "fast digest" },
  sha512: { fn: sha512, bytes: 64, note: "fast digest" },
  "sha512-256": { fn: sha512_256, bytes: 32, note: "fast digest" },
  "sha3-224": { fn: sha3_224, bytes: 28, note: "fast digest" },
  "sha3-256": { fn: sha3_256, bytes: 32, note: "fast digest" },
  "sha3-384": { fn: sha3_384, bytes: 48, note: "fast digest" },
  "sha3-512": { fn: sha3_512, bytes: 64, note: "fast digest" },
  keccak256: { fn: keccak_256, bytes: 32, note: "fast digest (Ethereum style)" },
  blake2b: { fn: (d) => blake2b(d), bytes: 64, note: "fast digest" },
  blake2s: { fn: (d) => blake2s(d), bytes: 32, note: "fast digest" },
  blake3: { fn: (d) => blake3(d), bytes: 32, note: "fast digest" },
  ripemd160: { fn: ripemd160, bytes: 20, note: "fast digest" },
};

const HMAC_BASE: Record<string, { hash: Parameters<typeof hmac>[0]; bytes: number }> = {
  md5: { hash: md5, bytes: 16 },
  sha1: { hash: sha1, bytes: 20 },
  sha256: { hash: sha256, bytes: 32 },
  sha384: { hash: sha384, bytes: 48 },
  sha512: { hash: sha512, bytes: 64 },
};

const SLOW = ["bcrypt", "argon2id", "argon2i", "argon2d", "scrypt", "pbkdf2-sha256", "pbkdf2-sha512", "pbkdf2-sha1"] as const;

export type Algo = string;
export const FAST_ALGOS = Object.keys(FAST);
export const SLOW_ALGOS: string[] = [...SLOW];
export const HMAC_ALGOS = Object.keys(HMAC_BASE).map((a) => `hmac-${a}`);
export const ALL_ALGOS = [...FAST_ALGOS, ...HMAC_ALGOS, ...SLOW_ALGOS];

/** Turns what a person types ("SHA-256", "sha_256", "argon2", "pbkdf2") into a canonical algorithm name. */
export function canonicalAlgo(input: string): string | null {
  const s = input.toLowerCase().replace(/[\s_]+/g, "-").replace(/^sha-?(\d)/, "sha$1");
  const alias: Record<string, string> = {
    "sha-1": "sha1", "sha-224": "sha224", "sha-256": "sha256", "sha-384": "sha384", "sha-512": "sha512",
    "sha-512/256": "sha512-256", sha512256: "sha512-256", "sha3": "sha3-256",
    sha3224: "sha3-224", sha3256: "sha3-256", sha3384: "sha3-384", sha3512: "sha3-512",
    keccak: "keccak256", "keccak-256": "keccak256", blake2: "blake2b", "blake2b-512": "blake2b", "blake2s-256": "blake2s",
    "ripemd-160": "ripemd160", ripemd: "ripemd160",
    argon2: "argon2id", argon: "argon2id", bcrypt2: "bcrypt", blowfish: "bcrypt", pbkdf2: "pbkdf2-sha256", "pbkdf2-hmac-sha256": "pbkdf2-sha256",
    "pbkdf2-hmac-sha512": "pbkdf2-sha512", "pbkdf2-hmac-sha1": "pbkdf2-sha1", hmac: "hmac-sha256", "hmac-sha-256": "hmac-sha256", "hmac-sha-512": "hmac-sha512",
    "hmac-sha-1": "hmac-sha1",
  };
  const c = alias[s] ?? s;
  return ALL_ALGOS.includes(c) ? c : null;
}

export const isSlowAlgo = (a: string) => (SLOW as readonly string[]).includes(a);
export const isHmacAlgo = (a: string) => a.startsWith("hmac-");
export const isFastAlgo = (a: string) => a in FAST;

/** Human sentence about how suitable an algorithm is for storing passwords. */
export function algoAdvice(a: string): string {
  if (a === "md5" || a === "sha1") return `${a} is broken and very fast to crack. Use it only for checksums, never for passwords.`;
  if (isFastAlgo(a) || isHmacAlgo(a)) return `${a} is a fast digest. That is fine for fingerprints and integrity checks, but for passwords use argon2id, bcrypt, scrypt or pbkdf2.`;
  return "";
}

/* =====================================================
   Options and results
===================================================== */
export type SaltSpec = { mode: "random" | "fixed"; length?: number; value?: string; position?: "prefix" | "suffix" };

export type HashOptions = {
  algo: Algo;
  salt?: SaltSpec;           // fast digests only (password hashes always salt themselves)
  pepper?: string;           // secret kept outside the database
  key?: string;              // HMAC key
  cost?: number;             // bcrypt: log2 rounds (4-15)   scrypt: log2 N (10-17)
  iterations?: number;       // pbkdf2: rounds   argon2: passes (t)
  memory?: number;           // argon2: KiB
  parallelism?: number;      // argon2 / scrypt: p
  encoding?: "hex" | "base64" | "base64url";
};

export type HashResult = {
  hash: string;              // what to store in the column
  salt?: string;             // only when the salt must be stored in its own column
  info: string;              // short description of what was done (safe to show)
};

/* =====================================================
   Byte helpers
===================================================== */
const enc = new TextEncoder();
const utf8 = (s: string) => enc.encode(s);

function toHex(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += x.toString(16).padStart(2, "0");
  return s;
}
function toB64(b: Uint8Array, opts: { url?: boolean; pad?: boolean } = {}): string {
  let bin = "";
  for (const x of b) bin += String.fromCharCode(x);
  let out = btoa(bin);
  if (opts.url) out = out.replace(/\+/g, "-").replace(/\//g, "_");
  if (opts.pad === false) out = out.replace(/=+$/, "");
  return out;
}
function fromB64(s: string): Uint8Array {
  let t = s.replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  const bin = atob(t);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function encode(b: Uint8Array, e: "hex" | "base64" | "base64url" = "hex"): string {
  return e === "hex" ? toHex(b) : e === "base64" ? toB64(b) : toB64(b, { url: true, pad: false });
}
function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  crypto.getRandomValues(out);
  return out;
}
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const checkRange = (name: string, v: number, lo: number, hi: number) => {
  if (!Number.isInteger(v) || v < lo || v > hi) throw new HashError(`${name} must be a whole number from ${lo} to ${hi}.`);
};

/** Pepper: the password is passed through HMAC-SHA256 keyed with the secret pepper before anything else. */
function applyPepper(plain: string, pepper?: string): string {
  if (!pepper) return plain;
  return toB64(hmac(sha256, utf8(pepper), utf8(plain)));
}

/* =====================================================
   Parameters with safe defaults
===================================================== */
export function defaults(algo: string) {
  switch (algo) {
    case "bcrypt": return { cost: 12 };
    case "argon2id": case "argon2i": case "argon2d": return { memory: 19456, iterations: 2, parallelism: 1 };
    case "scrypt": return { cost: 15, parallelism: 1 };
    case "pbkdf2-sha256": return { iterations: 600000 };
    case "pbkdf2-sha512": return { iterations: 210000 };
    case "pbkdf2-sha1": return { iterations: 1300000 };
    default: return {};
  }
}

async function pbkdf2Derive(hash: "sha1" | "sha256" | "sha512", pw: Uint8Array, salt: Uint8Array, iterations: number, bytes: number): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const name = hash === "sha1" ? "SHA-1" : hash === "sha256" ? "SHA-256" : "SHA-512";
    const key = await subtle.importKey("raw", pw as BufferSource, "PBKDF2", false, ["deriveBits"]);
    const bits = await subtle.deriveBits({ name: "PBKDF2", hash: name, salt: salt as BufferSource, iterations }, key, bytes * 8);
    return new Uint8Array(bits);
  }
  const h = hash === "sha1" ? sha1 : hash === "sha256" ? sha256 : sha512;
  return pbkdf2Async(h, pw, salt, { c: iterations, dkLen: bytes });
}

/* =====================================================
   hashValue
===================================================== */
export async function hashValue(plain: string, o: HashOptions, saltStorage: "column" | "embedded" = "embedded"): Promise<HashResult> {
  const algo = canonicalAlgo(o.algo);
  if (!algo) throw new HashError(`Unknown algorithm "${o.algo}". Try: ${["argon2id", "bcrypt", "scrypt", "pbkdf2", "sha256", "sha512", "md5"].join(", ")}.`);
  const pw = applyPepper(plain, o.pepper);
  const pepperNote = o.pepper ? " + pepper" : "";
  const encoding = o.encoding ?? "hex";

  // ---- HMAC ----
  if (isHmacAlgo(algo)) {
    if (!o.key) throw new HashError(`${algo} needs a key. Example: hash secret with ${algo} key mykey.`);
    if (o.salt) throw new HashError("HMAC uses a key instead of a salt.");
    const base = HMAC_BASE[algo.slice(5)];
    return { hash: encode(hmac(base.hash, utf8(o.key), utf8(pw)), encoding), info: `${algo}${pepperNote}` };
  }

  // ---- fast digests ----
  if (isFastAlgo(algo)) {
    const { fn } = FAST[algo];
    if (!o.salt) return { hash: encode(fn(utf8(pw)), encoding), info: `${algo}, no salt${pepperNote}` };
    const pos = o.salt.position ?? "prefix";
    let saltStr: string;
    if (o.salt.mode === "fixed") {
      if (!o.salt.value) throw new HashError("The salt is empty.");
      saltStr = o.salt.value;
    } else {
      const len = o.salt.length ?? 16;
      checkRange("Salt length", len, 8, 64);
      saltStr = toHex(randomBytes(len));
    }
    const digest = encode(fn(utf8(pos === "suffix" ? pw + saltStr : saltStr + pw)), encoding);
    const where = o.salt.mode === "fixed" ? "fixed salt" : "random salt";
    if (saltStorage === "column") return { hash: digest, salt: saltStr, info: `${algo}, ${where} (${pos}) in its own column${pepperNote}` };
    const params = `s=${toB64(utf8(saltStr), { url: true, pad: false })}${pos === "suffix" ? ",p=suffix" : ""}${encoding !== "hex" ? `,e=${encoding}` : ""}`;
    return { hash: `$${algo}$${params}$${digest}`, info: `${algo}, ${where} (${pos}) stored inside the value${pepperNote}` };
  }

  if (o.salt) throw new HashError(`${algo} creates and stores its own random salt, so you don't need to ask for one.`);

  // ---- password hashing functions ----
  const d = defaults(algo) as Record<string, number>;
  if (algo === "bcrypt") {
    const cost = o.cost ?? d.cost;
    checkRange("bcrypt cost", cost, 4, 15);
    if (utf8(pw).length > 72) throw new HashError("bcrypt only uses the first 72 bytes of a password. Use a shorter value, add a pepper (it pre-hashes), or choose argon2id.");
    return { hash: await bcrypt.hash(pw, cost), info: `bcrypt, cost ${cost}${pepperNote}` };
  }

  if (algo === "argon2id" || algo === "argon2i" || algo === "argon2d") {
    const m = o.memory ?? d.memory, t = o.iterations ?? d.iterations, p = o.parallelism ?? d.parallelism;
    checkRange("Argon2 memory (KiB)", m, 8, 1048576);
    checkRange("Argon2 iterations", t, 1, 20);
    checkRange("Argon2 parallelism", p, 1, 16);
    const salt = randomBytes(16);
    const fn = algo === "argon2id" ? argon2idAsync : algo === "argon2i" ? argon2iAsync : argon2dAsync;
    const out = await fn(utf8(pw), salt, { t, m, p, dkLen: 32, asyncTick: 10 });
    return { hash: `$${algo}$v=19$m=${m},t=${t},p=${p}$${toB64(salt, { pad: false })}$${toB64(out, { pad: false })}`, info: `${algo}, memory ${m} KiB, ${t} passes${pepperNote}` };
  }

  if (algo === "scrypt") {
    const ln = o.cost ?? d.cost, p = o.parallelism ?? d.parallelism, r = 8;
    checkRange("scrypt cost", ln, 10, 17);
    checkRange("scrypt parallelism", p, 1, 16);
    const salt = randomBytes(16);
    const out = await scryptAsync(utf8(pw), salt, { N: 2 ** ln, r, p, dkLen: 32, asyncTick: 10 });
    return { hash: `$scrypt$ln=${ln},r=${r},p=${p}$${toB64(salt, { pad: false })}$${toB64(out, { pad: false })}`, info: `scrypt, cost ${ln}${pepperNote}` };
  }

  // pbkdf2-sha1 / sha256 / sha512
  const h = algo.slice(7) as "sha1" | "sha256" | "sha512";
  const bytes = h === "sha1" ? 20 : h === "sha256" ? 32 : 64;
  const iterations = o.iterations ?? d.iterations;
  checkRange("pbkdf2 iterations", iterations, 1000, 5_000_000);
  const salt = randomBytes(16);
  const out = await pbkdf2Derive(h, utf8(pw), salt, iterations, bytes);
  return { hash: `$${algo}$i=${iterations}$${toB64(salt, { pad: false })}$${toB64(out, { pad: false })}`, info: `${algo}, ${iterations} iterations${pepperNote}` };
}

/* =====================================================
   Recognising and verifying stored hashes
===================================================== */
const BY_LENGTH: Record<number, string[]> = {
  32: ["md5"],
  40: ["sha1", "ripemd160"],
  56: ["sha224", "sha3-224"],
  64: ["sha256", "sha3-256", "blake2s", "blake3", "keccak256", "sha512-256"],
  96: ["sha384", "sha3-384"],
  128: ["sha512", "sha3-512", "blake2b"],
};

/** Possible algorithms for a stored value (best guess first). Empty list = does not look like a hash. */
export function identifyHash(stored: string): string[] {
  const s = stored.trim();
  if (/^\$2[abxy]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(s)) return ["bcrypt"];
  const phc = s.match(/^\$(argon2id|argon2i|argon2d|scrypt|pbkdf2-sha1|pbkdf2-sha256|pbkdf2-sha512)\$/);
  if (phc) return [phc[1]];
  const emb = s.match(/^\$([a-z0-9-]+)\$s=/);
  if (emb && (isFastAlgo(emb[1]))) return [emb[1]];
  if (/^[0-9a-fA-F]+$/.test(s) && BY_LENGTH[s.length]) return BY_LENGTH[s.length];
  return [];
}

export function looksHashed(stored: string): boolean {
  return identifyHash(stored).length > 0;
}

export type VerifyOptions = {
  algo?: string;             // if omitted it is detected from the stored value
  pepper?: string;
  key?: string;              // for HMAC
  salt?: string;             // salt read from its own column
  saltPosition?: "prefix" | "suffix";
  encoding?: "hex" | "base64" | "base64url";
};
export type VerifyResult = { ok: boolean; algo: string | null; note?: string };

export async function verifyValue(plain: string, stored: string, v: VerifyOptions = {}): Promise<VerifyResult> {
  const s = stored.trim();
  let algos: string[];
  if (v.algo) {
    const a = canonicalAlgo(v.algo);
    if (!a) throw new HashError(`Unknown algorithm "${v.algo}".`);
    algos = [a];
  } else {
    algos = identifyHash(s);
    if (algos.length === 0) return { ok: false, algo: null, note: "The stored value doesn't look like a hash I recognise. Say which algorithm to use, e.g. \"with sha256\"." };
  }
  const pw = applyPepper(plain, v.pepper);

  for (const algo of algos) {
    // ---- embedded self-describing formats ----
    if (algo === "bcrypt") {
      if (utf8(pw).length > 72) return { ok: false, algo, note: "bcrypt only reads the first 72 bytes." };
      return { ok: await bcrypt.compare(pw, s), algo };
    }
    if (algo === "argon2id" || algo === "argon2i" || algo === "argon2d") {
      const m = s.match(/^\$argon2(?:id|i|d)\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/);
      if (!m) return { ok: false, algo, note: "Unreadable argon2 value." };
      const salt = fromB64(m[5]), want = fromB64(m[6]);
      const fn = algo === "argon2id" ? argon2idAsync : algo === "argon2i" ? argon2iAsync : argon2dAsync;
      const out = await fn(utf8(pw), salt, { t: Number(m[3]), m: Number(m[2]), p: Number(m[4]), dkLen: want.length, version: Number(m[1]), asyncTick: 10 });
      return { ok: safeEqual(toB64(out, { pad: false }), toB64(want, { pad: false })), algo };
    }
    if (algo === "scrypt") {
      const m = s.match(/^\$scrypt\$ln=(\d+),r=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/);
      if (!m) return { ok: false, algo, note: "Unreadable scrypt value." };
      const want = fromB64(m[5]);
      const out = await scryptAsync(utf8(pw), fromB64(m[4]), { N: 2 ** Number(m[1]), r: Number(m[2]), p: Number(m[3]), dkLen: want.length, asyncTick: 10 });
      return { ok: safeEqual(toB64(out, { pad: false }), toB64(want, { pad: false })), algo };
    }
    if (algo.startsWith("pbkdf2-")) {
      const m = s.match(/^\$pbkdf2-(sha1|sha256|sha512)\$i=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/);
      if (!m) return { ok: false, algo, note: "Unreadable pbkdf2 value." };
      const want = fromB64(m[4]);
      const out = await pbkdf2Derive(m[1] as "sha1" | "sha256" | "sha512", utf8(pw), fromB64(m[3]), Number(m[2]), want.length);
      return { ok: safeEqual(toB64(out, { pad: false }), toB64(want, { pad: false })), algo };
    }

    // ---- HMAC ----
    if (isHmacAlgo(algo)) {
      if (!v.key) return { ok: false, algo, note: "An HMAC check needs the key: add \"key <secret>\"." };
      const base = HMAC_BASE[algo.slice(5)];
      const got = encode(hmac(base.hash, utf8(v.key), utf8(pw)), v.encoding ?? "hex");
      return { ok: safeEqual(got.toLowerCase(), s.toLowerCase()), algo };
    }

    // ---- fast digests (plain, salted in column, or embedded) ----
    if (isFastAlgo(algo)) {
      const { fn } = FAST[algo];
      let digestStored = s;
      let salt = v.salt;
      let pos = v.saltPosition ?? "prefix";
      let e = v.encoding ?? "hex";
      const emb = s.match(/^\$([a-z0-9-]+)\$s=([A-Za-z0-9_-]+)((?:,[a-z]=[a-z0-9]+)*)\$(.+)$/);
      if (emb) {
        salt = new TextDecoder().decode(fromB64(emb[2]));
        if (/,p=suffix/.test(emb[3])) pos = "suffix";
        const em = emb[3].match(/,e=(hex|base64|base64url)/);
        if (em) e = em[1] as typeof e;
        digestStored = emb[4];
      }
      const input = salt ? (pos === "suffix" ? pw + salt : salt + pw) : pw;
      const got = encode(fn(utf8(input)), e);
      const same = e === "hex" ? safeEqual(got.toLowerCase(), digestStored.toLowerCase()) : safeEqual(got, digestStored);
      if (same) return { ok: true, algo };
    }
  }
  return { ok: false, algo: algos.length === 1 ? algos[0] : null };
}
