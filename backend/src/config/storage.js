/**
 * File storage for uploaded images and KYC documents.
 *
 * - With SUPABASE_SECRET_KEY set, files go to Supabase Storage:
 *     public bucket  "service-images"  -> service photos and portfolio images (public URLs)
 *     private bucket "kyc-documents"   -> identity documents, only streamed to admins via the API
 *   This is required on serverless hosts (Vercel), whose disk is read-only and not shared.
 * - Without it (local development), files are written to backend/uploads and
 *   backend/private_uploads/documents as before.
 *
 * Uploads arrive as in-memory buffers (multer memoryStorage), so nothing touches the
 * disk before the content check in fileSignature.js has passed.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");
const { connection } = require("./supabase");

const PUBLIC_BUCKET = "service-images";
const PRIVATE_BUCKET = "kyc-documents";
const ROOT = path.resolve(__dirname, "../..");
const UPLOADS_DIR = path.join(ROOT, "uploads");
const PRIVATE_DOCS_DIR = path.join(ROOT, "private_uploads", "documents");
const SUPABASE_PREFIX = "supabase://";

const secretKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const mode = secretKey ? "supabase" : "local";
const admin = secretKey
  ? createClient(connection.url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

if (mode === "local" && (process.env.VERCEL || process.env.NODE_ENV === "production")) {
  console.warn("⚠️  SUPABASE_SECRET_KEY is not set: uploads are stored on local disk, which is not persistent on this host.");
}

const extFor = (file, fallback) => {
  const ext = path.extname(file.originalname || "").toLowerCase();
  return /^\.[a-z0-9]{2,5}$/.test(ext) ? ext : fallback;
};
const newName = (prefix, file, fallbackExt) =>
  `${prefix}_${Date.now()}_${crypto.randomBytes(5).toString("hex")}${extFor(file, fallbackExt)}`;

let bucketsReady = null;
function ensureBuckets() {
  if (!admin) return Promise.resolve();
  if (!bucketsReady) {
    bucketsReady = (async () => {
      const { data: existing, error } = await admin.storage.listBuckets();
      if (error) throw new Error(`Supabase Storage unavailable: ${error.message}`);
      const names = new Set((existing || []).map((b) => b.name));
      const wanted = [
        [PUBLIC_BUCKET, { public: true, fileSizeLimit: "4MB", allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"] }],
        [PRIVATE_BUCKET, { public: false, fileSizeLimit: "4MB", allowedMimeTypes: ["image/jpeg", "image/png", "application/pdf"] }]
      ];
      for (const [name, opts] of wanted) {
        if (!names.has(name)) {
          const { error: createErr } = await admin.storage.createBucket(name, opts);
          if (createErr && !/already exists/i.test(createErr.message)) throw createErr;
        }
      }
    })().catch((err) => {
      bucketsReady = null; // retry on the next upload
      throw err;
    });
  }
  return bucketsReady;
}

/** Saves a public image; returns its URL. `baseUrl` is only used for local storage. */
async function saveImage(file, { baseUrl } = {}) {
  const name = newName("img", file, ".jpg");
  if (mode === "supabase") {
    await ensureBuckets();
    const { error } = await admin.storage.from(PUBLIC_BUCKET)
      .upload(name, file.buffer, { contentType: file.mimetype, upsert: false, cacheControl: "31536000" });
    if (error) throw new Error(`Image upload failed: ${error.message}`);
    return admin.storage.from(PUBLIC_BUCKET).getPublicUrl(name).data.publicUrl;
  }
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOADS_DIR, name), file.buffer);
  return `${baseUrl || ""}/uploads/${name}`;
}

/** Deletes an image previously returned by saveImage (ignores URLs we don't own). */
async function deleteImageByUrl(url) {
  if (!url) return;
  try {
    const marker = `/storage/v1/object/public/${PUBLIC_BUCKET}/`;
    if (mode === "supabase" && url.includes(marker)) {
      const name = decodeURIComponent(url.split(marker).pop().split("?")[0]);
      await admin.storage.from(PUBLIC_BUCKET).remove([name]);
    } else if (url.includes("/uploads/")) {
      const name = path.basename(url.split("/uploads/").pop().split("?")[0]);
      const filePath = path.join(UPLOADS_DIR, name);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
  } catch (err) {
    console.warn("Could not delete stored image:", err.message);
  }
}

/** Saves a private KYC document; returns { filename, storagePath } for the verification record. */
async function saveDocument(file) {
  const filename = newName("doc", file, ".pdf");
  if (mode === "supabase") {
    await ensureBuckets();
    const { error } = await admin.storage.from(PRIVATE_BUCKET)
      .upload(filename, file.buffer, { contentType: file.mimetype, upsert: false });
    if (error) throw new Error(`Document upload failed: ${error.message}`);
    return { filename, storagePath: `${SUPABASE_PREFIX}${PRIVATE_BUCKET}/${filename}` };
  }
  fs.mkdirSync(PRIVATE_DOCS_DIR, { recursive: true });
  fs.writeFileSync(path.join(PRIVATE_DOCS_DIR, filename), file.buffer);
  return { filename, storagePath: path.relative(ROOT, path.join(PRIVATE_DOCS_DIR, filename)).replace(/\\/g, "/") };
}

/** Reads a private document; returns a Buffer or null when it no longer exists. */
async function readDocument({ storagePath, filename }) {
  if (storagePath?.startsWith(SUPABASE_PREFIX)) {
    if (!admin) return null;
    const [bucket, ...rest] = storagePath.slice(SUPABASE_PREFIX.length).split("/");
    const { data, error } = await admin.storage.from(bucket).download(rest.join("/"));
    if (error || !data) return null;
    return Buffer.from(await data.arrayBuffer());
  }
  const candidates = [];
  if (storagePath) candidates.push(path.isAbsolute(storagePath) ? storagePath : path.resolve(ROOT, storagePath));
  if (filename) candidates.push(path.join(PRIVATE_DOCS_DIR, path.basename(filename)));
  for (const p of candidates) {
    // never read outside the private documents folder, whatever the stored path says
    if (p.startsWith(PRIVATE_DOCS_DIR) && fs.existsSync(p)) return fs.readFileSync(p);
  }
  return null;
}

async function deleteDocument({ storagePath }) {
  try {
    if (storagePath?.startsWith(SUPABASE_PREFIX) && admin) {
      const [bucket, ...rest] = storagePath.slice(SUPABASE_PREFIX.length).split("/");
      await admin.storage.from(bucket).remove([rest.join("/")]);
    } else if (storagePath) {
      const p = path.resolve(ROOT, storagePath);
      if (p.startsWith(PRIVATE_DOCS_DIR) && fs.existsSync(p)) fs.unlinkSync(p);
    }
  } catch (err) {
    console.warn("Could not delete stored document:", err.message);
  }
}

/** Public base URL of this API, for local-disk image URLs. */
const baseUrlOf = (req) => `${req.protocol || "http"}://${req.get("host") || "localhost:5000"}`;

module.exports = {
  mode, saveImage, deleteImageByUrl, saveDocument, readDocument, deleteDocument, baseUrlOf,
  UPLOADS_DIR, PRIVATE_DOCS_DIR, PUBLIC_BUCKET, PRIVATE_BUCKET
};
