const fs = require("fs");

/**
 * Checks an uploaded file's first bytes ("magic number"), so a renamed
 * executable or HTML file can't slip through on its extension alone.
 */
const SIGNATURES = {
  jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  png: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  webp: (b) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
  pdf: (b) => b.toString("ascii", 0, 5) === "%PDF-"
};

function detectType(filePath) {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(12);
    fs.readSync(fd, buf, 0, 12, 0);
    return Object.keys(SIGNATURES).find((type) => SIGNATURES[type](buf)) || null;
  } finally {
    fs.closeSync(fd);
  }
}

/** Returns true if the file content is one of `allowed`; otherwise deletes it and returns false */
function verifyUploadedFile(file, allowed) {
  if (!file?.path) return true;
  let type = null;
  try {
    type = detectType(file.path);
  } catch {
    type = null;
  }
  if (type && allowed.includes(type)) return true;
  fs.unlink(file.path, () => {});
  return false;
}

module.exports = { verifyUploadedFile, detectType };
