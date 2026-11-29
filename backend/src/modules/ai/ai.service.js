const supabase = require("../../config/supabase");
const reviewService = require("../reviews/review.service");
const llm = require("./ai.llm");

// Hindi / Hinglish words people use for SkillNest's services -> English search words
const SYNONYMS = {
  chahiye: "need", chaiye: "need", safai: "clean", saaf: "clean", jhadu: "clean", pocha: "clean",
  darzi: "tailor", silai: "stitch", khana: "cook", rasoi: "cook", bawarchi: "cook", rasoiya: "cook",
  parlour: "beaut", parlor: "beaut", sundar: "beaut", mehendi: "mehndi", mistri: "repair",
  bijli: "electric", nal: "plumb", dhobi: "laundry", kapde: "laundry"
};
const normaliseQuery = (q) => q.split(/\s+/).map((w) => SYNONYMS[w.replace(/[^a-z]/g, "")] || w).join(" ");

// Filler words ignored when matching a query against the service catalog
const STOP_WORDS = new Set([
  "the", "and", "for", "you", "your", "can", "any", "are", "who", "how", "what", "where",
  "want", "need", "find", "search", "show", "looking", "look", "get", "some", "someone",
  "service", "services", "near", "nearby", "please", "help", "with", "from", "this", "that",
  "have", "has", "there", "available", "best", "good", "cheap", "book", "hire", "into", "about"
]);

const includesAny = (text, terms) => terms.some((t) => text.includes(t));

// Light stemming so "plumber" / "plumbing" or "cleaners" / "cleaning" match each other
const stem = (word) => {
  const stripped = word.replace(/(ing|ers|er|es|s)$/, "");
  return stripped.length >= 4 ? stripped : word;
};

const searchTerms = (query) =>
  query
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
    .map(stem);

// "post a request for bridal blouse stitching under ₹800" -> { title, budget }
const REQUEST_PATTERN = /\b(?:post|create|make|submit|raise)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:custom\s+)?(?:service\s+)?request\s+(?:for|to)\s+(.+)/i;
const BUDGET_PATTERN = /\s*(?:,|-)?\s*(?:under|below|within|for|budget(?:\s+of)?|max(?:imum)?)?\s*(?:₹|rs\.?|inr)\s*(\d[\d,]*)\s*(?:rupees|rs)?\s*$|\s*(?:under|below|within|budget(?:\s+of)?)\s*(\d[\d,]*)\s*(?:rupees|rs|₹)?\s*$/i;

function parseRequestDraft(message) {
  const match = message.match(REQUEST_PATTERN);
  if (!match) return null;
  let title = match[1].trim().replace(/[.!?]+$/, "");
  let budget = null;
  const budgetMatch = title.match(BUDGET_PATTERN);
  if (budgetMatch) {
    budget = Number((budgetMatch[1] || budgetMatch[2]).replace(/,/g, ""));
    title = title.slice(0, budgetMatch.index).trim();
  }
  if (title.length < 3) return null;
  return { title: title.charAt(0).toUpperCase() + title.slice(1, 120), budget };
}

const { CANCELLABLE_STATUSES } = require("../bookings/bookingLifecycle");

const truncate = (text, max) =>
  text.length > max ? `${text.substring(0, max).trimEnd()}...` : text;

/**
 * SkillNest-Aware AI Assistant & RAG Engine
 * Supplies contextualized responses using live catalog data,
 * user bookings, and verified platform knowledge.
 */
