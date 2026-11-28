import { useEffect, useState } from "react";
import { NavLink, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { API_BASE_URL } from "../config";
import AppHeader, { AppShell, PageContainer } from "../components/layout/AppHeader";
import Icon from "../components/ui/Icon";
import { getInitial } from "../utils/initial";
import PasswordValidator from "../components/PasswordValidator";
import LayoutSettings from "../components/settings/LayoutSettings";
import NotificationSettings from "../components/settings/NotificationSettings";
import { ROLE_HOME } from "../components/layout/navConfig";
import "./Dashboard.css";

const SECTIONS = [
  { id: "profile", label: "Public profile", icon: "User" },
  { id: "email", label: "Email", icon: "Mail" },
  { id: "address", label: "Address & location", icon: "MapPin" },
  { id: "security", label: "Password & security", icon: "LockKeyhole" },
  { id: "notifications", label: "Notifications", icon: "Bell" },
  { id: "layout", label: "Layout & tour", icon: "Settings2" },
  { id: "provider", label: "Offer your services", icon: "Store", roles: ["CUSTOMER", "PROVIDER"] }
];


/** Calls an account endpoint; resolves with the JSON body or throws with the server's message */
async function accountRequest(token, path, method, body) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || "Something went wrong.");
  return data;
}

function Feedback({ state }) {
  if (!state?.text) return null;
  return (
    <div className={`sn-alert sn-alert--${state.ok ? "success" : "danger"}`} role={state.ok ? "status" : "alert"}>
      <Icon name={state.ok ? "CircleCheck" : "TriangleAlert"} /> {state.text}
    </div>
  );
}

/**
 * Account settings as a full page (GitHub-style): section menu on the left,
 * one form per section on the right. Each section saves on its own.
 */
