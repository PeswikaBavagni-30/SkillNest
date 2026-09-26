import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import { CHAT_WIDTH } from "./workspaceConstants";

/**
 * Per-user workspace preferences and shared UI state for signed-in pages:
 *  - where the booking chat opens (docked right / docked left / floating window) and its width
 *  - the sidebar layout per portal (order, hidden items, extra items the user added)
 *  - whether the AI assistant button is shown
 *  - which guided tours the user has finished
 * plus the booking conversation that is currently open, so it stays open while
 * the user moves between pages.
 *
 * Preferences are stored in this browser, per account.
 */

const DEFAULTS = {
  chatPosition: "right",
  chatWidth: CHAT_WIDTH.default,
  showAssistant: true,
  nav: {},
  tours: {}
};

const storageKey = (userId) => `skillnest-workspace-${userId}`;

function loadPrefs(userId) {
  if (!userId) return DEFAULTS;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(userId)) || "null");
    return saved && typeof saved === "object" ? { ...DEFAULTS, ...saved } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

const WorkspaceContext = createContext(null);

export function WorkspaceProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id || null;

  const [prefsState, setPrefsState] = useState(() => ({ userId, prefs: loadPrefs(userId) }));
  // Switching accounts loads that account's preferences
  const prefs = prefsState.userId === userId ? prefsState.prefs : loadPrefs(userId);

  const updatePrefs = useCallback(
    (patch) => {
      setPrefsState((prev) => {
        const base = prev.userId === userId ? prev.prefs : loadPrefs(userId);
        const next = { ...base, ...(typeof patch === "function" ? patch(base) : patch) };
        if (userId) {
          try {
            localStorage.setItem(storageKey(userId), JSON.stringify(next));
          } catch {
            // storage unavailable: preferences last for this visit only
          }
        }
        return { userId, prefs: next };
      });
    },
    [userId]
  );

  // ----- booking chat -----
  // { userId, booking, otherPartyName } — a conversation belongs to the account that opened it,
  // so signing out or switching accounts closes it
  const [chatState, setChatState] = useState(null);
  const chat = chatState && chatState.userId === userId ? chatState : null;
  const openChat = useCallback((booking, otherPartyName) => setChatState({ userId, booking, otherPartyName }), [userId]);
  const closeChat = useCallback(() => setChatState(null), []);

  const setChatPosition = useCallback((chatPosition) => updatePrefs({ chatPosition }), [updatePrefs]);
  const setChatWidth = useCallback(
    (w) => updatePrefs({ chatWidth: Math.round(Math.min(CHAT_WIDTH.max, Math.max(CHAT_WIDTH.min, w))) }),
    [updatePrefs]
  );

  // ----- sidebar layout -----
  const setNavLayout = useCallback(
    (portal, layout) => updatePrefs((p) => ({ nav: { ...p.nav, [portal]: layout } })),
    [updatePrefs]
  );
  const resetNavLayout = useCallback(
    (portal) =>
      updatePrefs((p) => {
        const nav = { ...p.nav };
        delete nav[portal];
        return { nav };
      }),
    [updatePrefs]
  );

  // ----- guided tour -----
  const [tour, setTour] = useState(null); // portal whose tour is running
  const startTour = useCallback((portal) => setTour(portal), []);
  const finishTour = useCallback(
    (portal) => {
      setTour(null);
      updatePrefs((p) => ({ tours: { ...p.tours, [portal]: true } }));
    },
    [updatePrefs]
  );

  const value = useMemo(
    () => ({
      prefs,
      updatePrefs,
      chat,
      openChat,
      closeChat,
      setChatPosition,
      setChatWidth,
      setNavLayout,
      resetNavLayout,
      tour,
      startTour,
      finishTour
    }),
    [prefs, updatePrefs, chat, openChat, closeChat, setChatPosition, setChatWidth, setNavLayout, resetNavLayout, tour, startTour, finishTour]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useWorkspace = () => useContext(WorkspaceContext);
