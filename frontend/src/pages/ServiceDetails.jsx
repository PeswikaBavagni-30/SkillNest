import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { API_BASE_URL } from "../config";
import AppHeader, { AppShell, PageContainer } from "../components/layout/AppHeader";
import Icon from "../components/ui/Icon";
import { getServicePhoto, handleServicePhotoError } from "../utils/serviceImages";
import { getInitial } from "../utils/initial";
import { ROLE_HOME } from "../components/layout/navConfig";
import "./Dashboard.css";

/**
 * Service Details page (SDD §5.1): full listing, provider, price, availability
 * and customer reviews, with a path into booking.
 */
export default function ServiceDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, token } = useAuth();

  const [service, setService] = useState(null);
  const [reviews, setReviews] = useState({ avg_rating: null, review_count: 0, reviews: [] });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`${API_BASE_URL}/api/services/${id}`).then((r) => r.json()),
      fetch(`${API_BASE_URL}/api/reviews/service/${id}`).then((r) => r.json())
    ])
      .then(([s, r]) => {
        if (!active) return;
        if (!s.success) throw new Error(s.message || "Service not found.");
        setService(s.service);
        if (r.success) setReviews(r);
      })
      .catch((err) => active && setError(err.message || "Couldn't load this service."));
    return () => {
      active = false;
    };
  }, [id]);

  const handleBook = () => {
    if (!user) return navigate("/login");
    if (user.role === "CUSTOMER" || user.role === "ADMIN") return navigate(`/dashboard?book=${id}`);
    setNotice("Switch to customer mode to book services.");
  };

  const handleReport = async (review) => {
    const reason = window.prompt("What's wrong with this review? Our moderators will take a look.");
    if (!reason) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/reviews/${review.review_id}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason })
      });
      const data = await res.json();
      setNotice(data.message || (res.ok ? "Reported." : "Couldn't report this review."));
    } catch {
      setNotice("Couldn't report this review. Check your connection.");
    }
  };

  const content = (
    <PageContainer>
      <Link to={user ? ROLE_HOME[user.role] || "/dashboard" : "/"} className="sn-btn sn-btn-secondary" style={{ marginBottom: 20 }}>
        ← Back
      </Link>

      {error && <div className="sn-alert sn-alert--danger" role="alert">{error}</div>}
      {!service && !error && <p className="sn-muted">Loading service…</p>}

      {service && (
        <div className="sn-detail">
          <div className="sn-detail-media">
            <img src={getServicePhoto(service)} alt={service.service_name} onError={(e) => handleServicePhotoError(e, service)} />
          </div>

          <div className="sn-detail-info sn-panel">
            <span className="sn-eyebrow">{service.service_categories?.category_name || "Service"}</span>
            <h1>{service.service_name}</h1>

            <div className="sn-detail-provider">
              <span className="sn-avatar">{getInitial(service.provider?.full_name, "S")}</span>
              <div>
                <strong>{service.provider?.full_name || "SkillNest provider"}</strong>
                <span>
                  {service.provider?.is_verified
                    ? <><Icon name="ShieldCheck" /> Identity verified</>
                    : "Verification pending"}
                </span>
              </div>
            </div>

            <div className="sn-detail-facts">
              <span><Icon name="Star" /> {reviews.review_count ? `${reviews.avg_rating} (${reviews.review_count} review${reviews.review_count === 1 ? "" : "s"})` : "New"}</span>
              <span><Icon name="Timer" /> {service.duration_minutes || 60} mins</span>
              <span><Icon name="MapPin" /> {service.location || "Local service area"}</span>
            </div>

            {service.description && <p className="sn-detail-desc">{service.description}</p>}

            {notice && <div className="sn-alert sn-alert--success" role="status">{notice}</div>}

            <div className="sn-detail-buy">
              <span className="service-price">Price: <strong>₹{service.price}</strong></span>
              <button
                type="button"
                className="sn-btn sn-btn-primary"
                onClick={handleBook}
                disabled={!service.availability || !service.provider?.is_verified}
                style={{ height: 46, padding: "0 24px", fontSize: 15 }}
              >
                {!service.availability ? "Currently unavailable" : user ? "Book this service" : "Sign in to book"}
              </button>
            </div>
          </div>
        </div>
      )}

      {service && (
        <section className="sn-panel" style={{ marginTop: 24 }}>
          <h3>Customer reviews</h3>
          {reviews.reviews.length === 0 ? (
            <p className="sn-muted">No reviews yet. Reviews appear after completed bookings.</p>
          ) : (
            <ul className="sn-review-list">
              {reviews.reviews.map((r) => (
                <li key={r.review_id}>
                  <div className="sn-review-head">
                    <span className="sn-star" aria-label={`${r.rating} out of 5`}>
                      {"★".repeat(r.rating)}<span className="sn-muted">{"★".repeat(5 - r.rating)}</span>
                    </span>
                    <strong>{r.reviewer_name}</strong>
                    <span className="sn-muted">{new Date(r.created_at).toLocaleDateString()}</span>
                  </div>
                  <p>{r.review_text || <em className="sn-muted">No written comment</em>}</p>
                  {user && (
                    <div className="sn-list-actions">
                      <button type="button" className="sn-btn sn-btn-secondary" onClick={() => handleReport(r)}>
                        <Icon name="TriangleAlert" /> Report
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </PageContainer>
  );

  if (!user) {
    return (
      <div className="dashboard-page">
        <AppHeader homeTo="/" title={service?.service_name || "Service"}>
          <Link to="/login" className="sn-btn sn-btn-secondary">Sign in</Link>
          <Link to="/register" className="sn-btn sn-btn-primary">Get started</Link>
        </AppHeader>
        {content}
      </div>
    );
  }

  return (
    <div className="dashboard-page">
      <AppShell>
        <AppHeader title="Service details" />
        {content}
      </AppShell>
    </div>
  );
}
