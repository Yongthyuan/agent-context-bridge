import crypto from "node:crypto";

export interface EncryptedPayload {
  schema_version: "1.0";
  algorithm: "aes-256-gcm";
  key_derivation: "sha256";
  iv: string;
  auth_tag: string;
  ciphertext: string;
}

export function encryptJson(payload: unknown, keyMaterial: string): EncryptedPayload {
  const iv = crypto.randomBytes(12);
  const key = deriveKey(keyMaterial);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);

  return {
    schema_version: "1.0",
    algorithm: "aes-256-gcm",
    key_derivation: "sha256",
    iv: iv.toString("base64"),
    auth_tag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

export function decryptJson<T = unknown>(payload: EncryptedPayload, keyMaterial: string): T {
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", deriveKey(keyMaterial), Buffer.from(payload.iv, "base64"));
    decipher.setAuthTag(Buffer.from(payload.auth_tag, "base64"));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(payload.ciphertext, "base64")), decipher.final()]);
    return JSON.parse(plaintext.toString("utf8")) as T;
  } catch (error) {
    throw new Error(`Failed to decrypt remote bundle: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function deriveKey(keyMaterial: string): Buffer {
  if (!keyMaterial) {
    throw new Error("Remote sync key material is empty.");
  }
  return crypto.createHash("sha256").update(keyMaterial).digest();
}
