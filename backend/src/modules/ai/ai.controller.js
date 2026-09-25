const aiService = require("./ai.service");

/**
 * POST /api/ai/chat
 * Permissive authentication: authenticated users get personalized booking context,
 * guest visitors can still explore services and platform features safely.
 */
const chatWithAI = async (req, res) => {
  try {
    const { message, history } = req.body;

    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: "A non-empty 'message' string is required."
      });
    }

    // req.user is populated by optionalAuth when a valid session token is sent
    const userContext = req.user || null;

    const response = await aiService.handleChat({
      message: message.trim(),
      history: Array.isArray(history) ? history : [],
      user: userContext
    });

    return res.json({
      success: true,
      ...response
    });
  } catch (err) {
    console.error("chatWithAI error:", err);
    return res.status(500).json({
      success: false,
      message: "AI assistant service encountered an error. Please try again shortly.",
      error: err.message
    });
  }
};

module.exports = {
  chatWithAI
};
