const multer = require("multer");
const path = require("path");
const { verifyUploadedFile } = require("./fileSignature");
const { UPLOADS_DIR } = require("../config/storage");

// Files are held in memory (max 4 MB) and only persisted by config/storage.js after the
// content check passes: works on read-only serverless disks too.
const storage = multer.memoryStorage();

// File filter for image types
const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = ["image/jpeg", "image/png", "image/webp", "image/jpg"];
  const ext = path.extname(file.originalname).toLowerCase();
  const allowedExtensions = [".jpg", ".jpeg", ".png", ".webp"];

  if (allowedMimeTypes.includes(file.mimetype) && allowedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error("Invalid file type. Only JPEG, PNG and WEBP images up to 4 MB are allowed."));
  }
};

// Multer instance
const upload = multer({
  storage,
  limits: {
    fileSize: 4 * 1024 * 1024 // 4 MB max (Vercel caps request bodies at 4.5 MB)
  },
  fileFilter
});

// Middleware wrapper to handle multer errors cleanly
const handleImageUpload = (fieldName = "image") => {
  const uploadSingle = upload.single(fieldName);
  return (req, res, next) => {
    uploadSingle(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            success: false,
            message: "File is too large. Maximum allowed size is 4 MB."
          });
        }
        return res.status(400).json({
          success: false,
          message: `Upload error: ${err.message}`
        });
      } else if (err) {
        return res.status(400).json({
          success: false,
          message: err.message || "Failed to upload image."
        });
      }
      if (!verifyUploadedFile(req.file, ["jpeg", "png", "webp"])) {
        return res.status(400).json({
          success: false,
          message: "That file isn't a valid JPEG, PNG or WEBP image."
        });
      }
      next();
    });
  };
};

module.exports = {
  upload,
  handleImageUpload,
  UPLOADS_DIR
};
