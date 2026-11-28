import { useState } from "react";
import { API_BASE_URL } from "../../config";

const RADII = [2, 5, 10, 25, 50];

/**
 * "Services near me": device location or a typed place, a radius, and a list/map switch.
 * `origin` is { lat, lng, label } or null.
 */
export default function NearMeBar({ origin, onOriginChange, radiusKm, onRadiusChange, view, onViewChange }) {
  const [place, setPlace] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const useMyLocation = () => {
    setError("");
    if (!navigator.geolocation) {
      setError("Your browser can't share its location. Type an area or city instead.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(false);
        onOriginChange({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: "your location" });
      },
      (err) => {
        setBusy(false);
        setError(err.code === 1
          ? "Location permission was denied. Type an area or city instead."
          : "Couldn't get your location. Type an area or city instead.");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  };

  const searchPlace = async (e) => {
    e.preventDefault();
    const q = place.trim();
    if (q.length < 2) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE_URL}/api/location/geocode?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Place not found.");
      onOriginChange({ lat: data.place.lat, lng: data.place.lng, label: q });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sn-nearme">
      <div className="sn-nearme-row">
        <button type="button" className="sn-nearme-btn" onClick={useMyLocation} disabled={busy}>
          📍 {busy ? "Locating…" : "Near me"}
        </button>
        <form onSubmit={searchPlace} className="sn-nearme-form">
          <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="or type an area, e.g. Koramangala, Bengaluru"
            aria-label="Search near a place" maxLength={120} />
          <button type="submit" disabled={busy || place.trim().length < 2}>Search</button>
        </form>
        <label className="sn-nearme-radius">
          Within
          <select value={radiusKm} onChange={(e) => onRadiusChange(Number(e.target.value))} disabled={!origin}>
            {RADII.map((r) => <option key={r} value={r}>{r} km</option>)}
          </select>
        </label>
        <div className="sn-view-toggle" role="group" aria-label="Results view">
          <button type="button" className={view === "list" ? "on" : ""} onClick={() => onViewChange("list")}>☰ List</button>
          <button type="button" className={view === "map" ? "on" : ""} onClick={() => onViewChange("map")}>🗺 Map</button>
        </div>
      </div>
      {origin && (
        <div className="sn-nearme-active">
          Showing services within {radiusKm} km of <strong>{origin.label}</strong>
          <button type="button" onClick={() => { onOriginChange(null); setPlace(""); }}>✕ Clear</button>
        </div>
      )}
      {error && <div className="sn-nearme-error" role="alert">{error}</div>}
    </div>
  );
}
