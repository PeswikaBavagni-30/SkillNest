const LABELS = {
  top_rated: { text: "★ Top rated", title: "Rated highly by many customers", cls: "gold" },
  popular: { text: "🔥 Popular", title: "Booked and completed often", cls: "warm" },
  new: { text: "✨ New", title: "Recently listed: be one of the first to book", cls: "cool" },
  nearby: { text: "📍 Near you", title: "Within 3 km of your location", cls: "green" }
};

/** Earned badges (the API decides) plus distance. "Verified" has its own chip on the card. */
export default function ServiceBadges({ service }) {
  const badges = (service.badges || []).filter((b) => LABELS[b]);
  if (!badges.length && service.distance_km == null) return null;
  return (
    <div className="sn-badges">
      {badges.map((b) => (
        <span key={b} className={`sn-badge sn-badge-${LABELS[b].cls}`} title={LABELS[b].title}>{LABELS[b].text}</span>
      ))}
      {service.distance_km != null && (
        <span className="sn-badge sn-badge-plain" title="Approximate distance to the provider's area">~{service.distance_km} km away</span>
      )}
    </div>
  );
}
