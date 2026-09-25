/**
 * DEVELOPMENT ONLY: creates dummy accounts for manual testing.
 *
 *   node backend/scripts/createTestAdmin.js                       test admin (can use admin, customer and provider dashboards)
 *   node backend/scripts/createTestAdmin.js --customer            test customer (e.g. to book a service the admin created)
 *   node backend/scripts/createTestAdmin.js --provider            test provider (e.g. to list services and accept bookings)
 *   node backend/scripts/createTestAdmin.js --delete              remove the test admin's SkillNest profile
 *   node backend/scripts/createTestAdmin.js --customer --delete   remove the test customer's SkillNest profile
 *
 * Optional: TEST_ADMIN_PASSWORD=... to choose the password instead of a random one.
 * Refuses to run when NODE_ENV=production. Never run this against a production database.
 */
const crypto = require("crypto");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });
const supabase = require("../src/config/supabase");

// example.com is reserved (RFC 2606), so no real inbox ever receives mail for it
const ACCOUNTS = {
  admin: {
    email: "skillnest.test.admin@example.com",
    name: "Admin",
    role: "admin",
    hint: "Use the 'DEV · View as' switcher (bottom-left) to move between the Admin, Customer and Provider dashboards."
  },
  customer: {
    email: "skillnest.test.customer@example.com",
    name: "Customer",
    role: "customer",
    hint: "You land on the Customer dashboard: find the admin's service, book it, pay, message and review."
  },
  provider: {
    email: "skillnest.test.provider@example.com",
    name: "Provider",
    role: "provider",
    hint: "You land on the Provider dashboard: add a service, then accept bookings from the test customer."
  }
};

const account = process.argv.includes("--customer")
  ? ACCOUNTS.customer
  : process.argv.includes("--provider")
    ? ACCOUNTS.provider
    : ACCOUNTS.admin;

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to create test accounts with NODE_ENV=production.");
  process.exit(1);
}

// Meets the app's password policy: upper, lower, digit, special, 16+ chars
function generatePassword() {
  const random = crypto.randomBytes(9).toString("base64").replace(/[^A-Za-z0-9]/g, "");
  return `Sn${random}9!`;
}

async function deleteTestAccount() {
  const { error } = await supabase.from("users").delete().eq("email", account.email);
  if (error) throw new Error(`Could not delete profile: ${error.message}`);
  await supabase.from("dual_role_accounts").delete().eq("email", account.email);
  console.log(`Deleted the SkillNest profile for ${account.email}.`);
  console.log("Also delete its Supabase Auth user: Dashboard → Authentication → Users.");
}

async function createTestAccount() {
  const { data: existing } = await supabase.from("users").select("user_id").eq("email", account.email).maybeSingle();
  if (existing) {
    console.log(`${account.email} already exists. Its password was printed when it was created.`);
    console.log("To start over: run with --delete, remove the Auth user in the dashboard, then run again.");
    return;
  }

  const password = process.env.TEST_ADMIN_PASSWORD || generatePassword();

  const { data: authData, error: authError } = await supabase.auth.signUp({
    email: account.email,
    password,
    options: { data: { full_name: account.name, role: account.role } }
  });
  if (authError) throw new Error(`Supabase Auth sign-up failed: ${authError.message}`);
  const userId = authData.user?.id;
  if (!userId) throw new Error("Supabase Auth did not return a user id.");

  const { error: profileError } = await supabase.from("users").insert({
    user_id: userId,
    full_name: account.name,
    email: account.email,
    role: account.role,
    password_hash: "SUPABASE_AUTH_MANAGED",
    address: "Test Address, Kottayam, Kerala - 686001, India",
    is_verified: true
  });
  if (profileError) throw new Error(`Profile creation failed: ${profileError.message}`);

  // Marks the email as registered in both modes so mode-switching flows work
  const now = new Date().toISOString();
  const { error: dualError } = await supabase
    .from("dual_role_accounts")
    .upsert({ email: account.email, has_customer: account.role !== "provider", has_provider: account.role !== "customer", created_at: now, updated_at: now }, { onConflict: "email" });
  if (dualError) console.warn(`(dual_role_accounts not updated: ${dualError.message}. Run the migration first if you need mode switching.)`);

  console.log(`\nTest ${account.role} created (development only):`);
  console.log(`  Email:    ${account.email}`);
  console.log(`  Password: ${password}`);
  console.log(`\nLog in at http://localhost:5173/login. ${account.hint}`);
}

(process.argv.includes("--delete") ? deleteTestAccount() : createTestAccount()).catch((err) => {
  console.error(err.message);
  process.exit(1);
});
