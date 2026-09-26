const supabase = require("../../config/supabase");
const notificationService = require("../payments-notifications/notification.service");
const { logSecurityEvent } = require("../security/securityAudit");

const httpError = (status, message) => Object.assign(new Error(message), { status });
const fail = (message, cause) => Object.assign(new Error(message), { cause });

/**
 * Administration Module (SDD §4.4): platform overview, booking monitoring,
 * category catalogue, review moderation and account suspension.
 */
class AdminService {
  async getStats() {
    const [usersRes, bookingsRes, paymentsRes, reviewsRes, reportsRes] = await Promise.all([
      supabase.from("users").select("role, is_verified"),
      supabase.from("bookings").select("status"),
      supabase.from("payments").select("amount, payment_status"),
      supabase.from("reviews").select("rating"),
      supabase.from("review_reports").select("status")
    ]);
    if (usersRes.error || bookingsRes.error || paymentsRes.error) {
      throw fail("Failed to load platform statistics.", usersRes.error || bookingsRes.error || paymentsRes.error);
    }

    const count = (rows, pick) => rows.reduce((acc, r) => {
      const key = pick(r);
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});

    const users = usersRes.data || [];
    const payments = paymentsRes.data || [];
    const reviews = reviewsRes.data || [];
    const revenue = payments
      .filter((p) => String(p.payment_status).toLowerCase() === "success")
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const refunded = payments
      .filter((p) => String(p.payment_status).toLowerCase() === "refunded")
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    return {
      users: {
        total: users.length,
        by_role: count(users, (u) => u.role || "customer"),
        providers_pending: users.filter((u) => u.role === "provider" && !u.is_verified).length
      },
      bookings: {
        total: (bookingsRes.data || []).length,
        by_status: count(bookingsRes.data || [], (b) => b.status)
      },
      payments: {
        revenue,
        refunded,
        by_status: count(payments, (p) => String(p.payment_status).toLowerCase())
      },
      reviews: {
        total: reviews.length,
        average: reviews.length ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10 : null,
        open_reports: (reportsRes.data || []).filter((r) => r.status === "open").length
      }
    };
  }

  async listBookings({ status, limit = 200 }) {
    let query = supabase
      .from("bookings")
      .select("booking_id, customer_id, booking_date, booking_time, status, total_amount, created_at, services(service_name, provider_id)")
      .order("created_at", { ascending: false })
      .limit(Math.min(Number(limit) || 200, 500));
    if (status) query = query.eq("status", status);

    const { data: bookings, error } = await query;
    if (error) throw fail("Failed to load bookings.", error);

    const bookingIds = bookings.map((b) => b.booking_id);
    const userIds = [...new Set(bookings.flatMap((b) => [b.customer_id, b.services?.provider_id]).filter(Boolean))];

    const [{ data: users }, { data: payments }] = await Promise.all([
      userIds.length ? supabase.from("users").select("user_id, full_name").in("user_id", userIds) : { data: [] },
      bookingIds.length ? supabase.from("payments").select("booking_id, payment_status, amount").in("booking_id", bookingIds) : { data: [] }
    ]);
    const names = Object.fromEntries((users || []).map((u) => [u.user_id, u.full_name]));
    const paymentByBooking = Object.fromEntries((payments || []).map((p) => [p.booking_id, p]));

    return bookings.map((b) => ({
      booking_id: b.booking_id,
      service_name: b.services?.service_name || "Service",
      customer_name: names[b.customer_id] || "Customer",
      provider_name: names[b.services?.provider_id] || "Provider",
      booking_date: b.booking_date,
      booking_time: b.booking_time,
      status: b.status,
      total_amount: b.total_amount,
      payment_status: paymentByBooking[b.booking_id]?.payment_status?.toLowerCase() || null,
      created_at: b.created_at
    }));
  }

  // ---------- Categories ----------

  validateCategory({ category_name, description }) {
    const name = String(category_name || "").trim();
    if (name.length < 2 || name.length > 100) throw httpError(400, "Category name must be 2–100 characters.");
    return { category_name: name, description: String(description || "").trim().slice(0, 500) || null };
  }

  async createCategory(body) {
    const row = this.validateCategory(body);
    const { data, error } = await supabase.from("service_categories").insert(row).select().single();
    if (error?.code === "23505") throw httpError(409, "A category with this name already exists.");
    if (error) throw fail("Failed to create category.", error);
    return data;
  }

  async updateCategory(id, body) {
    const row = this.validateCategory(body);
    const { data, error } = await supabase
      .from("service_categories")
      .update({ ...row, updated_at: new Date().toISOString() })
      .eq("category_id", id)
      .select()
      .maybeSingle();
    if (error?.code === "23505") throw httpError(409, "A category with this name already exists.");
    if (error) throw fail("Failed to update category.", error);
    if (!data) throw httpError(404, "Category not found.");
    return data;
  }

