// Tests never touch a real database or real keys: fake but well-formed settings.
// dotenv never overrides variables that are already set, so backend/.env can't leak in.
process.env.SUPABASE_URL = "https://test-project.supabase.co";
process.env.SUPABASE_PUBLISHABLE_KEY = "test-publishable-key";
process.env.SUPABASE_SECRET_KEY = "";
process.env.JWT_SECRET = "t".repeat(48);
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.RAZORPAY_KEY_ID = "";
process.env.RAZORPAY_KEY_SECRET = "";
delete process.env.VERCEL;
