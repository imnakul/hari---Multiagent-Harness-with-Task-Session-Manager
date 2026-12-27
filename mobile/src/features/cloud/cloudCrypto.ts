import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

/*
 * Fork (Hari, L-565, L-578): how records are locked before they go online,
 * with keys made from the recovery code. The computer does the same in
 * `src-tauri/src/cloud_sync/lock.rs`; `src-tauri/testdata/cloud_sync.json`
 * holds both to one format. The names still say Learn, which came first:
 * changing them would lock everyone out of their online copy.
 */

/** A record as the phone, the computer and the online copy trade it. */
export type SyncRecord = {
  kind: string;
  id: string;
  json: string;
  updatedAt: number;
  deleted: boolean;
};

/** A record as Convex keeps it: it can tell the size and the time, nothing else. */
export type LockedRecord = { key: string; data: string; updatedAt: number };

export type CloudKeys = {
  token: string;
  lock: (record: SyncRecord) => LockedRecord;
  /** Null when it was changed on the way, or locked with another code. */
  unlock: (locked: LockedRecord) => SyncRecord | null;
  /** Where a file is kept online. `id` names it among all of them. */
  fileKey: (id: string) => string;
  /** Null when it was changed on the way, or locked with another code. */
  unlockFile: (key: string, data: Uint8Array) => Uint8Array | null;
};

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LETTERS = 32;
const NONCE_BYTES = 12;

/** The code in capitals without its dashes, with O, I and L read as they look; null when it can't be one. */
function codeLetters(text: string): string | null {
  const letters = text
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return letters.length === CODE_LETTERS && [...letters].every((letter) => ALPHABET.includes(letter))
    ? letters
    : null;
}

export function readCode(text: string): Uint8Array | null {
  const letters = codeLetters(text);
  if (!letters) return null;
  const bytes: number[] = [];
  let bits = 0;
  let count = 0;
  for (const letter of letters) {
    bits = (bits << 5) | ALPHABET.indexOf(letter);
    count += 5;
    if (count < 8) continue;
    count -= 8;
    bytes.push(bits >> count);
    bits &= (1 << count) - 1;
  }
  return Uint8Array.from(bytes);
}

function toBase64(bytes: Uint8Array): string {
  let text = "";
  // In parts: a call takes only so many arguments.
  for (let at = 0; at < bytes.length; at += 8_192) {
    text += String.fromCharCode(...bytes.subarray(at, at + 8_192));
  }
  return btoa(text);
}

const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

/** Ties a record's text to its place and time, so the server can't swap them. */
const bound = (key: string, updatedAt: number): Uint8Array => utf8ToBytes(`hari-learn|1|${key}|${updatedAt}`);

export function cloudKeys(code: Uint8Array): CloudKeys {
  const derive = (use: string) =>
    hkdf(sha256, code, utf8ToBytes("hari-learn-sync"), utf8ToBytes(`v1 ${use}`), 32);
  const rowKey = derive("row");
  const nonceKey = derive("nonce");
  const sealKey = derive("seal");
  const keyOf = (kind: string, id: string) => bytesToHex(hmac(sha256, rowKey, utf8ToBytes(`${kind}\n${id}`)));

  return {
    token: bytesToHex(derive("token")),
    lock({ kind, id, json, updatedAt, deleted }) {
      const key = keyOf(kind, id);
      // The computer writes these in the same order: the same record locks to the same data.
      const text = utf8ToBytes(`${JSON.stringify({ kind, id, updatedAt, deleted })}\n${json}`);
      const nonce = hmac.create(sha256, nonceKey).update(utf8ToBytes(`${key}\n`)).update(text).digest().slice(0, NONCE_BYTES);
      const sealed = chacha20poly1305(sealKey, nonce, bound(key, updatedAt)).encrypt(text);
      const data = new Uint8Array(NONCE_BYTES + sealed.length);
      data.set(nonce);
      data.set(sealed, NONCE_BYTES);
      return { key, data: toBase64(data), updatedAt };
    },
    unlock({ key, data, updatedAt }) {
      try {
        const bytes = fromBase64(data);
        const text = new TextDecoder().decode(
          chacha20poly1305(sealKey, bytes.slice(0, NONCE_BYTES), bound(key, updatedAt)).decrypt(bytes.slice(NONCE_BYTES)),
        );
        const end = text.indexOf("\n");
        const head = JSON.parse(text.slice(0, end)) as Omit<SyncRecord, "json">;
        if (head.updatedAt !== updatedAt || keyOf(head.kind, head.id) !== key) return null;
        return { kind: head.kind, id: head.id, json: text.slice(end + 1), updatedAt, deleted: head.deleted };
      } catch {
        return null;
      }
    },
    fileKey: (id) => keyOf("file", id),
    unlockFile(key, data) {
      try {
        const place = utf8ToBytes(`hari-file|1|${key}`);
        return chacha20poly1305(sealKey, data.subarray(0, NONCE_BYTES), place).decrypt(data.subarray(NONCE_BYTES));
      } catch {
        return null;
      }
    },
  };
}
