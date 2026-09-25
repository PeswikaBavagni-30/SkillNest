import { Link } from "react-router-dom";
import { getInitial } from "../../utils/initial";

/**
 * Shared top bar for every signed-in page.
 * `label` names the portal (e.g. "Provider"), `search` renders in the middle,
 * and children are the right-hand actions.
 */
export default function AppHeader({ homeTo = "/", label, search, children }) {
  return (
    <header className="sn-header">
      <div className="sn-header-inner">
        <Link to={homeTo} className="sn-brand">
          <span className="mini-leaf-logo" aria-hidden="true">
            <span></span>
            <span></span>
            <span></span>
          </span>
          <span className="sn-brand-name">SkillNest</span>
          {label && <span className="sn-brand-label">{label}</span>}
        </Link>

        {search && <div className="sn-header-search">{search}</div>}

        <div className="sn-header-actions">{children}</div>
      </div>
    </header>
  );
}

export function ProfileChip({ name, subtitle, fallbackInitial = "U", onClick, title }) {
  return (
    <button type="button" className="sn-profile-chip" onClick={onClick} title={title}>
      <span className="sn-avatar">{getInitial(name, fallbackInitial)}</span>
      <span className="sn-profile-text">
        <strong>{name}</strong>
        {subtitle && <span>{subtitle}</span>}
      </span>
    </button>
  );
}

export function PageContainer({ narrow = false, className = "", style, children }) {
  return (
    <main className={`sn-container${narrow ? " sn-container--narrow" : ""} ${className}`.trim()} style={style}>
      {children}
    </main>
  );
}
