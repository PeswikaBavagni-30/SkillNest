const { createApp } = require("./src/app");
const { PORT } = require("./src/config/env");

const app = createApp();

// Start listening if run directly (tests import the app without listening)
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`🚀 SkillNest backend listening on http://localhost:${PORT}`);
  });
}

module.exports = app;
