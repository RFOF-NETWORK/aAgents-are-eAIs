import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getEnv } from './env.ts';

export type SealedSecretKeyName =
  | 'UPSTASH_REDIS_REST_URL'
  | 'UPSTASH_REDIS_REST_TOKEN'
  | 'SESSION_SECRET';

export interface MaskedSecretSlot {
  key: SealedSecretKeyName;
  maskId: string;
  source: 'env+sealed' | 'system-sealed';
  encrypted: true;
  updatedAt: string;
}

export interface MaskedAccountBinding {
  userKey: string;
  displayName: string;
  role: 'admin+user' | 'recovery' | 'third' | 'system-agent';
  maskedVaultId: string;
  coexistsOfflineAndCloud: true;
}

export interface MaskedRuntimeIdentitySummary {
  vaultId: string;
  algorithm: 'AES-256-GCM + SHA-256-Mask';
  rawSecretsExposed: false;
  generatedAt: string;
  slots: MaskedSecretSlot[];
  accountBindings: MaskedAccountBinding[];
}

interface SealedEntryCipher {
  iv: string;
  tag: string;
  ciphertext: string;
  source: 'env+sealed' | 'system-sealed';
  updatedAt: string;
}

interface PersistedSealedVault {
  version: 1;
  vaultSalt: string;
  generatedAt: string;
  rotationCount: number;
  entries: Record<SealedSecretKeyName, SealedEntryCipher>;
}

const VAULT_FILE = path.resolve(process.cwd(), '.codetrace-data', 'system_sealed_identity.json');
const MASTER_KEY_FILE = path.resolve(process.cwd(), '.codetrace-data', 'session_secret.key');
const SECRET_KEYS: SealedSecretKeyName[] = [
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'SESSION_SECRET',
];

const KEY_PREFIXES: Record<SealedSecretKeyName, string> = {
  UPSTASH_REDIS_REST_URL: 'kvurl',
  UPSTASH_REDIS_REST_TOKEN: 'kvtok',
  SESSION_SECRET: 'sesssec',
};

let cachedVault: PersistedSealedVault | null = null;
let cachedMasterKey: Buffer | null = null;

async function getMasterKey(runtimeEnv?: Record<string, unknown>): Promise<Buffer> {
  if (cachedMasterKey) return cachedMasterKey;
  const envSeed = getEnv('SESSION_SECRET', runtimeEnv);
  if (envSeed && envSeed.trim().length >= 16) {
    cachedMasterKey = crypto.createHash('sha256').update(`ct-vault-v1:${envSeed.trim()}`).digest();
    return cachedMasterKey;
  }
  try {
    await fs.mkdir(path.dirname(MASTER_KEY_FILE), { recursive: true, mode: 0o700 });
    const existing = await fs.readFile(MASTER_KEY_FILE, 'utf8').catch(() => '');
    const seed =
      existing.trim().length >= 32 ? existing.trim() : crypto.randomBytes(32).toString('hex');
    if (!existing.trim()) {
      await fs.writeFile(MASTER_KEY_FILE, seed, { encoding: 'utf8', mode: 0o600 });
    }
    cachedMasterKey = crypto.createHash('sha256').update(`ct-vault-v1:${seed}`).digest();
    return cachedMasterKey;
  } catch {
    cachedMasterKey = crypto.createHash('sha256').update(crypto.randomBytes(32)).digest();
    return cachedMasterKey;
  }
}

function encryptSecretValue(plaintext: string, masterKey: Buffer): { iv: string; tag: string; ciphertext: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: enc.toString('base64'),
  };
}

