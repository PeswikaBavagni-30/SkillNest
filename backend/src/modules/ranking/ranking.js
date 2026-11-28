/**
 * Search ranking and trust badges.
 *
 * Raw average rating is a bad sort key: one 5★ review beats 4.8★ from 100 reviews.
 * We use a Bayesian average instead: every service starts with PRIOR_WEIGHT "virtual"
 * reviews at the platform average, so a score only moves far from the mean once real
 * reviews back it up.
 *
 *   bayes = (C * m + sum_of_ratings) / (C + n)      C = prior weight, m = platform mean
 *
 * The Bayesian average alone fails when one service holds most of the reviews (it *is* the
 * platform mean), so ranking uses a lower confidence bound on top of it:
 *
 *   confident = bayes - 0.5 / sqrt(n + 1)       (the penalty fades as reviews accumulate)
 *
 * "Recommended" (the default sort) blends:
 *   quality    65%  bayes score, scaled 1-5 -> 0-1
 *   popularity 20%  completed bookings, log-scaled (diminishing returns)
 *   proximity  15%  only when the customer shared a location: closer is better
 * plus a small boost for new listings, so new providers get discovered at all.
 */
const PRIOR_WEIGHT = 5;
const DEFAULT_MEAN = 4.2; // used until the platform has enough reviews to compute its own
const NEW_LISTING_DAYS = 21;

const BADGES = {
  top_rated: { label: "Top rated", description: "Rated highly by many customers" },
  popular: { label: "Popular", description: "Booked and completed often" },
  new: { label: "New on SkillNest", description: "Recently listed, be one of the first to book" },
  nearby: { label: "Near you", description: "Within 3 km of your location" },
  verified: { label: "ID verified", description: "Identity checked by SkillNest" }
};

/** Platform-wide mean rating, weighted by number of reviews. */
function platformMean(services) {
  let sum = 0;
  let n = 0;
  for (const s of services) {
    if (s.review_count > 0 && s.avg_rating != null) {
      sum += Number(s.avg_rating) * s.review_count;
      n += s.review_count;
    }
  }
  return n >= 10 ? sum / n : DEFAULT_MEAN;
}

function bayesianRating(avg, count, mean, prior = PRIOR_WEIGHT) {
  const n = Number(count) || 0;
  const r = avg == null ? mean : Number(avg);
  return (prior * mean + r * n) / (prior + n);
}

const daysSince = (iso, now) => (iso ? (now - new Date(iso).getTime()) / 86400000 : Infinity);

/**
 * Adds ranking_score, bayes_rating, completed_bookings and badges[] to each service.
 * @param {Array} services        enriched services (avg_rating, review_count, provider, created_at)
 * @param {Object} completedById  service_id -> completed booking count
 * @param {Object} [opts]
 * @param {boolean} [opts.hasLocation] whether distance_km is meaningful
 */
function rankServices(services, completedById = {}, { hasLocation = false, now = Date.now() } = {}) {
  const mean = platformMean(services);
  const maxCompleted = Math.max(1, ...services.map((s) => completedById[s.service_id] || 0));

  return services.map((s) => {
    const completed = completedById[s.service_id] || 0;
    const reviews = Number(s.review_count) || 0;
    const bayes = bayesianRating(s.avg_rating, reviews, mean);
    const confident = bayes - 0.5 / Math.sqrt(reviews + 1);
    const quality = Math.max(0, (confident - 1) / 4);
    const popularity = Math.log1p(completed) / Math.log1p(maxCompleted);
    const proximity = hasLocation && s.distance_km != null ? 1 / (1 + s.distance_km / 5) : 0;
    const isNew = daysSince(s.created_at, now) <= NEW_LISTING_DAYS && reviews < 3;

    const weights = hasLocation ? { q: 0.65, p: 0.2, d: 0.15 } : { q: 0.75, p: 0.25, d: 0 };
    let score = weights.q * quality + weights.p * popularity + weights.d * proximity;
    if (isNew) score += 0.05; // discovery boost

    const badges = [];
    if (reviews >= 5 && bayes >= 4.5) badges.push("top_rated");
    if (completed >= 10) badges.push("popular");
    if (isNew) badges.push("new");
    if (hasLocation && s.distance_km != null && s.distance_km <= 3) badges.push("nearby");
    if (s.provider?.is_verified) badges.push("verified");

    return {
      ...s,
      bayes_rating: Math.round(bayes * 100) / 100,
      confident_rating: Math.round(confident * 1000) / 1000,
      completed_bookings: completed,
      ranking_score: Math.round(score * 1000) / 1000,
      badges
    };
  });
}

const SORTERS = {
  recommended: (a, b) => b.ranking_score - a.ranking_score,
  // "Top rated" by confidence-adjusted rating, not the raw average
  rating: (a, b) => b.confident_rating - a.confident_rating || b.review_count - a.review_count,
  popular: (a, b) => b.completed_bookings - a.completed_bookings || b.ranking_score - a.ranking_score,
  distance: (a, b) => (a.distance_km ?? Infinity) - (b.distance_km ?? Infinity),
  price_asc: (a, b) => Number(a.price) - Number(b.price),
  price_desc: (a, b) => Number(b.price) - Number(a.price),
  newest: (a, b) => new Date(b.created_at) - new Date(a.created_at)
};

module.exports = { rankServices, bayesianRating, platformMean, SORTERS, BADGES, PRIOR_WEIGHT };
