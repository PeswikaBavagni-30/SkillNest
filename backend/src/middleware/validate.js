const { z } = require("zod");

/**
 * Server-side input validation (SDD §9.5, NFR-SEC7).
 * validate(schema) checks req.body before the controller runs and replaces it
 * with the parsed (trimmed / coerced) value. Unknown fields are kept so older
 * clients keep working; controllers still apply their business rules.
 */
const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue.path.join(".");
    return res.status(400).json({
      success: false,
      message: field ? `${field}: ${issue.message}` : issue.message
    });
  }
  req.body = result.data;
  return next();
};

const uuid = z.string().trim().uuid("must be a valid id");
const text = (min, max) => z.string().trim().min(min, `must be at least ${min} characters`).max(max, `must be at most ${max} characters`);
const optionalText = (max) => z.string().trim().max(max, `must be at most ${max} characters`).optional().nullable();
const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "must be a date (YYYY-MM-DD)");
const money = z.coerce.number().positive("must be greater than zero").max(10000000);

const schemas = {
  login: z.object({
    email: z.string().trim().email("must be a valid email address"),
    password: z.string().min(1, "is required").max(200)
  }).passthrough(),

  createBooking: z.object({
    service_id: uuid,
    booking_date: isoDate,
    booking_time: text(1, 20),
    address: text(3, 500),
    city: optionalText(100),
    state: optionalText(100),
    pincode: optionalText(12),
    notes: optionalText(1000)
  }).passthrough(),

  bookingStatus: z.object({
    status: z.string().trim().toLowerCase().pipe(z.enum(["accepted", "rejected", "completed", "cancelled", "confirmed", "pending"])),
    reason: optionalText(500)
  }).passthrough(),

  createService: z.object({
    service_name: text(2, 150),
    category_id: uuid,
    description: optionalText(2000),
    price: money,
    duration_minutes: z.coerce.number().int().min(15, "must be at least 15 minutes").max(1440).optional(),
    location: optionalText(255),
    availability: z.boolean().optional(),
    image_url: optionalText(1000)
  }).passthrough(),

  updateService: z.object({
    service_name: text(2, 150).optional(),
    category_id: uuid.optional(),
    description: optionalText(2000),
    price: money.optional(),
    duration_minutes: z.coerce.number().int().min(15).max(1440).optional(),
    location: optionalText(255),
    availability: z.boolean().optional(),
    image_url: optionalText(1000)
  }).passthrough(),

  createReview: z.object({
    booking_id: uuid,
    rating: z.coerce.number().int().min(1).max(5),
    review_text: optionalText(2000)
  }).passthrough(),

  reportReview: z.object({
    reason: text(5, 500)
  }).passthrough(),

  paymentBooking: z.object({
    booking_id: uuid
  }).passthrough(),

  category: z.object({
    category_name: text(2, 100),
    description: optionalText(500)
  }).passthrough()
};

module.exports = { validate, schemas };
