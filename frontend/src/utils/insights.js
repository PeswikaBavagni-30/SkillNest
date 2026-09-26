/**
 * Personalised suggestions for the Overview pages, worked out from the user's own data.
 * Each insight: { id, tone: "danger"|"warning"|"success"|"info", icon, title, body, action?: { label, to } }
 * Most urgent first; the panel shows the top few.
 */

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const status = (b) => String(b.status || "").toLowerCase();
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Most common value of key(item) among items, with its count */
function mostCommon(items, key) {
  const counts = new Map();
  items.forEach((item) => {
    const k = key(item);
    if (k) counts.set(k, (counts.get(k) || 0) + 1);
  });
  let best = null;
  counts.forEach((count, k) => {
    if (!best || count > best.count) best = { key: k, count };
  });
  return best;
}

const weekdayOf = (dateStr) => {
  const d = new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : WEEKDAYS[d.getDay()];
};

export function providerInsights({ user, services = [], bookings = [], paymentsMap = {}, portfolio = [], serviceAreas = [], openRequests = [], unread = 0 }) {
  const out = [];
  const home = "/provider-dashboard";

  if (!user?.is_verified) {
    out.push({
      id: "verify", tone: "danger", icon: "ShieldCheck",
      title: "Verify your identity to appear in search",
      body: "Customers only see verified providers. Until your KYC is approved your services stay hidden.",
      action: { label: "Verify now", to: `${home}?verify=1` }
    });
  }

  const pending = bookings.filter((b) => status(b) === "pending");
  if (pending.length) {
    out.push({
      id: "pending", tone: "warning", icon: "Timer",
      title: `${plural(pending.length, "booking request")} waiting for you`,
      body: "Customers often book whoever answers first — accept or decline soon so they aren't left waiting.",
      action: { label: "Answer now", to: `${home}/bookings` }
    });
  }

  if (unread > 0) {
    out.push({
      id: "unread", tone: "warning", icon: "MessageCircle",
      title: `${plural(unread, "unread message")} from customers`,
      body: "Quick replies build trust and lead to better reviews.",
      action: { label: "Open bookings", to: `${home}/bookings` }
    });
  }

  if (services.length === 0) {
    out.push({
      id: "no-services", tone: "info", icon: "Plus",
      title: "Add your first service",
      body: "List what you offer with a price, duration and photo so customers can book you.",
      action: { label: "Add a service", to: `${home}/services?add=1` }
    });
  } else {
    const noPhoto = services.filter((s) => !s.image_url);
    if (noPhoto.length) {
      out.push({
        id: "photos", tone: "info", icon: "Camera",
        title: `${plural(noPhoto.length, "service")} without a photo`,
        body: `A real photo of your work makes a listing stand out${noPhoto.length === 1 ? ` — add one to “${noPhoto[0].service_name}”` : ""}.`,
        action: { label: "Edit services", to: `${home}/services` }
      });
    }
    const thin = services.filter((s) => String(s.description || "").trim().length < 60);
    if (thin.length) {
      out.push({
        id: "descriptions", tone: "info", icon: "PenLine",
        title: `${plural(thin.length, "listing")} could say more`,
        body: "Describe what's included, how long it takes and what the customer should prepare — detailed listings answer questions before they're asked.",
        action: { label: "Improve listings", to: `${home}/services` }
      });
    }
  }

  if (openRequests.length) {
    out.push({
      id: "requests", tone: "info", icon: "Megaphone",
      title: `${plural(openRequests.length, "custom request")} open near you`,
      body: "Each one is a customer with a budget ready to hire. Send a quote with a clear price and timeline.",
      action: { label: "Send quotes", to: `${home}/custom-requests` }
    });
  }

  if (!portfolio.length) {
    out.push({
      id: "portfolio", tone: "info", icon: "Palette",
      title: "Show customers your past work",
      body: "Before/after photos in your portfolio are strong proof of quality.",
      action: { label: "Add photos", to: `${home}/portfolio` }
    });
  }

  if (!serviceAreas.length && !user?.city && !user?.location?.city) {
    out.push({
      id: "areas", tone: "info", icon: "MapPin",
      title: "Tell customers where you work",
      body: "Add the cities and localities you serve so nearby customers and requests can find you.",
      action: { label: "Add service areas", to: `${home}/service-areas` }
    });
  }

  const unpaid = bookings.filter((b) => status(b) === "accepted" && paymentsMap[b.booking_id]?.payment_status !== "success");
  if (unpaid.length) {
    out.push({
      id: "unpaid", tone: "info", icon: "Wallet",
      title: `${plural(unpaid.length, "accepted booking")} not paid yet`,
      body: "A booking is confirmed only after the customer pays. A friendly message in the booking chat helps.",
      action: { label: "View bookings", to: `${home}/bookings` }
    });
  }

  // Revenue and scheduling insights from history
  const decided = bookings.filter((b) => ["accepted", "confirmed", "completed", "rejected"].includes(status(b)));
  const rejected = decided.filter((b) => status(b) === "rejected").length;
  if (decided.length >= 5 && rejected / decided.length > 0.3) {
    out.push({
      id: "declines", tone: "warning", icon: "CalendarDays",
      title: `You declined ${Math.round((rejected / decided.length) * 100)}% of requests`,
      body: "If it's mostly timing, close those hours in Availability so customers only request slots you can take.",
      action: { label: "Set availability", to: `${home}/availability` }
    });
  }

  const booked = bookings.filter((b) => ["confirmed", "completed", "accepted"].includes(status(b)));
  const top = mostCommon(booked, (b) => b.services?.service_name);
  if (top && top.count >= 3) {
    out.push({
      id: "top-service", tone: "success", icon: "TrendingUp",
      title: `“${top.key}” is your most booked service`,
      body: `${plural(top.count, "booking")} so far. Consider a related add-on or a bundled package for the same customers.`,
      action: { label: "Add a service", to: `${home}/services?add=1` }
    });
  }

  const busiest = mostCommon(booked, (b) => weekdayOf(b.booking_date));
  if (busiest && busiest.count >= 3) {
    out.push({
      id: "busiest-day", tone: "success", icon: "Calendar",
      title: `${busiest.key} is your busiest day`,
      body: `${plural(busiest.count, "booking")} fell on a ${busiest.key}. Keep it open in your availability — and consider opening extra slots.`,
      action: { label: "Availability", to: `${home}/availability` }
    });
  }

  const rated = services.filter((s) => s.review_count > 0);
  const reviews = rated.reduce((n, s) => n + s.review_count, 0);
  if (reviews >= 3) {
    const avg = rated.reduce((n, s) => n + s.avg_rating * s.review_count, 0) / reviews;
    if (avg >= 4.5) {
      out.push({
        id: "rating-high", tone: "success", icon: "Star",
        title: `Customers rate you ${avg.toFixed(1)} ★`,
        body: "Strong ratings support premium pricing — try a small price increase on your most booked service and watch demand.",
        action: { label: "Review prices", to: `${home}/services` }
      });
    } else if (avg < 4) {
      out.push({
        id: "rating-low", tone: "warning", icon: "Star",
        title: `Your average rating is ${avg.toFixed(1)} ★`,
        body: "Read your recent reviews for patterns — punctuality and clear communication are the easiest wins.",
        action: { label: "My services", to: `${home}/services` }
      });
    }
  } else if (bookings.some((b) => status(b) === "completed")) {
    out.push({
      id: "ask-reviews", tone: "info", icon: "Star",
      title: "Ask happy customers for a review",
      body: "Reviews appear on your listings and help new customers choose you. Mention it in the booking chat after a job."
    });
  }

  return out;
}

