const { createClient } = require("@supabase/supabase-js");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

// The client needs the project root (https://<ref>.supabase.co). A URL copied with the
// REST path (".../rest/v1/") breaks Auth, which appends its own "/auth/v1/..." path.
const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/(rest|auth)\/v1\/?$/, "").replace(/\/+$/, "");
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("Missing Supabase credentials in environment variables (SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY)");
}

// Create a single Supabase client for interacting with Supabase Auth & Database
const supabase = createClient(supabaseUrl, supabaseKey);

module.exports = supabase;
// Connection settings, for code that needs its own short-lived client (see supabaseAuth.js)
module.exports.connection = { url: supabaseUrl, key: supabaseKey };
