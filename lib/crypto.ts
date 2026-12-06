/**
 * Symmetric encryption for at-rest secrets (Q10): external OpenClaw tokens
 * are stored encrypted with a key derived from AGENT_TOWN_SECRET.
 *
 * AES-256-GCM, format: v1:<iv-b64>:<tag-b64>:<ciphertext-b64>
 *
 * In dev, a missing secret falls back to a stable machine-local key file
 * under .data/ so restarts can still decrypt. Production must set
 * AGENT_TOWN_SECRET.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const FORMAT_PREFIX = "v1";

let cachedKey: Buffer | null = null;

function getKey(): Buffer {
  if (cachedKey) return cachedKey;

  const secret = process.env.AGENT_TOWN_SECRET;
  if (secret && secret.length >= 16) {
    cachedKey = crypto.createHash("sha256").update(secret).digest();
    return cachedKey;
  }

  // Dev fallback: persistent random key file so encrypted values survive restarts
  const dir = process.env.AGENT_TOWN_DB_DIR ?? path.join(process.cwd(), ".data");
  fs.mkdirSync(dir, { recursive: true });
  const keyFile = path.join(dir, ".secret-key");
  if (fs.existsSync(keyFile)) {
    cachedKey = Buffer.from(fs.readFileSync(keyFile, "utf8"), "base64");
  } else {
    cachedKey = crypto.randomBytes(32);
    fs.writeFileSync(keyFile, cachedKey.toString("base64"), { mode: 0o600 });
  }
  return cachedKey;
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${FORMAT_PREFIX}:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(stored: string): string | null {
  try {
    const [version, ivB64, tagB64, dataB64] = stored.split(":");
    if (version !== FORMAT_PREFIX || !ivB64 || !tagB64 || !dataB64) return null;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getKey(),
      Buffer.from(ivB64, "base64"),
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}