  async deleteCategory(id) {
    const { count } = await supabase
      .from("services")
      .select("service_id", { count: "exact", head: true })
      .eq("category_id", id);
    if (count > 0) {
      throw httpError(409, `This category is used by ${count} service${count === 1 ? "" : "s"}. Move them to another category first.`);
    }
    const { data, error } = await supabase.from("service_categories").delete().eq("category_id", id).select().maybeSingle();
    if (error) throw fail("Failed to delete category.", error);
    if (!data) throw httpError(404, "Category not found.");
  }

  // ---------- Reviews ----------

  async listReviews({ filter = "all" }) {
    const { data: reviews, error } = await supabase
      .from("reviews")
      .select("*, bookings(service_id, services(service_name, provider_id))")
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) throw fail("Failed to load reviews.", error);

    const { data: reports } = await supabase.from("review_reports").select("*").eq("status", "open");
    const reportsByReview = {};
    (reports || []).forEach((r) => {
      (reportsByReview[r.review_id] = reportsByReview[r.review_id] || []).push({ reason: r.reason, created_at: r.created_at });
    });

    const reviewerIds = [...new Set(reviews.map((r) => r.reviewer_id))];
    const { data: reviewers } = reviewerIds.length
      ? await supabase.from("users").select("user_id, full_name").in("user_id", reviewerIds)
      : { data: [] };
    const names = Object.fromEntries((reviewers || []).map((u) => [u.user_id, u.full_name]));

    return reviews
      .map((r) => ({
        review_id: r.review_id,
        rating: r.rating,
        review_text: r.review_text,
        created_at: r.created_at,
        is_hidden: Boolean(r.is_hidden),
        hidden_reason: r.hidden_reason || null,
        reviewer_name: names[r.reviewer_id] || "Customer",
        service_name: r.bookings?.services?.service_name || "Service",
        reports: reportsByReview[r.review_id] || []
      }))
      .filter((r) => (filter === "reported" ? r.reports.length > 0 : filter === "hidden" ? r.is_hidden : true));
  }

  async moderateReview(id, { hidden, reason }, adminId) {
    const changes = hidden
      ? { is_hidden: true, hidden_reason: String(reason || "Violates community guidelines").slice(0, 300), hidden_by: adminId }
      : { is_hidden: false, hidden_reason: null, hidden_by: null };

    const { data, error } = await supabase.from("reviews").update(changes).eq("review_id", id).select().maybeSingle();
    if (error) throw fail("Failed to update review. Has migration 006 been applied?", error);
    if (!data) throw httpError(404, "Review not found.");

    await supabase
      .from("review_reports")
      .update({ status: hidden ? "resolved" : "dismissed" })
      .eq("review_id", id)
      .eq("status", "open");

    logSecurityEvent({ event: hidden ? "REVIEW_HIDDEN" : "REVIEW_RESTORED", actorId: adminId, detail: { review_id: id } });
    return data;
  }

  async deleteReview(id, adminId) {
    const { data, error } = await supabase.from("reviews").delete().eq("review_id", id).select().maybeSingle();
    if (error) throw fail("Failed to delete review.", error);
    if (!data) throw httpError(404, "Review not found.");
    logSecurityEvent({ event: "REVIEW_DELETED", actorId: adminId, detail: { review_id: id } });
  }

  // ---------- Accounts ----------

  async setAccountStatus(userId, { status, reason }, admin) {
    if (!["active", "suspended"].includes(status)) throw httpError(400, "Status must be 'active' or 'suspended'.");
    if (userId === admin.id) throw httpError(400, "You can't suspend your own account.");

    const { data: target } = await supabase.from("users").select("user_id, role, full_name").eq("user_id", userId).maybeSingle();
    if (!target) throw httpError(404, "User not found.");
    if (target.role === "admin") throw httpError(403, "Administrator accounts can't be suspended here.");

    const { data, error } = await supabase
      .from("users")
      .update({
        account_status: status,
        suspended_reason: status === "suspended" ? String(reason || "").slice(0, 300) || null : null,
        updated_at: new Date().toISOString()
      })
      .eq("user_id", userId)
      .select("user_id, full_name, email, role, account_status, suspended_reason")
      .single();
    if (error) throw fail("Failed to update the account. Has migration 006 been applied?", error);

    logSecurityEvent({
      event: status === "suspended" ? "ACCOUNT_SUSPENDED" : "ACCOUNT_REACTIVATED",
      userId,
      actorId: admin.id,
      detail: { reason: reason || null }
    });

    if (status === "active") {
      notificationService.createNotification({
        userId,
        title: "Account reactivated",
        message: "Your SkillNest account is active again. Welcome back!"
      }).catch(() => {});
    }
    return data;
  }
}

module.exports = new AdminService();
