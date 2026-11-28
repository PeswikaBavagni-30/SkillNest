const multer = require("multer");
const path = require("path");
const { verifyUploadedFile } = require("../../middleware/fileSignature");
const { PRIVATE_DOCS_DIR } = require("../../config/storage");

// Held in memory until verified, then written to private storage (Supabase private bucket
// or backend/private_uploads) by config/storage.js. Never served statically.
const storage = multer.memoryStorage();

// File filter: allows images and PDFs
const fileFilter = (req, file, cb) => {
  const allowedMimes = ["image/jpeg", "image/png", "image/jpg", "application/pdf"];
  const ext = path.extname(file.originalname).toLowerCase();
  const allowedExts = [".jpg", ".jpeg", ".png", ".pdf"];

  if (allowedMimes.includes(file.mimetype) && allowedExts.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error("Invalid document format. Only PDF, JPEG and PNG files up to 4 MB are accepted."));
  }
};

const upload = multer({
  storage,
  limits: {
    fileSize: 4 * 1024 * 1024 // 4 MB (SDD §9.5 says 5 MB; Vercel caps request bodies at 4.5 MB)
  },
  fileFilter
});

const handleDocumentUpload = (fieldName = "document") => {
  const uploadSingle = upload.single(fieldName);
  return (req, res, next) => {
    uploadSingle(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            success: false,
            message: "Document is too large. The maximum size is 4 MB."
          });
        }
        return res.status(400).json({
          success: false,
          message: `Upload error: ${err.message}`
        });
      } else if (err) {
        return res.status(400).json({
          success: false,
          message: err.message || "Failed to upload document."
        });
      }
      if (!verifyUploadedFile(req.file, ["jpeg", "png", "pdf"])) {
        return res.status(400).json({
          success: false,
          message: "That file isn't a valid PDF, JPEG or PNG document."
        });
      }
      next();
    });
  };
};

module.exports = {
  handleDocumentUpload,
  PRIVATE_DOCS_DIR
};
