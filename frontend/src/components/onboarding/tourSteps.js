/**
 * Guided tour steps per portal. Each step points at an element marked with
 * data-tour="<target>" (sidebar items are "nav-<item id>"); a step whose element
 * isn't on screen (e.g. the user removed that menu item) is shown centred instead.
 * `path` opens a page before the step is shown. `tip` is a short productivity or
 * revenue insight shown under the explanation.
 */
export const TOUR_STEPS = {
  CUSTOMER: [
    {
      title: "Welcome to SkillNest",
      body: "Book trusted local professionals — cooks, cleaners, beauticians, technicians and more — and keep every booking, payment and conversation in one place. This quick tour shows you around (about a minute).",
      icon: "Sparkles"
    },
    {
      target: "nav-explore",
      title: "Explore services",
      body: "Browse by category, compare prices and ratings, and open any service to see its provider, reviews and availability.",
      tip: "Only identity-verified providers are listed, so every result has passed a KYC check."
    },
    {
      target: "search",
      title: "Search anything",
      body: "Type a skill, service or category — results update as you type. Press Esc to clear.",
      tip: "Combine search with the price and rating filters to shortlist in seconds."
    },
    {
      target: "nav-bookings",
      title: "Track your bookings",
      body: "Every booking moves from pending → accepted → paid & confirmed → completed. Pay, reschedule, cancel or chat with your provider from here.",
      tip: "Pay soon after a provider accepts — the slot is confirmed only once payment goes through."
    },
    {
      target: "nav-requests",
      title: "Post a custom request",
      body: "Can't find exactly what you need? Describe it with your budget and date, and providers near you send quotes you can compare.",
      tip: "Requests with a clear budget and preferred date get quotes faster."
    },
    {
      title: "Chat beside your work",
      body: "Booking conversations open in a panel next to the page instead of covering it. Use the position button in the chat header to dock it right, left or as a floating window — drag its edge to resize.",
      icon: "MessageCircle"
    },
    {
      target: "nav-overview",
      path: "/dashboard/overview",
      title: "Your overview & insights",
      body: "Your stats and personalised suggestions — payments due, reviews to write, quotes waiting — live on the Overview page.",
      spotlight: "insights"
    },
    {
      target: "customize-nav",
      title: "Make the menu yours",
      body: "Reorder, remove or add shortcuts (like “Post a request” or “Password & security”) to the menu. Settings → Layout has the same options plus the chat position.",
      tip: "Put the things you use every day at the top."
    },
    {
      target: "notifications",
      title: "Stay in the loop",
      body: "Booking updates, payment receipts and new quotes arrive here."
    },
    {
      target: "profile",
      title: "Finish your profile",
      body: "Add your phone number and address in Settings so providers can reach you and booking forms fill in automatically.",
      tip: "You can replay this tour any time from Settings → Layout & tour."
    }
  ],

  PROVIDER: [
    {
      title: "Welcome to your provider portal",
      body: "Everything you need to run your business on SkillNest: services, bookings, payments, reviews and customer conversations. Let's take a one-minute look around.",
      icon: "Rocket"
    },
    {
      target: "nav-kyc",
      title: "Verify your identity first",
      body: "Complete the quick KYC check to get your verified badge.",
      tip: "Unverified providers are not shown in customer search — verification is the single biggest step to your first booking."
    },
    {
      target: "nav-services",
      title: "List your services",
      body: "Add each service with a price, duration, photo and a clear description of what's included.",
      tip: "Listings with a real photo and a specific description (what's included, what to prepare) stand out in search."
    },
    {
      target: "nav-availability",
      title: "Set your working hours",
      body: "Customers can only book the slots you mark as open, so you never get double-booked.",
      tip: "Once bookings come in, your Overview shows your busiest weekday — keep that day open."
    },
    {
      target: "nav-bookings",
      title: "Answer booking requests",
      body: "Accept or decline new requests, chat with the customer, and mark jobs complete. Payment confirms the booking.",
      tip: "Fast replies win bookings — customers often book the first provider who accepts."
    },
    {
      target: "nav-custom-requests",
      title: "Quote on custom requests",
      body: "Customers near you post jobs with a budget. Send a quote with a price and timeline to win extra work.",
      tip: "A short, specific message with your quote (what you'll do and when) beats a bare number."
    },
    {
      target: "nav-portfolio",
      title: "Show your work",
      body: "Upload photos of past jobs. Customers can open your portfolio from your service listings.",
      tip: "Before/after photos are the strongest proof of quality."
    },
    {
      target: "nav-service-areas",
      title: "Choose where you work",
      body: "Add the cities and localities you serve so nearby customers and requests find you."
    },
    {
      target: "nav-earnings",
      title: "Track your earnings",
      body: "See paid bookings, totals over time and your top services."
    },
    {
      title: "Chat beside your work",
      body: "Customer conversations open in a panel next to the page. Dock it right, left or as a floating window from the chat header, and drag its edge to resize.",
      icon: "MessageCircle"
    },
    {
      target: "nav-dashboard",
      path: "/provider-dashboard",
      title: "Growth insights",
      body: "Your Overview shows stats plus personalised suggestions to get more bookings and revenue — updated from your own data.",
      spotlight: "insights"
    },
    {
      target: "customize-nav",
      title: "Make the menu yours",
      body: "Reorder, remove or add shortcuts (like “Add a service”) to the menu. Settings → Layout has the same options plus the chat position.",
      tip: "You can replay this tour any time from Settings → Layout & tour."
    }
  ],

  ADMIN: [
    {
      title: "Admin console",
      body: "Moderate users, verify providers, watch bookings and manage categories and reviews.",
      icon: "ShieldCheck"
    },
    { target: "nav-overview", title: "Overview", body: "Platform-wide stats and what needs attention." },
    { target: "nav-kyc", title: "Provider KYC", body: "Review identity documents before providers can list services." },
    { target: "nav-reviews", title: "Review moderation", body: "Hide or remove reported reviews." },
    { target: "customize-nav", title: "Make the menu yours", body: "Reorder, remove or add shortcuts to this menu." }
  ]
};