export function customerInsights({ user, bookings = [], paymentsMap = {}, requests = [], unread = 0 }) {
  const out = [];
  const home = "/dashboard";

  const unpaid = bookings.filter((b) => status(b) === "accepted" && paymentsMap[b.booking_id]?.payment_status !== "success");
  if (unpaid.length) {
    out.push({
      id: "pay", tone: "danger", icon: "Wallet",
      title: `${plural(unpaid.length, "booking")} waiting for payment`,
      body: "Your provider has accepted. Pay to confirm the slot — unpaid bookings aren't guaranteed.",
      action: { label: "Pay now", to: `${home}/bookings` }
    });
  }

  if (unread > 0) {
    out.push({
      id: "unread", tone: "warning", icon: "MessageCircle",
      title: `${plural(unread, "unread message")} from providers`,
      body: "Your provider may need details like directions or materials.",
      action: { label: "Open bookings", to: `${home}/bookings` }
    });
  }

  const quoted = requests.filter((r) => (r.responses || []).length > 0 && ["open", "responded"].includes(String(r.status || "").toLowerCase()));
  if (quoted.length) {
    const quotes = quoted.reduce((n, r) => n + r.responses.length, 0);
    out.push({
      id: "quotes", tone: "warning", icon: "Megaphone",
      title: `${plural(quotes, "quote")} waiting on your requests`,
      body: "Compare price, timeline and the provider's rating, then accept the best one to turn it into a booking.",
      action: { label: "Compare quotes", to: `${home}/requests` }
    });
  }

  const soon = bookings.filter((b) => {
    if (!["confirmed", "accepted"].includes(status(b))) return false;
    const at = new Date(`${b.booking_date}T${String(b.booking_time || "00:00").slice(0, 5)}`);
    const hours = (at - Date.now()) / 36e5;
    return hours >= 0 && hours <= 24;
  });
  if (soon.length) {
    out.push({
      id: "soon", tone: "info", icon: "Clock",
      title: `${plural(soon.length, "booking")} in the next 24 hours`,
      body: "Check the address and share any access details with your provider in the chat.",
      action: { label: "View bookings", to: `${home}/bookings` }
    });
  }

  const toReview = bookings.filter((b) => status(b) === "completed" && !b.review);
  if (toReview.length) {
    out.push({
      id: "review", tone: "info", icon: "Star",
      title: `Rate ${plural(toReview.length, "completed booking")}`,
      body: "Your review helps other customers and rewards good providers.",
      action: { label: "Write a review", to: `${home}/bookings` }
    });
  }

  if (!user?.phone || !user?.address) {
    out.push({
      id: "profile", tone: "info", icon: "User",
      title: "Complete your profile",
      body: "Saving your phone and address fills in booking forms for you and lets providers reach you on the day.",
      action: { label: "Open settings", to: !user?.phone ? "/settings/profile" : "/settings/address" }
    });
  }

  if (!bookings.length) {
    out.push({
      id: "first-booking", tone: "info", icon: "Compass",
      title: "Book your first service",
      body: "Every provider on SkillNest is identity-verified. Filter by rating to start with the best-reviewed.",
      action: { label: "Explore services", to: home }
    });
  } else {
    const fav = mostCommon(bookings, (b) => b.services?.service_categories?.category_name || b.services?.service_name);
    if (fav && fav.count >= 2) {
      out.push({
        id: "favourite", tone: "success", icon: "Sparkles",
        title: `You book “${fav.key}” often`,
        body: "Can't find the exact fit next time? Post a custom request and let providers compete with quotes.",
        action: { label: "Post a request", to: `${home}/requests?new=1` }
      });
    }
  }

  return out;
}
