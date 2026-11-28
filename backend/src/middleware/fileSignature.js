/**
 * Checks an uploaded file's first bytes ("magic number"), so a renamed
 * executable or HTML file can't slip through on its extension alone.
 * Uploads are held in memory (multer memoryStorage), so the check runs on the buffer
 * before anything is written to disk or object storage.
 */
const SIGNATURES = {
  jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  png: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  webp: (b) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
  pdf: (b) => b.toString("ascii", 0, 5) === "%PDF-"
};

function detectType(buffer) {
  if (!buffer || buffer.length < 12) return null;
  return Object.keys(SIGNATURES).find((type) => SIGNATURES[type](buffer)) || null;
}

/** Returns true if there is no file, or its content is one of `allowed` */
function verifyUploadedFile(file, allowed) {
  if (!file) return true;
  const type = detectType(file.buffer);
  return Boolean(type && allowed.includes(type));
}

module.exports = { verifyUploadedFile, detectType };
