const express = require("express");
const router = express.Router();
const { getCategories, createCategory } = require("../controllers/categoryController");
const { authenticateToken, requireRole } = require("../middleware/authMiddleware");

// GET /api/categories - Public: Get all categories
router.get("/", getCategories);

// POST /api/categories - Admin: Add a new category (catalogue is admin-maintained, C-10)
router.post("/", authenticateToken, requireRole(["ADMIN"]), createCategory);

module.exports = router;
