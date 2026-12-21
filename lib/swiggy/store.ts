import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { setting } from "@/lib/env";

// Local, gitignored storage for Hostel Drop state, discovered tool lists and OAuth
// state. Single-user prototype: one Swiggy account per running dev server.
export const STORE_DIR = path.join(process.cwd(), ".swiggy");

async function ensureDir() {
  await mkdir(STORE_DIR, { recursive: true });
}

export async function readJson<T>(name: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(path.join(STORE_DIR, name), "utf8")) as T;
  } catch {
    return undefined;
  }
}

export async function writeJson(name: string, value: unknown): Promise<void> {
  await ensureDir();
  await writeFile(path.join(STORE_DIR, name), JSON.stringify(value, null, 2), { mode: 0o600 });
}

export async function removeJson(name: string): Promise<void> {
  await rm(path.join(STORE_DIR, name), { force: true });
}

// ---------------------------------------------------------------------------
// Secrets (OAuth tokens). Swiggy's docs: never write tokens to disk in
// plaintext; AES-256 at rest. With DROP_SECRET set they are persisted with
// AES-256-GCM; without it they live in memory only (sign in again after a
// server restart).
// ---------------------------------------------------------------------------

const g = globalThis as unknown as { __dropSecrets?: Map<string, unknown>; __dropSecretWarned?: boolean };
const memory = (g.__dropSecrets ??= new Map<string, unknown>());

function key(): Buffer | null {
  const secret = setting("SECRET");
  if (!secret || secret.length < 16) {
    if (!g.__dropSecretWarned) {
      g.__dropSecretWarned = true;
      console.warn("[hostel-drop] DROP_SECRET not set (16+ chars): Swiggy tokens are kept in memory only.");
    }
    return null;
  }
  return createHash("sha256").update(secret).digest();
}

export async function readSecret<T>(name: string): Promise<T | undefined> {
  const k = key();
  if (!k) return memory.get(name) as T | undefined;
  try {
    const raw = await readFile(path.join(STORE_DIR, `${name}.enc`));
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const decipher = createDecipheriv("aes-256-gcm", k, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
    return JSON.parse(plain.toString("utf8")) as T;
  } catch {
    return undefined; // missing, or written with another DROP_SECRET
  }
}

export async function writeSecret(name: string, value: unknown): Promise<void> {
  const k = key();
  if (!k) {
    memory.set(name, value);
    return;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  await ensureDir();
  await writeFile(path.join(STORE_DIR, `${name}.enc`), Buffer.concat([iv, cipher.getAuthTag(), body]), { mode: 0o600 });
}

export async function removeSecret(name: string): Promise<void> {
  memory.delete(name);
  await rm(path.join(STORE_DIR, `${name}.enc`), { force: true });
}