function decryptSecretValue(entry: SealedEntryCipher, masterKey: Buffer): string {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    masterKey,
    Buffer.from(entry.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(entry.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(entry.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

function buildMaskId(prefix: string, salt: string, material: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${prefix}:${salt}:${material}`)
    .digest('hex')
    .slice(0, 12);
  return `${prefix}_mask_${digest}`;
}

function generateInternalSecretForKey(key: SealedSecretKeyName): string {
  if (key === 'UPSTASH_REDIS_REST_URL') {
    return `sealed://codetrace-kv/${crypto.randomBytes(12).toString('hex')}`;
  }
  if (key === 'UPSTASH_REDIS_REST_TOKEN') {
    return `ct_kv_sealed_${crypto.randomBytes(24).toString('base64url')}`;
  }
  return crypto.randomBytes(32).toString('hex');
}

async function persistVault(vault: PersistedSealedVault): Promise<void> {
  try {
    await fs.mkdir(path.dirname(VAULT_FILE), { recursive: true, mode: 0o700 });
    const tmp = `${VAULT_FILE}.${crypto.randomUUID().slice(0, 8)}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(vault, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fs.rename(tmp, VAULT_FILE);
  } catch {
    // Keep vault safely in memory if filesystem is read-only
  }
}

async function ensureSealedVault(
  runtimeEnv?: Record<string, unknown>,
  forceRotateSalt = false
): Promise<{ vault: PersistedSealedVault; masterKey: Buffer }> {
  const masterKey = await getMasterKey(runtimeEnv);

  if (!cachedVault) {
    try {
      const raw = await fs.readFile(VAULT_FILE, 'utf8');
      const parsed = JSON.parse(raw) as PersistedSealedVault;
      if (parsed && parsed.version === 1 && parsed.entries && parsed.vaultSalt) {
        cachedVault = parsed;
      }
    } catch {
      // Create fresh sealed system identity below
    }
  }

  const nowIso = new Date().toISOString();
  let dirty = false;

  if (!cachedVault) {
    const entries = {} as Record<SealedSecretKeyName, SealedEntryCipher>;
    for (const key of SECRET_KEYS) {
      const envVal = getEnv(key, runtimeEnv)?.trim();
      const source: SealedEntryCipher['source'] = envVal ? 'env+sealed' : 'system-sealed';
      const secretMaterial = envVal || generateInternalSecretForKey(key);
      const enc = encryptSecretValue(secretMaterial, masterKey);
      entries[key] = { ...enc, source, updatedAt: nowIso };
    }
    cachedVault = {
      version: 1,
      vaultSalt: crypto.randomBytes(16).toString('hex'),
      generatedAt: nowIso,
      rotationCount: 0,
      entries,
    };
    dirty = true;
  } else {
    for (const key of SECRET_KEYS) {
      const existing = cachedVault.entries[key];
      const envVal = getEnv(key, runtimeEnv)?.trim();
      if (!existing) {
        const source: SealedEntryCipher['source'] = envVal ? 'env+sealed' : 'system-sealed';
        const secretMaterial = envVal || generateInternalSecretForKey(key);
        const enc = encryptSecretValue(secretMaterial, masterKey);
        cachedVault.entries[key] = { ...enc, source, updatedAt: nowIso };
        dirty = true;
      } else if (envVal && existing.source !== 'env+sealed') {
        const enc = encryptSecretValue(envVal, masterKey);
        cachedVault.entries[key] = { ...enc, source: 'env+sealed', updatedAt: nowIso };
        dirty = true;
      }
    }
  }

  if (forceRotateSalt) {
    cachedVault = {
      ...cachedVault,
      vaultSalt: crypto.randomBytes(16).toString('hex'),
      generatedAt: nowIso,
      rotationCount: (cachedVault.rotationCount || 0) + 1,
    };
    dirty = true;
  }

  if (dirty) {
    await persistVault(cachedVault);
  }

  return { vault: cachedVault, masterKey };
}

export async function getMaskedRuntimeIdentity(
  runtimeEnv?: Record<string, unknown>,
  options?: { rotateMasks?: boolean }
): Promise<MaskedRuntimeIdentitySummary> {
  const { vault, masterKey } = await ensureSealedVault(runtimeEnv, options?.rotateMasks === true);

  const slots: MaskedSecretSlot[] = SECRET_KEYS.map((key) => {
    const entry = vault.entries[key];
    let fingerprintMaterial = `${key}:${entry.ciphertext}`;
    try {
      fingerprintMaterial = decryptSecretValue(entry, masterKey);
    } catch {
      // Fallback to ciphertext fingerprint if runtime master key rotated
    }
    return {
      key,
      maskId: buildMaskId(KEY_PREFIXES[key], vault.vaultSalt, fingerprintMaterial),
      source: entry.source,
      encrypted: true,
      updatedAt: entry.updatedAt,
    };
  });

  const vaultId = buildMaskId('vault', vault.vaultSalt, `${vault.rotationCount}:${vault.generatedAt}`);

  const clusterAccounts: Array<{
    userKey: string;
    displayName: string;
    role: MaskedAccountBinding['role'];
  }> = [
    { userKey: 'rfof-network', displayName: '@RFOF-NETWORK', role: 'admin+user' },
    { userKey: 'satoramy', displayName: '@Satoramy', role: 'recovery' },
    { userKey: 'satoramys', displayName: '@Satoramys', role: 'third' },
    { userKey: 'system-aagent', displayName: 'aAgent (System)', role: 'system-agent' },
  ];

  const accountBindings: MaskedAccountBinding[] = clusterAccounts.map((acc) => ({
    ...acc,
    maskedVaultId: buildMaskId('acct', vault.vaultSalt, `${acc.userKey}:${vaultId}`),
    coexistsOfflineAndCloud: true,
  }));

  return {
    vaultId,
    algorithm: 'AES-256-GCM + SHA-256-Mask',
    rawSecretsExposed: false,
    generatedAt: vault.generatedAt,
    slots,
    accountBindings,
  };
}