export default function SettingsPage() {
  const { section = "profile" } = useParams();
  const navigate = useNavigate();
  const { user, token, updateUser, logoutUser, switchMode } = useAuth();

  const [account, setAccount] = useState(null);
  const [loadError, setLoadError] = useState("");

  // Profile
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [profileState, setProfileState] = useState(null);
  const [profileBusy, setProfileBusy] = useState(false);

  // Email
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailState, setEmailState] = useState(null);
  const [emailBusy, setEmailBusy] = useState(false);

  // Address
  const [address, setAddress] = useState({ street: "", area: "", city: "", state: "", pincode: "", country: "India" });
  const [addressState, setAddressState] = useState(null);
  const [addressBusy, setAddressBusy] = useState(false);

  // Password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordState, setPasswordState] = useState(null);
  const [passwordBusy, setPasswordBusy] = useState(false);

  useEffect(() => {
    let active = true;
    accountRequest(token, "/api/account", "GET")
      .then(({ account: a }) => {
        if (!active) return;
        setAccount(a);
        setName(a.name || "");
        setPhone(a.phone || "");
        setAddress({
          street: a.address || "",
          area: a.location?.area || "",
          city: a.location?.city || "",
          state: a.location?.state || "",
          pincode: a.location?.pincode || "",
          country: a.location?.country || "India"
        });
      })
      .catch((err) => active && setLoadError(err.message));
    return () => {
      active = false;
    };
  }, [token]);

  const sections = SECTIONS.filter((s) => !s.roles || s.roles.includes(user?.role));
  const current = sections.find((s) => s.id === section) ? section : "profile";

  // Provider access for customers (same account, same email)
  const [providerState, setProviderState] = useState(null);
  const [providerBusy, setProviderBusy] = useState(false);

  const becomeProvider = async () => {
    if (!window.confirm("Add provider access to this account? You'll switch to provider mode and be asked to verify your identity before you can list services.")) return;
    setProviderState(null);
    setProviderBusy(true);
    try {
      const data = await accountRequest(token, "/api/account/become-provider", "POST");
      updateUser(data.user);
      navigate("/provider-dashboard?verify=1");
    } catch (err) {
      setProviderState({ ok: false, text: err.message });
      setProviderBusy(false);
    }
  };

  const switchTo = async (mode) => {
    setProviderState(null);
    setProviderBusy(true);
    try {
      await switchMode(mode);
      navigate(mode === "provider" ? "/provider-dashboard" : "/dashboard");
    } catch (err) {
      setProviderState({ ok: false, text: err.message });
      setProviderBusy(false);
    }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    setProfileState(null);
    if (name.trim().length < 2) return setProfileState({ ok: false, text: "Name must be at least 2 characters." });
    if (phone.trim() && !/^\+?[0-9\s-]{10,15}$/.test(phone.trim())) {
      return setProfileState({ ok: false, text: "Enter a valid phone number, e.g. +91 98765 43210." });
    }
    setProfileBusy(true);
    try {
      const data = await accountRequest(token, "/api/account/profile", "PUT", { name: name.trim(), phone: phone.trim() });
      updateUser(data.user);
      setAccount((a) => ({ ...a, name: data.user.name, phone: data.user.phone || "" }));
      setProfileState({ ok: true, text: "Profile saved." });
    } catch (err) {
      setProfileState({ ok: false, text: err.message });
    } finally {
      setProfileBusy(false);
    }
  };

  const saveEmail = async (e) => {
    e.preventDefault();
    setEmailState(null);
    setEmailBusy(true);
    try {
      const data = await accountRequest(token, "/api/account/email", "POST", { new_email: newEmail.trim(), current_password: emailPassword });
      if (data.applied) {
        updateUser({ email: data.email });
        setAccount((a) => ({ ...a, email: data.email }));
      } else {
        setAccount((a) => ({ ...a, pending_email: data.pending_email }));
      }
      setEmailState({ ok: true, text: data.message });
      setNewEmail("");
      setEmailPassword("");
    } catch (err) {
      setEmailState({ ok: false, text: err.message });
    } finally {
      setEmailBusy(false);
    }
  };

  const saveAddress = async (e) => {
    e.preventDefault();
    setAddressState(null);
    if (!address.city.trim()) return setAddressState({ ok: false, text: "City is required so we can show providers near you." });
    if (address.pincode.trim() && !/^\d{6}$/.test(address.pincode.trim())) {
      return setAddressState({ ok: false, text: "PIN code must be 6 digits." });
    }
    setAddressBusy(true);
    try {
      const data = await accountRequest(token, "/api/account/profile", "PUT", {
        address: address.street.trim(),
        area: address.area.trim(),
        city: address.city.trim(),
        state: address.state.trim(),
        pincode: address.pincode.trim(),
        country: address.country.trim() || "India"
      });
      updateUser(data.user);
      if (user?.role === "CUSTOMER") localStorage.setItem("skillnest_customer_city", address.city.trim());
      setAccount((a) => ({ ...a, address: data.user.address || "", location: data.user.location }));
      setAddressState({ ok: true, text: "Address saved. Services are now matched to this location." });
    } catch (err) {
      setAddressState({ ok: false, text: err.message });
    } finally {
      setAddressBusy(false);
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    setPasswordState(null);
    if (newPassword !== confirmPassword) return setPasswordState({ ok: false, text: "The new passwords don't match." });
    setPasswordBusy(true);
    try {
      const data = await accountRequest(token, "/api/account/password", "POST", { current_password: currentPassword, new_password: newPassword });
      setPasswordState({ ok: true, text: data.message });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setPasswordState({ ok: false, text: err.message });
    } finally {
      setPasswordBusy(false);
    }
  };

  const signOut = () => {
    logoutUser();
    navigate("/login");
  };

  const field = (key) => ({
    value: address[key],
    onChange: (e) => setAddress({ ...address, [key]: e.target.value })
  });

  return (
    <div className="dashboard-page">
      <AppShell>
        <AppHeader homeTo={ROLE_HOME[user?.role] || "/dashboard"} title="Settings" />
        <PageContainer>
          {/* Identity header */}
          <div className="sn-settings-hero">
            <span className="sn-settings-avatar" aria-hidden="true">{getInitial(account?.name || user?.name, "U")}</span>
            <div>
              <h1>{account?.name || user?.name || "Your account"}</h1>
              <p>
                {account?.email || user?.email}
                {account && (
                  <>
                    {" · "}
                    <span className="sn-badge sn-badge--violet">{account.role.toLowerCase()}</span>
                    {account.role === "PROVIDER" && (
                      <span className={`sn-badge sn-badge--${account.is_verified ? "success" : "warning"}`} style={{ marginLeft: 6 }}>
                        {account.is_verified ? "Verified" : "Verification pending"}
                      </span>
                    )}
                  </>
                )}
              </p>
            </div>
          </div>

          {loadError && <div className="sn-alert sn-alert--danger" role="alert">{loadError}</div>}

          <div className="sn-settings">
            <nav className="sn-settings-nav" aria-label="Settings sections">
              {sections.map((s) => (
                <NavLink key={s.id} to={`/settings/${s.id}`} className={() => `sn-settings-link${current === s.id ? " is-active" : ""}`}>
                  <Icon name={s.icon} /> {s.label}
                </NavLink>
              ))}
            </nav>

            <div className="sn-settings-body">
              {!account && !loadError && current !== "layout" && <p className="sn-muted">Loading your account…</p>}

              {current === "layout" && <LayoutSettings />}

              {account && current === "profile" && (
                <section className="sn-settings-section">
                  <header>
                    <h2>Public profile</h2>
                    <p>Your name is shown to customers and providers on bookings. Your phone number is shared only with the other party of a booking.</p>
                  </header>
                  <form className="sn-form" onSubmit={saveProfile}>
                    <label>
                      Name
                      <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={100} />
                    </label>
                    <label>
                      Phone number
                      <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" autoComplete="tel" placeholder="+91 98765 43210" />
                    </label>
                    <div className="sn-settings-meta">
                      <span><Icon name="Calendar" /> Member since {new Date(account.member_since).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</span>
                    </div>
                    <Feedback state={profileState} />
                    <div className="sn-form-actions">
                      <button type="submit" className="sn-btn sn-btn-primary" disabled={profileBusy}>
                        {profileBusy ? "Saving…" : "Update profile"}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {account && current === "email" && (
                <section className="sn-settings-section">
                  <header>
                    <h2>Email</h2>
                    <p>This is the address you sign in with and where we send booking and payment updates.</p>
                  </header>
                  <div className="sn-settings-current">
                    <Icon name="Mail" />
                    <div>
                      <strong>{account.email}</strong>
                      <span>Primary · used for sign-in</span>
                    </div>
                  </div>
                  {account.pending_email && (
                    <div className="sn-alert sn-alert--warning">
                      <Icon name="Hourglass" /> Waiting for you to confirm <strong>&nbsp;{account.pending_email}</strong>. Check that inbox for the link.
                    </div>
                  )}
                  <form className="sn-form" onSubmit={saveEmail}>
                    <label>
                      New email address
                      <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} autoComplete="email" required />
                    </label>
                    <label>
                      Current password
                      <input type="password" value={emailPassword} onChange={(e) => setEmailPassword(e.target.value)} autoComplete="current-password" required />
                    </label>
                    <Feedback state={emailState} />
                    <div className="sn-form-actions">
                      <button type="submit" className="sn-btn sn-btn-primary" disabled={emailBusy}>
                        {emailBusy ? "Sending…" : "Change email"}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {account && current === "address" && (
                <section className="sn-settings-section">
                  <header>
                    <h2>Address & location</h2>
                    <p>
                      {account.role === "PROVIDER"
                        ? "Your base location. Customers in this city see your services; add more coverage areas under Service areas."
                        : "Your default service address. We use the city to show providers near you and pre-fill it when you book."}
                    </p>
                  </header>
                  <form className="sn-form" onSubmit={saveAddress}>
                    <label>
                      Street address / house details
                      <textarea rows={2} {...field("street")} autoComplete="street-address" placeholder="House no., building, street" />
                    </label>
                    <div className="sn-form-row">
                      <label>
                        Area / locality
                        <input {...field("area")} placeholder="e.g. Baker Junction" />
                      </label>
                      <label>
                        City *
                        <input {...field("city")} autoComplete="address-level2" required placeholder="e.g. Kottayam" />
                      </label>
                    </div>
                    <div className="sn-form-row sn-form-row--3">
                      <label>
                        State
                        <input {...field("state")} autoComplete="address-level1" placeholder="e.g. Kerala" />
                      </label>
                      <label>
                        PIN code
                        <input {...field("pincode")} inputMode="numeric" autoComplete="postal-code" placeholder="686001" maxLength={6} />
                      </label>
                      <label>
                        Country
                        <input {...field("country")} autoComplete="country-name" />
                      </label>
                    </div>
                    <Feedback state={addressState} />
                    <div className="sn-form-actions">
                      <button type="submit" className="sn-btn sn-btn-primary" disabled={addressBusy}>
                        {addressBusy ? "Saving…" : "Save address"}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {account && current === "provider" && (
                <section className="sn-settings-section">
                  <header>
                    <h2>{account.role === "PROVIDER" ? "Customer & provider modes" : "Offer your services"}</h2>
                    <p>
                      One SkillNest account can both book services and offer them. Your email, password,
                      profile and notifications stay the same; bookings you make and jobs you take are kept separate.
                    </p>
                  </header>

                  {account.can_switch_mode ? (
                    <>
                      <div className="sn-settings-current">
                        <Icon name="CircleCheck" />
                        <div>
                          <strong>This account has both customer and provider access</strong>
                          <span>You're in {account.role === "PROVIDER" ? "provider" : "customer"} mode. Switch any time from here or the top bar.</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="sn-btn sn-btn-primary"
                        disabled={providerBusy}
                        onClick={() => switchTo(account.role === "PROVIDER" ? "customer" : "provider")}
                      >
                        <Icon name="RefreshCw" /> Switch to {account.role === "PROVIDER" ? "customer" : "provider"} mode
                      </button>
                    </>
                  ) : account.role === "CUSTOMER" ? (
                    <>
                      <ol className="sn-steps-list">
                        <li><strong>Add provider access</strong> to this account. No new sign-up, same email and password.</li>
                        <li><strong>Verify your identity</strong> (KYC). An administrator reviews it, usually within a day.</li>
                        <li><strong>List your services</strong> and start receiving bookings from customers nearby.</li>
                      </ol>
                      <Feedback state={providerState} />
                      <button type="button" className="sn-btn sn-btn-primary" onClick={becomeProvider} disabled={providerBusy}>
                        <Icon name="Store" /> {providerBusy ? "Setting up…" : "Become a provider"}
                      </button>
                    </>
                  ) : (
                    <p className="sn-muted">
                      To book services as a customer with this same email, register as a customer and enter this account's
                      password. Customer access is then added to this account and you can switch modes.
                    </p>
                  )}
                  {account.can_switch_mode && <Feedback state={providerState} />}
                </section>
              )}

              {account && current === "notifications" && (
                <section className="sn-settings-section">
                  <header>
                    <h2>Notifications</h2>
                    <p>Choose how SkillNest reaches you outside the app.</p>
                  </header>
                  <NotificationSettings token={token} phone={account.phone} />
                </section>
              )}

              {account && current === "security" && (
                <>
                  <section className="sn-settings-section">
                    <header>
                      <h2>Change password</h2>
                      <p>Use at least 8 characters with upper and lower case letters, a number and a symbol.</p>
                    </header>
                    <form className="sn-form" onSubmit={savePassword}>
                      <label>
                        Current password
                        <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required />
                      </label>
                      <label>
                        New password
                        <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" required />
                      </label>
                      {newPassword && <PasswordValidator password={newPassword} />}
                      <label>
                        Confirm new password
                        <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" required />
                      </label>
                      <Feedback state={passwordState} />
                      <div className="sn-form-actions">
                        <button type="submit" className="sn-btn sn-btn-primary" disabled={passwordBusy}>
                          {passwordBusy ? "Updating…" : "Update password"}
                        </button>
                      </div>
                    </form>
                  </section>

                  <section className="sn-settings-section">
                    <header>
                      <h2>Sessions</h2>
                      <p>For your security you're signed out automatically after 30 minutes without activity, and after 5 wrong passwords sign-in is paused for 15 minutes.</p>
                    </header>
                    <button type="button" className="sn-btn sn-btn-danger" onClick={signOut}>
                      <Icon name="Lock" /> Sign out of this device
                    </button>
                  </section>
                </>
              )}
            </div>
          </div>
        </PageContainer>
      </AppShell>
    </div>
  );
}
