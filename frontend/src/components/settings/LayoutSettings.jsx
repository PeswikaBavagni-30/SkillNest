import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { useWorkspace } from "../../context/WorkspaceContext";
import { CHAT_POSITIONS, CHAT_WIDTH } from "../../context/workspaceConstants";
import { useSidebar } from "../layout/AppHeader";
import NavEditor from "../layout/NavEditor";
import { ROLE_HOME } from "../layout/navConfig";
import Icon from "../ui/Icon";

const PORTAL_NAME = { CUSTOMER: "customer", PROVIDER: "provider", ADMIN: "admin" };

/** Settings → Layout & tour: how the workspace is arranged, saved per account in this browser */
export default function LayoutSettings() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const { prefs, updatePrefs, setChatPosition, setChatWidth, setNavLayout, resetNavLayout, startTour } = useWorkspace();
  const { portal, items } = useSidebar();

  const takeTour = () => {
    navigate(ROLE_HOME[portal] || "/dashboard");
    startTour(portal);
  };

  return (
    <>
      <section className="sn-settings-section">
        <header>
          <h2>Booking chat</h2>
          <p>Choose where conversations with {user?.role === "PROVIDER" ? "customers" : "providers"} open. You can also change this from the chat header while chatting.</p>
        </header>
        <div className="sn-choice-grid" role="radiogroup" aria-label="Chat position">
          {CHAT_POSITIONS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={prefs.chatPosition === p.id}
              className={`sn-choice${prefs.chatPosition === p.id ? " is-active" : ""}`}
              onClick={() => setChatPosition(p.id)}
            >
              <span className={`sn-choice-preview sn-choice-preview--${p.id}`} aria-hidden="true">
                <i className="nav" />
                <i className="page" />
                <i className="chat" />
              </span>
              <span className="sn-choice-label"><Icon name={p.icon} /> {p.label}</span>
            </button>
          ))}
        </div>
        <div className="sn-settings-meta">
          <span>Docked width: {prefs.chatWidth}px — drag the panel's edge to resize.</span>
          {prefs.chatWidth !== CHAT_WIDTH.default && (
            <button type="button" className="sn-link-btn" onClick={() => setChatWidth(CHAT_WIDTH.default)}>Reset width</button>
          )}
        </div>
      </section>

      <section className="sn-settings-section">
        <header>
          <h2>Menu</h2>
          <p>
            Arrange the {PORTAL_NAME[portal]} menu on the left: drag or use the arrows to reorder, remove what you don't use,
            and add shortcuts. Changes apply straight away.
          </p>
        </header>
        <div className="sn-nav-editor-card">
          <NavEditor items={items} onChange={(layout) => setNavLayout(portal, layout)} onReset={() => resetNavLayout(portal)} />
        </div>
      </section>

      <section className="sn-settings-section">
        <header>
          <h2>Appearance & helpers</h2>
          <p>Theme and floating helpers.</p>
        </header>
        <div className="sn-toggle-list">
          <div className="sn-toggle-row">
            <div>
              <strong>Theme</strong>
              <span>Light or dark. The moon/sun button does the same.</span>
            </div>
            <div className="sn-segmented" role="radiogroup" aria-label="Theme">
              {["light", "dark"].map((t) => (
                <button key={t} type="button" role="radio" aria-checked={theme === t} className={theme === t ? "is-active" : ""} onClick={() => setTheme(t)}>
                  {t === "light" ? "Light" : "Dark"}
                </button>
              ))}
            </div>
          </div>
          <label className="sn-toggle-row">
            <div>
              <strong>SkillNest AI button</strong>
              <span>The assistant in the bottom-right corner.</span>
            </div>
            <input
              type="checkbox"
              className="sn-switch"
              checked={prefs.showAssistant}
              onChange={(e) => updatePrefs({ showAssistant: e.target.checked })}
            />
          </label>
        </div>
      </section>

      <section className="sn-settings-section">
        <header>
          <h2>Guided tour</h2>
          <p>A step-by-step walk through the {PORTAL_NAME[portal]} portal with tips to get more done. Your Overview page also shows personalised insights.</p>
        </header>
        <div className="sn-form-actions" style={{ justifyContent: "flex-start" }}>
          <button type="button" className="sn-btn sn-btn-primary" onClick={takeTour}>
            <Icon name="Compass" /> {prefs.tours?.[portal] ? "Take the tour again" : "Take the tour"}
          </button>
        </div>
      </section>
    </>
  );
}
