import { useState } from "react";
import Icon from "../ui/Icon";
import { groupBySection, layoutFromItems } from "./navConfig";

/**
 * Lets a user arrange their sidebar: reorder items (drag, or the arrow buttons),
 * remove items, and add items or shortcuts back from the list below.
 * Items are reordered within their own section. Locked items (Settings) always stay.
 *
 * items: every item from arrangeNav() (visible and hidden), in display order
 * onChange(layout): save the new layout; onReset(): back to the default menu
 */
export default function NavEditor({ items, onChange, onReset, compact = false }) {
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);
  const [announce, setAnnounce] = useState("");

  const visible = items.filter((i) => !i.hidden);
  const available = items.filter((i) => i.hidden);

  const save = (next, message) => {
    onChange(layoutFromItems(next));
    if (message) setAnnounce(message);
  };

  // Neighbour in the same section, among the items shown in the menu
  const neighbour = (item, dir) => {
    const peers = visible.filter((i) => (i.section || "Menu") === (item.section || "Menu"));
    return peers[peers.findIndex((i) => i.id === item.id) + dir];
  };

  const moveBefore = (id, targetId, after = false) => {
    if (id === targetId) return;
    const next = items.filter((i) => i.id !== id);
    const moving = items.find((i) => i.id === id);
    let at = next.findIndex((i) => i.id === targetId);
    if (at === -1) return;
    if (after) at += 1;
    next.splice(at, 0, moving);
    save(next);
  };

  const move = (item, dir) => {
    const other = neighbour(item, dir);
    if (!other) return;
    moveBefore(item.id, other.id, dir > 0);
    setAnnounce(`${item.label} moved ${dir < 0 ? "up" : "down"}`);
  };

  const setHidden = (item, hidden) =>
    save(items.map((i) => (i.id === item.id ? { ...i, hidden } : i)), `${item.label} ${hidden ? "removed from" : "added to"} the menu`);

  const onDrop = (target) => {
    const moving = items.find((i) => i.id === dragId);
    setDragId(null);
    setOverId(null);
    if (!moving || (moving.section || "Menu") !== (target.section || "Menu")) return;
    const from = visible.findIndex((i) => i.id === moving.id);
    const to = visible.findIndex((i) => i.id === target.id);
    moveBefore(moving.id, target.id, from < to);
  };

  return (
    <div className={`sn-nav-editor${compact ? " is-compact" : ""}`}>
      <p className="sn-sr-only" aria-live="polite">{announce}</p>

      {groupBySection(visible).map((section) => (
        <div key={section.name} className="sn-nav-editor-group">
          <div className="sn-side-label">{section.name}</div>
          <ul>
            {section.items.map((item, idx) => {
              const draggingOther = dragId && dragId !== item.id;
              const sameSection = draggingOther && (items.find((i) => i.id === dragId)?.section || "Menu") === (item.section || "Menu");
              return (
                <li
                  key={item.id}
                  className={`sn-nav-editor-row${dragId === item.id ? " is-dragging" : ""}${overId === item.id && sameSection ? " is-over" : ""}`}
                  draggable
                  onDragStart={(e) => {
                    setDragId(item.id);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", item.id);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setOverId(null);
                  }}
                  onDragOver={(e) => {
                    if (!sameSection) return;
                    e.preventDefault();
                    setOverId(item.id);
                  }}
                  onDragLeave={() => setOverId((o) => (o === item.id ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault();
                    onDrop(item);
                  }}
                >
                  <span className="sn-nav-editor-grip" aria-hidden="true"><Icon name="GripVertical" /></span>
                  <Icon name={item.icon} />
                  <span className="sn-nav-editor-label">{item.label}</span>
                  <span className="sn-nav-editor-actions">
                    <button type="button" onClick={() => move(item, -1)} disabled={idx === 0} aria-label={`Move ${item.label} up`} title="Move up">
                      <Icon name="ChevronUp" />
                    </button>
                    <button type="button" onClick={() => move(item, 1)} disabled={idx === section.items.length - 1} aria-label={`Move ${item.label} down`} title="Move down">
                      <Icon name="ChevronDown" />
                    </button>
                    {item.locked ? (
                      <span className="sn-nav-editor-lock" title="Always in the menu — the menu is customised from here">
                        <Icon name="Lock" />
                      </span>
                    ) : (
                      <button type="button" className="is-remove" onClick={() => setHidden(item, true)} aria-label={`Remove ${item.label} from the menu`} title="Remove from menu">
                        <Icon name="X" />
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      <div className="sn-nav-editor-group">
        <div className="sn-side-label">Add to menu</div>
        {available.length === 0 ? (
          <p className="sn-nav-editor-empty">Everything is already in your menu.</p>
        ) : (
          <ul>
            {available.map((item) => (
              <li key={item.id} className="sn-nav-editor-row is-available">
                <Icon name={item.icon} />
                <span className="sn-nav-editor-label">
                  {item.label}
                  {item.extra && <em>Shortcut</em>}
                </span>
                <span className="sn-nav-editor-actions">
                  <button type="button" className="is-add" onClick={() => setHidden(item, false)} aria-label={`Add ${item.label} to the menu`} title="Add to menu">
                    <Icon name="Plus" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button type="button" className="sn-nav-editor-reset" onClick={() => { onReset(); setAnnounce("Menu reset to default"); }}>
        <Icon name="RotateCcw" /> Reset to default
      </button>
    </div>
  );
}
