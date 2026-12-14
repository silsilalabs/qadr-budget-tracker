/* Zero-knowledge End-to-End Encryption (AES-256-GCM + PBKDF2-SHA256) for opt-in
   sync of clustered unparsed SMS samples between phone and desktop.
   Uses only the standard Web Crypto API (works in browsers, Android WebView,
   and Node 22+ tests). Keys never leave the user's devices. */

export interface EncryptedClusterPayload {
  v: 1;
  sender: string;
  sender_norm: string;
  cluster_hash: string;
  count: number;
  newest_received_at: string;
  sample_bodies: string[];
  sample_receipts?: Array<{ received_at: string; sms_hash: string }>;

}

export function encryptedSampleReceipts(bodies: string[], items: ReadonlyArray<{body: string; received_at: string; sms_hash: string}>) {
  return bodies.map(body => {
    const item = items.find(row => row.body === body)!;
    return {received_at: item.received_at, sms_hash: item.sms_hash};
  });
}

export function encryptedTeachSamples(payload: EncryptedClusterPayload) {
  return payload.sample_bodies.map((body, index) => {
    const receipt = payload.sample_receipts?.[index];
    return {body, sender: payload.sender, received_at: receipt?.received_at || payload.newest_received_at,
      sms_hash: receipt?.sms_hash, previewOnly: !receipt?.sms_hash || !receipt.received_at};
  });
}

export interface EncryptedClusterEnvelope {
  salt_b64: string;
  iv_b64: string;
  ciphertext_b64: string;
}

const PBKDF2_ITERATIONS = 310_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

// 256 words so one random byte picks a word with no modulo bias (8 bits each).
export const WORDLIST = [
  "acorn", "alder", "almond", "amber", "anchor", "apple", "apricot", "arbor",
  "arch", "aspen", "atlas", "aurora", "autumn", "azure", "badger", "bamboo",
  "banner", "barley", "basil", "basin", "bay", "beacon", "beech", "berry",
  "birch", "bison", "blossom", "bluff", "bramble", "breeze", "bronze", "brook",
  "buckle", "bud", "cactus", "camel", "candle", "canoe", "canyon", "cape",
  "cardinal", "cargo", "carrot", "cashew", "castle", "cavern", "cedar", "cherry",
  "chestnut", "cinder", "citrus", "clay", "cloud", "clover", "cobalt", "comet",
  "compass", "copper", "coral", "cotton", "cove", "crane", "creek", "crest",
  "cricket", "crystal", "cumin", "cypress", "dahlia", "daisy", "dawn", "deer",
  "delta", "desert", "dolphin", "dove", "dragon", "drift", "dune", "eagle",
  "echo", "elm", "ember", "emerald", "falcon", "falls", "feather", "fern",
  "fig", "finch", "firefly", "fjord", "flame", "flint", "flora", "forest",
  "fox", "frost", "gale", "garnet", "gazelle", "gecko", "ginger", "glacier",
  "glade", "granite", "grape", "gravel", "grove", "gull", "harbor", "harvest",
  "hawk", "hazel", "heron", "hill", "honey", "horizon", "hornet", "indigo",
  "iris", "island", "ivory", "jade", "jaguar", "jasper", "juniper", "kelp",
  "kestrel", "kite", "koala", "lagoon", "lake", "lantern", "lark", "laurel",
  "lava", "leaf", "lemon", "lilac", "lily", "lime", "linen", "lion",
  "lotus", "lynx", "magnet", "mango", "maple", "marble", "marsh", "meadow",
  "mesa", "meteor", "mica", "mint", "mist", "moon", "moss", "nebula",
  "nectar", "nutmeg", "oak", "oasis", "ocean", "olive", "onyx", "opal",
  "orbit", "orchid", "osprey", "otter", "owl", "palm", "panda", "paper",
  "parrot", "peach", "pearl", "pebble", "pepper", "pigeon", "pine", "planet",
  "plum", "plume", "pond", "poppy", "prairie", "puffin", "quail", "quartz",
  "quill", "rain", "rapids", "raven", "reed", "reef", "ridge", "river",
  "robin", "rocket", "rose", "ruby", "saffron", "sage", "salmon", "sand",
  "satin", "sequoia", "shell", "shore", "sierra", "silver", "sky", "slate",
  "snow", "solstice", "sparrow", "spring", "spruce", "star", "stone", "storm",
  "summit", "sun", "swan", "thistle", "thunder", "tide", "tiger", "timber",
  "topaz", "toucan", "trail", "tulip", "tundra", "turtle", "umber", "valley",
  "vapor", "velvet", "violet", "walnut", "walrus", "wave", "whale", "wheat",
  "willow", "wind", "wren", "yarrow", "yew", "zebra", "zenith", "zephyr",
] as const;

function getSubtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) {
    throw new Error("Web Crypto API is unavailable in this environment.");
  }
  return c.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buf = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/** Words per generated passphrase: 8 x 8 bits = 64 bits of entropy. */
export const PASSPHRASE_WORDS = 8;

/** Generate a pairing passphrase using CSPRNG. Older 4-word passphrases still decrypt. */
export function generatePairingPassphrase(): string {
  const rand = new Uint8Array(PASSPHRASE_WORDS);
  globalThis.crypto.getRandomValues(rand);
  return Array.from(rand, (n) => WORDLIST[n]).join("-");
}

/** Normalize user-entered pairing passphrase (trim + lowercase + collapse whitespace). */
export function normalizePassphrase(raw: string): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const normalized = normalizePassphrase(passphrase);
  if (normalized.length < 6) {
    throw new Error("Pairing passphrase must be at least 6 characters.");
  }
  const enc = new TextEncoder();
  const baseKey = await subtle.importKey(
    "raw",
    enc.encode(normalized),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Encrypt an unparsed SMS cluster payload locally with AES-256-GCM before upload. */
export async function encryptClusterPayload(
  payload: EncryptedClusterPayload,
  passphrase: string,
): Promise<EncryptedClusterEnvelope> {
  const subtle = getSubtle();
  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES));
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES));
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuf = await subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plaintext,
  );

  return {
    salt_b64: bytesToBase64(salt),
    iv_b64: bytesToBase64(iv),
    ciphertext_b64: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

/** Decrypt an AES-256-GCM cluster envelope locally using the user's pairing passphrase. */
export async function decryptClusterPayload(
  envelope: EncryptedClusterEnvelope,
  passphrase: string,
): Promise<EncryptedClusterPayload> {
  const subtle = getSubtle();
  const salt = base64ToBytes(envelope.salt_b64);
  const iv = base64ToBytes(envelope.iv_b64);
  const ciphertext = base64ToBytes(envelope.ciphertext_b64);
  const key = await deriveAesKey(passphrase, salt);

  let plainBuf: ArrayBuffer;
  try {
    plainBuf = await subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  } catch {
    throw new Error("Incorrect pairing passphrase or corrupted cluster data.");
  }

  const parsed: unknown = JSON.parse(new TextDecoder().decode(plainBuf));
  if (
    !parsed ||
    typeof parsed !== "object" ||
    (parsed as EncryptedClusterPayload).v !== 1 ||
    !Array.isArray((parsed as EncryptedClusterPayload).sample_bodies)
  ) {
    throw new Error("Decrypted payload has an unexpected format.");
  }
  return parsed as EncryptedClusterPayload;
}