class AIService {
  /**
   * Main chat query handler
   * @param {Object} params
   * @param {string} params.message - User prompt
   * @param {Array} params.history - Conversation history
   * @param {Object} [params.user] - Authenticated user context (if any)
   */
  async handleChat({ message, history = [], user = null }) {
    if (!message || !message.trim()) {
      throw new Error("Message cannot be empty.");
    }

    const query = normaliseQuery(message.trim().toLowerCase());

    // 1. Fetch live platform context
    const { data: categories } = await supabase
      .from("service_categories")
      .select("category_id, category_name, description");

    let { data: services } = await supabase
      .from("services")
      .select("service_id, service_name, description, price, duration_minutes, location, availability, provider_id, service_categories(category_name)")
      .eq("availability", true)
      .limit(200);
    const providerIds = [...new Set((services || []).map((s) => s.provider_id))];
    const { data: providers } = providerIds.length
      ? await supabase.from("users").select("user_id, full_name, is_verified").in("user_id", providerIds)
      : { data: [] };
    const providerById = Object.fromEntries((providers || []).map((pr) => [pr.user_id, pr]));
    // Unverified providers can't take bookings, and the public listing hides them: so does the assistant
    services = (services || []).filter((s) => providerById[s.provider_id]?.is_verified)
      .map((s) => ({ ...s, provider_name: providerById[s.provider_id]?.full_name }));

    // 2. Rank services by how many search terms they match
    const terms = searchTerms(query);
    const matchedServices = (services || [])
      .map((s) => {
        const haystack = [
          s.service_name,
          s.description,
          s.service_categories?.category_name,
          s.location
        ].join(" ").toLowerCase();
        const score = terms.filter((t) => haystack.includes(t)).length;
        return { service: s, score };
      })
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((m) => m.service);

    // 3. Intent detection and grounded response construction (first match wins)
    let reply = "";
    let suggestedActions = [];
    // Actions the user must confirm in the chat UI before the frontend performs them
    let confirmActions = [];
    let showServiceCards = false;
    const requestDraft = parseRequestDraft(message.trim());
    const wantsCancel = /\bcancel\b/.test(query) && includesAny(query, ["booking", "appointment", "order", "my "]);

    // ACTION: Cancel one of my bookings
    if (wantsCancel) {
      if (!user) {
        reply = "Please **log in** first, then I can cancel a booking for you.";
        suggestedActions = ["How do I book a service?"];
      } else {
        const { data: bData } = await supabase
          .from("bookings")
          .select("booking_id, booking_date, booking_time, status, total_amount, services(service_name)")
          .eq("customer_id", user.id)
          .in("status", CANCELLABLE_STATUSES)
          .order("booking_date", { ascending: true })
          .limit(5);
        const cancellable = bData || [];

        if (cancellable.length === 0) {
          reply = "You don't have any upcoming bookings that can be cancelled.";
          suggestedActions = ["Show my bookings", "Find tailoring services"];
        } else {
          reply = cancellable.length === 1
            ? "Here's the booking you can cancel. Tap it and confirm to cancel. If you already paid, the refund is issued automatically."
            : "Which booking should I cancel? Tap one and confirm. If you already paid, the refund is issued automatically.";
          confirmActions = cancellable.map((b) => ({
            type: "cancel_booking",
            booking_id: b.booking_id,
            label: `Cancel ${b.services?.service_name || "booking"} on ${b.booking_date} at ${String(b.booking_time).slice(0, 5)}`,
            confirm_text: `Cancel your ${b.services?.service_name || ""} booking on ${b.booking_date}? This can't be undone.`
          }));
          suggestedActions = ["Show my bookings"];
        }
      }
    }
    // ACTION: Post a custom service request ("post a request for ...")
    else if (requestDraft) {
      if (!user) {
        reply = "Please **log in** first, then I can post that request for you.";
        suggestedActions = ["How do custom requests work?"];
      } else {
        reply = `I can post this **Custom Service Request** for you:\n\n• Title: **${requestDraft.title}**\n• Budget: ${requestDraft.budget ? `₹${requestDraft.budget}` : "Not set (providers will quote)"}\n\nLocal providers will see it and send you quotes. Tap below to confirm.`;
        confirmActions = [{
          type: "create_request",
          title: requestDraft.title,
          description: message.trim(),
          budget: requestDraft.budget,
          label: `Post request: ${requestDraft.title}`,
          confirm_text: `Post "${requestDraft.title}" as a custom service request?`
        }];
        suggestedActions = ["How do custom requests work?"];
      }
    }
    // INTENT: Payments & refunds
    else if (includesAny(query, ["payment", "pay ", "pay?", "refund", "upi", "invoice", "money back", "didn't show", "didnt show", "no show", "not come"]) || query === "pay") {
      reply = `**Payments on SkillNest:**\n\n` +
        `• Payment is requested only after a provider **accepts** your booking.\n` +
        `• Open **My Service Bookings** in your Customer Dashboard and click **Pay Now** on an accepted booking.\n` +
        `• Payments go through **Razorpay** (cards, UPI, netbanking); the amount is set by SkillNest, never by the browser.\n` +
        `• If a **paid** booking is cancelled (by you or the provider), a **full refund** is issued automatically to your original payment method; banks usually take 5-7 working days.\n` +
        `• Provider didn't show up? **Cancel the booking** (refund is automatic) and report it via **Help**.\n` +
        `• You'll get a notification (bell icon) for every payment and refund update.`;
      suggestedActions = ["Show my bookings", "How do I book a service?", "Find tailoring services"];
    }
    // INTENT: Customer ↔ Provider mode switching / becoming a provider
    else if (includesAny(query, ["switch", "mode", "become a provider", "be a provider", "join as provider"])) {
      reply = `**Single Account Mode Switching on SkillNest:**\n\n` +
        `• SkillNest uses a unified account model—you don't need two separate accounts!\n` +
        `• Look at the top navigation bar for the **[ Customer Mode ▾ ]** or **[ Provider Mode ▾ ]** switcher dropdown.\n` +
        `• Click it and select your desired mode. You will switch instantaneously without having to log out!\n` +
        `• Your login session, phone number, and verified KYC status remain shared across both modes.`;
      suggestedActions = ["How does verification work?", "How do I add a service?", "Find tailoring services"];
    }
    // INTENT: Identity / KYC verification
    else if (includesAny(query, ["verif", "kyc", "aadhaar", "badge", "digilocker"])) {
      reply = `**Identity & KYC Verification for Providers:**\n\n` +
        `• SkillNest features an authorized identity verification system to build marketplace trust.\n` +
        `• In Provider Mode, open **Verify Identity** and upload a government ID (Aadhaar, PAN, voter ID: PDF, JPEG or PNG up to 4 MB).\n` +
        `• A SkillNest admin reviews it, usually within a day, and you're notified of the result.\n` +
        `• Documents are stored privately: only admins can open them, and they're never shown publicly.\n` +
        `• Once verified, your provider profile and service listings display the green **✓ Identity Verified** badge, ` +
        `which helps customers choose you with confidence.`;
      suggestedActions = ["Switch to Provider Mode", "How do I add a service?", "How do I add portfolio items?"];
    }
    // INTENT: Custom service requests (checked before bookings/search so "request a service" lands here)
    else if (includesAny(query, ["custom", "request", "quote", "bid"])) {
      reply = `**Custom Service Requests on SkillNest:**\n\n` +
        `• Need a tailored job (like bridal blouse stitching or custom home cooking) not listed in the catalog?\n` +
        `• Go to your Customer Dashboard and click **"Request Custom Service"**.\n` +
        `• Specify your title, category, description, budget, and required deadline.\n` +
        `• Local providers will view your request and submit custom price quotes.\n` +
        `• You review provider quotes and accept the best one—this seamlessly creates a booking in your dashboard for payment!\n\n` +
        `Shortcut: tell me "Post a request for bridal blouse stitching under ₹800" and I'll post it for you.`;
      suggestedActions = ["How do I book a service?", "Switch to Provider Mode", "Find tailoring services"];
    }
    // INTENT: Provider guidance (listing services, portfolio, descriptions)
    else if (
      includesAny(query, ["add service", "add a service", "list my service", "create service", "create a service", "portfolio", "description"])
    ) {
      reply = `**Provider Tips for Success:**\n\n` +
        `1. **Add a Service**: Switch to Provider Mode, open **My Services**, and click **Add Service** with a title, category, price, and duration.\n` +
        `2. **Add Real Work Photos**: Upload clear, authentic photos of your actual work instead of stock photos.\n` +
        `3. **Build Your Portfolio**: Add showcase images in your **Provider Portfolio** to prove your craftsmanship.\n` +
        `4. **Detailed Descriptions**: Specify what is included, materials required, and turnaround time.\n` +
        `5. **Get Verified**: Complete your KYC check to get the trust badge and boost client confidence.`;
      suggestedActions = ["How does verification work?", "Switch to Customer Mode", "How do payments work?"];
    }
    // INTENT: My bookings / booking status / cancellations
    else if (includesAny(query, ["my booking", "bookings", "status", "cancel", "track"])) {
      if (!user) {
        reply = `Please **log in** to see your bookings. Once signed in, I can show the status of your recent bookings right here.\n\n` +
          `You can also find them in **My Service Bookings** on your Customer Dashboard.`;
      } else {
        const { data: bData } = await supabase
          .from("bookings")
          .select("booking_id, booking_date, booking_time, status, total_amount, services(service_name)")
          .eq("customer_id", user.id)
          .order("created_at", { ascending: false })
          .limit(5);
        const userBookings = bData || [];

        if (userBookings.length > 0) {
          reply = `Here are your recent SkillNest bookings${user.name ? `, ${user.name.split(" ")[0]}` : ""}:\n\n` +
            userBookings.map((b, idx) =>
              `**${idx + 1}. ${b.services?.service_name || "Service Booking"}**\n` +
              `• Date & Time: ${b.booking_date} at ${b.booking_time}\n` +
              `• Status: **${(b.status || "pending").toUpperCase()}**\n` +
              `• Total Amount: ₹${b.total_amount}`
            ).join("\n\n") +
            `\n\nYou can view full details, cancel, or pay in the **My Service Bookings** section of your Customer Dashboard.`;
        } else {
          reply = `You don't have any bookings yet. Tell me what you need (e.g. "Find tailoring services") and I'll show matching providers!`;
        }
      }
      suggestedActions = ["How do payments work?", "How do I book a service?", "Post a Custom Service Request"];
    }
    // INTENT: How booking works
    else if (includesAny(query, ["how do i book", "how to book", "booking work", "make a booking", "book a service", "how do i hire"])) {
      reply = `**How Bookings Work on SkillNest:**\n\n` +
        `1. Browse services or ask me to find one (e.g. "Find a plumber").\n` +
        `2. Click **"Book Now"**, select your preferred date, time, and address.\n` +
        `3. The provider will review and accept your booking.\n` +
        `4. Once accepted, pay securely from **My Bookings** (Razorpay); the booking is then **confirmed**.\n` +
        `5. After the visit the provider marks it completed, and you can leave a review. Cancelling a paid booking refunds you automatically.`;
      suggestedActions = ["How do payments work?", "Browse all categories", "Post a Custom Service Request"];
    }
    // INTENT: Browse categories
    else if (includesAny(query, ["categor", "browse", "what services", "what can i book", "catalog"])) {
      const list = (categories || []).map((c) => `• **${c.category_name}**${c.description ? ` — ${truncate(c.description, 60)}` : ""}`);
      reply = list.length > 0
        ? `Here are the service categories on SkillNest:\n\n${list.join("\n")}\n\nTell me which one you're interested in and I'll find available providers.`
        : `No service categories are listed yet. You can still post a **Custom Service Request** and local providers will send you quotes.`;
      suggestedActions = (categories || []).slice(0, 3).map((c) => `Find ${c.category_name} services`);
      if (suggestedActions.length === 0) suggestedActions = ["Post a Custom Service Request"];
    }
    // INTENT: Support / contact
    else if (includesAny(query, ["support", "contact", "complaint", "problem", "issue", "report"])) {
      reply = `**Getting Help on SkillNest:**\n\n` +
        `• For a problem with a booking, open it in **My Service Bookings**—you can cancel it there, and paid cancellations are refunded automatically.\n` +
        `• Account, verification, or safety concerns are reviewed by the SkillNest admin team; you'll receive updates through the notification bell.\n` +
        `• You can also ask me here about bookings, payments, verification, or finding services.`;
      suggestedActions = ["Show my bookings", "How do payments work?", "How does verification work?"];
    }
    // INTENT: Service search / find services
    else if (
      includesAny(query, ["find", "need", "search", "looking for", "want", "hire", "tailor", "stitch", "blouse", "cook", "clean", "plumb", "repair", "electric", "salon"]) ||
      matchedServices.length > 0
    ) {
      if (matchedServices.length > 0) {
        showServiceCards = true;
        const shown = Math.min(matchedServices.length, 3);
        const priceList = matchedServices.slice(0, shown).map((m) => `• **${m.service_name}**: ₹${m.price}${m.duration_minutes ? ` (${m.duration_minutes} min)` : ""}${m.location ? `, ${m.location}` : ""}`).join("\n");
        reply = `I found ${shown} matching service${shown === 1 ? "" : "s"} on SkillNest:\n\n${priceList}\n\nTap **Book** on a card to pick a time. If none fit, you can post a **Custom Service Request**!`;

        suggestedActions = ["Post a Custom Service Request", "Browse all categories", "How do I book a service?"];
      } else {
        reply = `I couldn't find an exact pre-listed service for "${message}". However, you can create a **Custom Service Request**! Describe your requirement, budget, and preferred date, and verified local providers will submit custom price quotes for you.`;
        suggestedActions = ["Post a Custom Service Request", "Browse all categories", "Contact support"];
      }
    }
    // INTENT: What is SkillNest / who are you
    else if (includesAny(query, ["what is skillnest", "about skillnest", "who are you", "what are you", "what is this"])) {
      reply = "**SkillNest** connects you with trusted local professionals (cooks, cleaners, tailors, beauticians, technicians), many of them homemakers earning from their skills.\n\n" +
        "• Every provider's identity is checked before they can take bookings.\n" +
        "• You book a time slot, pay after the provider accepts, chat with them, and review the job afterwards.\n" +
        "• I'm the SkillNest assistant: I can find services, explain bookings and payments, and cancel bookings or post requests for you.";
      suggestedActions = ["Find services near me", "How do I book a service?", "How do I become a provider?"];
    }
    // INTENT: Safety, privacy, data
    else if (includesAny(query, ["safe", "privacy", "my data", "secure", "trust", "fraud", "scam"])) {
      reply = "**Your safety and privacy on SkillNest:**\n\n" +
        "• Providers must pass an ID check reviewed by an admin before they can list services.\n" +
        "• Public pages never show a provider's phone, email or home address; map locations are approximate (about 1 km).\n" +
        "• Payments run through Razorpay; SkillNest never sees or stores your card details, and will never ask for your OTP.\n" +
        "• Reviews can be reported, and accounts that break the rules are suspended.\n" +
        "• In an emergency, call **112** first, then report it via **Help**.";
      suggestedActions = ["How does verification work?", "How do payments work?", "Contact support"];
    }
    // DEFAULT: Helpful overview
    else {
      reply = `Hello${user?.name ? ` ${user.name.split(" ")[0]}` : ""}! I am **SkillNest AI**, your marketplace assistant. I can help you with:\n\n` +
        `• **Finding Services**: Tell me what you need (e.g., "Find tailoring services" or "I need a cook")\n` +
        `• **Custom Requests**: Need something bespoke? Learn how to post a custom request and get provider quotes\n` +
        `• **Mode Switching**: How to toggle between Customer and Provider modes using your single account\n` +
        `• **Identity KYC**: How provider identity verification works and builds client trust\n` +
        `• **Bookings & Payments**: Check booking statuses, payment flows, and refunds\n\n` +
        `What can I assist you with today?`;

      suggestedActions = [
        "How do I book a service?",
        "Find tailoring services",
        "How do I become a provider?",
        "How does verification work?",
        "Post a Custom Service Request"
      ];
    }

    const isAction = wantsCancel || Boolean(requestDraft);
    if (!isAction && llm.available()) {
      let recentBookings = [];
      if (user) {
        const { data: bData } = await supabase
          .from("bookings")
          .select("booking_date, booking_time, status, services(service_name)")
          .or(`customer_id.eq.${user.id},provider_id.eq.${user.id}`)
          .order("created_at", { ascending: false })
          .limit(5);
        recentBookings = bData || [];
      }
      const ratingsAll = await reviewService.getRatingsForServices(
        (matchedServices.length ? matchedServices : services || []).slice(0, 8).map((sv) => sv.service_id));
      const context = (matchedServices.length ? matchedServices : services || []).slice(0, 8)
        .map((sv) => ({ ...sv, ...(ratingsAll[sv.service_id] || {}) }));
      const smart = await llm.answer({ message, history, user, services: context, categories, bookings: recentBookings });
      if (smart) reply = smart;
    }

    const topMatches = showServiceCards ? matchedServices.slice(0, 3) : [];
    const ratings = await reviewService.getRatingsForServices(topMatches.map((s) => s.service_id));

    return {
      reply,
      confirm_actions: confirmActions,
      matched_services: topMatches.map((s) => ({
        service_id: s.service_id,
        service_name: s.service_name,
        category_name: s.service_categories?.category_name || null,
        price: s.price,
        duration_minutes: s.duration_minutes,
        location: s.location,
        avg_rating: ratings[s.service_id]?.avg_rating || null,
        review_count: ratings[s.service_id]?.review_count || 0
      })),
      suggested_actions: suggestedActions,
      suggestions: suggestedActions
    };
  }
}

module.exports = new AIService();
