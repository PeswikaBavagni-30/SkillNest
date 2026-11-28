// Backend base URL.
// - Development: http://localhost:5000 unless VITE_API_URL is set.
// - Production build: same origin as the site (frontend and API deployed together, e.g. on Vercel)
//   unless VITE_API_URL points at a separately hosted backend.
// An empty VITE_API_URL used to fall back to localhost, so deployed builds called the user's own machine.
const fromEnv = import.meta.env.VITE_API_URL;
export const API_BASE_URL = (fromEnv !== undefined && fromEnv !== null
  ? String(fromEnv)
  : (import.meta.env.DEV ? "http://localhost:5000" : "")
).replace(/\/$/, "");
