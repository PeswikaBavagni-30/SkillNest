import { useState } from "react";
import { Link } from "react-router-dom";
import Icon from "../ui/Icon";

const INITIAL = 4;

/**
 * "Insights for you" on the Overview pages: personalised suggestions to get more
 * done or earn more (see utils/insights.js), most urgent first.
 */
export default function InsightsPanel({ insights, title = "Insights for you", emptyText }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? insights : insights.slice(0, INITIAL);

  return (
    <section className="sn-panel sn-insights" data-tour="insights" aria-labelledby="sn-insights-title">
      <div className="sn-insights-head">
        <h3 id="sn-insights-title"><Icon name="Lightbulb" /> {title}</h3>
        {insights.length > 0 && <span className="sn-muted">{insights.length} suggestion{insights.length === 1 ? "" : "s"}</span>}
      </div>

      {insights.length === 0 ? (
        <p className="sn-muted">{emptyText || "You're all caught up — nothing needs your attention right now."}</p>
      ) : (
        <ul className="sn-insight-list">
          {shown.map((insight) => (
            <li key={insight.id} className={`sn-insight sn-insight--${insight.tone || "info"}`}>
              <span className="sn-insight-icon" aria-hidden="true"><Icon name={insight.icon || "Lightbulb"} /></span>
              <div className="sn-insight-text">
                <strong>{insight.title}</strong>
                <span>{insight.body}</span>
                {insight.action && (
                  <Link to={insight.action.to} className="sn-btn sn-btn-secondary">
                    {insight.action.label} <Icon name="ArrowRight" />
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {insights.length > INITIAL && (
        <button type="button" className="sn-link-btn" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show fewer" : `Show ${insights.length - INITIAL} more`}
        </button>
      )}
    </section>
  );
}
