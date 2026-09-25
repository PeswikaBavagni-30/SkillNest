const express = require("express");
const router = express.Router();
const { chatWithAI } = require("./ai.controller");
const { optionalAuth } = require("../../middleware/authMiddleware");

// POST /api/ai/chat - Chat with SkillNest AI Assistant (guests allowed)
router.post("/chat", optionalAuth, chatWithAI);

module.exports = router;
