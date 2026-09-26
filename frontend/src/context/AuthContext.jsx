import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { API_BASE_URL } from "../config";

const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem("skillnest_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [token, setToken] = useState(() => {
    return localStorage.getItem("skillnest_token") || null;
  });

  // Loading state indicates session verification in progress (Requirement 4)
  const [loading, setLoading] = useState(true);

  // Re-verify session with backend on initial application load (Requirement 4, 12)
  useEffect(() => {
    let isMounted = true;

    const verifySession = async () => {
      const storedToken = localStorage.getItem("skillnest_token");

      if (!storedToken) {
        if (isMounted) setLoading(false);
        return;
      }

      try {
        const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${storedToken}`
          }
        });

        const data = await response.json();

        if (response.ok && data.success && data.user) {
          if (isMounted) {
            setUser(data.user);
            localStorage.setItem("skillnest_user", JSON.stringify(data.user));
          }
        } else {
          // Token expired, invalid, or user is suspended -> clean logout
          if (isMounted) {
            setUser(null);
            setToken(null);
            localStorage.removeItem("skillnest_user");
            localStorage.removeItem("skillnest_token");
          }
        }
      } catch (err) {
        // Network error during verification - retain local session if present
        console.warn("Session verification warning:", err.message);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    verifySession();

    return () => {
      isMounted = false;
    };
  }, []);

  const loginUser = (userData, sessionToken) => {
    setUser(userData);
    setToken(sessionToken || "");
    localStorage.setItem("skillnest_user", JSON.stringify(userData));
    if (sessionToken) {
      localStorage.setItem("skillnest_token", sessionToken);
    }
  };

  const updateUser = (updatedFields) => {
    setUser((prev) => {
      const merged = { ...prev, ...updatedFields };
      localStorage.setItem("skillnest_user", JSON.stringify(merged));
      return merged;
    });
  };

  const switchMode = async (targetMode) => {
    const storedToken = localStorage.getItem("skillnest_token");
    if (!storedToken) throw new Error("No active session.");

    const res = await fetch(`${API_BASE_URL}/api/users/switch-mode`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${storedToken}`
      },
      body: JSON.stringify({ mode: targetMode })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || "Failed to switch mode.");
    }

    setUser(data.user);
    localStorage.setItem("skillnest_user", JSON.stringify(data.user));
    return data.user;
  };

  const logoutUser = useCallback(() => {
    const storedToken = localStorage.getItem("skillnest_token");
    if (storedToken) {
      // Revoke the session server-side; the local sign-out doesn't wait for it
      fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${storedToken}` }
      }).catch(() => {});
    }
    setUser(null);
    setToken(null);
    localStorage.removeItem("skillnest_user");
    localStorage.removeItem("skillnest_token");
  }, []);

  // Sign out after 30 minutes without any activity (SDD §9.2, NFR-SEC8)
  useEffect(() => {
    if (!user) return undefined;
    let timer;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        logoutUser();
        window.location.assign("/login?reason=idle");
      }, IDLE_TIMEOUT_MS);
    };
    const events = ["mousemove", "keydown", "click", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [user, logoutUser]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        loginUser,
        updateUser,
        switchMode,
        logoutUser,
        isAuthenticated: !!user
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
