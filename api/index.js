/**
 * Vercel serverless entrypoint for the SkillNest API.
 * vercel.json rewrites /api/<path> to /api/index?__path=<path>; restore the original URL
 * (keeping the caller's own query string) and hand the request to the Express app.
 */
const { createApp } = require("../backend/src/app");

const app = createApp();

module.exports = (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const original = url.searchParams.get("__path");
  if (original !== null) {
    url.searchParams.delete("__path");
    const qs = url.searchParams.toString();
    req.url = `/api/${original.replace(/^\/+/, "")}${qs ? `?${qs}` : ""}`;
  }
  return app(req, res);
};
