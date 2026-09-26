import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useWorkspace } from "../../context/WorkspaceContext";
import Icon from "../ui/Icon";
import { TOUR_STEPS } from "./tourSteps";

const GAP = 14;
const PAD = 6;

function findTarget(step) {
  for (const name of [step?.spotlight, step?.target]) {
    if (!name) continue;
    const el = document.querySelector(`[data-tour="${name}"]`);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/** Where the step card goes: beside the highlighted element if there's room, else below/above it */
function placeCard(rect, card) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampX = (x) => Math.max(16, Math.min(x, vw - card.w - 16));
  const clampY = (y) => Math.max(16, Math.min(y, vh - card.h - 16));
  if (!rect) return { left: (vw - card.w) / 2, top: Math.max(16, (vh - card.h) / 2) };

  if (rect.right + GAP + card.w + 16 <= vw) return { left: rect.right + GAP, top: clampY(rect.top + rect.height / 2 - card.h / 2) };
  if (rect.bottom + GAP + card.h + 16 <= vh) return { left: clampX(rect.left + rect.width / 2 - card.w / 2), top: rect.bottom + GAP };
  if (rect.top - GAP - card.h >= 16) return { left: clampX(rect.left + rect.width / 2 - card.w / 2), top: rect.top - GAP - card.h };
  if (rect.left - GAP - card.w >= 16) return { left: rect.left - GAP - card.w, top: clampY(rect.top + rect.height / 2 - card.h / 2) };
  return { left: clampX(16), top: clampY(vh - card.h - 16) };
}

/**
 * Step-by-step walkthrough of the portal for new users: dims the page, highlights one
 * part of the interface at a time and explains it, with a productivity or revenue tip.
 * Keyboard: → / Enter next, ← back, Esc skip.
 */
export default function ProductTour({ portal }) {
  const { user } = useAuth();
  const { finishTour } = useWorkspace();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const steps = TOUR_STEPS[portal] || [];
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const [card, setCard] = useState({ w: 360, h: 260 });
  // Re-render on resize even when nothing is highlighted, so a centred card stays centred
  const [, setViewport] = useState(null);
  const cardRef = useRef(null);

  const step = steps[index];
  const last = index === steps.length - 1;
  const finish = useCallback(() => finishTour(portal), [finishTour, portal]);

  // Some steps live on another page
  useEffect(() => {
    if (step?.path && pathname !== step.path) navigate(step.path);
  }, [step, pathname, navigate]);

  // Find and follow the highlighted element (it may appear a moment after navigation)
  useLayoutEffect(() => {
    let tries = 0;
    let timer;
    let scrolledTo = null;
    const measure = () => {
      // Look again each time: the preferred element (e.g. the insights panel) may appear after navigation
      const el = findTarget(step);
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      const wanted = step?.spotlight || step?.target;
      const found = el?.getAttribute("data-tour");
      if (wanted && found !== wanted && tries++ < 15) timer = setTimeout(measure, 80);
      if (!el) {
        setRect(null);
        return;
      }
      if (scrolledTo !== el) {
        scrolledTo = el;
        el.scrollIntoView({ block: "nearest", inline: "center" });
      }
      const r = el.getBoundingClientRect();
      setRect(r.width > 0 && r.height > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height, right: r.right, bottom: r.bottom } : null);
    };
    measure();
    const onChange = () => measure();
    window.addEventListener("resize", onChange);
    window.addEventListener("scroll", onChange, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", onChange);
      window.removeEventListener("scroll", onChange, true);
    };
  }, [step, pathname]);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return undefined;
    const update = () => setCard({ w: el.offsetWidth, h: el.offsetHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, [index]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight") setIndex((i) => Math.min(i + 1, steps.length - 1));
      else if (e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finish, steps.length]);

  if (!step) return null;

  const pos = placeCard(rect, card);
  const firstName = user?.name?.split(" ")[0];
  const title = index === 0 && firstName ? `${step.title}, ${firstName}!` : step.title;

  return (
    <div className="sn-tour" role="presentation">
      {rect ? (
        <div
          className="sn-tour-spot"
          style={{ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }}
          aria-hidden="true"
        />
      ) : (
        <div className="sn-tour-dim" aria-hidden="true" />
      )}

      <div
        ref={cardRef}
        className={`sn-tour-card${rect ? "" : " is-centered"}`}
        style={{ top: pos.top, left: pos.left }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sn-tour-title"
        aria-describedby="sn-tour-body"
        tabIndex={-1}
      >
        <div className="sn-tour-top">
          <span className="sn-tour-count">Step {index + 1} of {steps.length}</span>
          <button type="button" className="sn-tour-skip" onClick={finish}>Skip tour</button>
        </div>

        {step.icon && <span className="sn-tour-icon" aria-hidden="true"><Icon name={step.icon} /></span>}
        <h2 id="sn-tour-title">{title}</h2>
        <p id="sn-tour-body">{step.body}</p>

        {step.tip && (
          <div className="sn-tour-tip">
            <Icon name="Lightbulb" />
            <span><strong>Tip:</strong> {step.tip}</span>
          </div>
        )}

        <div className="sn-tour-progress" aria-hidden="true">
          {steps.map((s, i) => (
            <span key={i} className={i === index ? "is-current" : i < index ? "is-done" : ""} />
          ))}
        </div>

        <div className="sn-tour-actions">
          {index > 0 && (
            <button type="button" className="sn-btn sn-btn-secondary" onClick={() => setIndex(index - 1)}>
              Back
            </button>
          )}
          <button
            type="button"
            className="sn-btn sn-btn-primary"
            onClick={() => (last ? finish() : setIndex(index + 1))}
          >
            {last ? "Get started" : index === 0 ? "Show me around" : "Next"} {!last && <Icon name="ArrowRight" />}
          </button>
        </div>
      </div>
    </div>
  );
}
