import "leaflet/dist/leaflet.css";
import { Circle, CircleMarker, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";

const INDIA_CENTER = [20.59, 78.96];

/** Fit the map to the customer's search radius, or to all visible services. */
function FitView({ center, radiusKm, points }) {
  const map = useMap();
  useEffect(() => {
    if (center && radiusKm) {
      const lat = center.lat;
      const dLat = radiusKm / 111;
      const dLng = radiusKm / (111 * Math.cos((lat * Math.PI) / 180));
      map.fitBounds([[lat - dLat, center.lng - dLng], [lat + dLat, center.lng + dLng]], { padding: [20, 20] });
    } else if (points.length) {
      map.fitBounds(points.map((p) => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 13 });
    }
  }, [map, center, radiusKm, points]);
  return null;
}

/**
 * Map of services. Provider positions are approximate by design (the API coarsens them
 * to ~1 km), so they're drawn as soft circles, never pins on a house.
 */
export default function ServiceMap({ services, center, radiusKm, onBook }) {
  const located = useMemo(() => services.filter((s) => s.map_point), [services]);
  const points = useMemo(() => located.map((s) => s.map_point), [located]);
  const hidden = services.length - located.length;

  return (
    <div className="sn-map-wrap">
      <MapContainer center={center ? [center.lat, center.lng] : INDIA_CENTER} zoom={center ? 12 : 5}
        scrollWheelZoom className="sn-map" aria-label="Map of services near you">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitView center={center} radiusKm={radiusKm} points={points} />
        {center && (
          <>
            {radiusKm ? <Circle center={[center.lat, center.lng]} radius={radiusKm * 1000} pathOptions={{ color: "#d97706", weight: 1, fillOpacity: 0.05 }} /> : null}
            <CircleMarker center={[center.lat, center.lng]} radius={7} pathOptions={{ color: "#fff", weight: 2, fillColor: "#2563eb", fillOpacity: 1 }}>
              <Popup>You are here</Popup>
            </CircleMarker>
          </>
        )}
        {located.map((s) => (
          <CircleMarker key={s.service_id} center={[s.map_point.lat, s.map_point.lng]} radius={10}
            pathOptions={{ color: "#b45309", weight: 2, fillColor: "#f59e0b", fillOpacity: 0.55 }}>
            <Popup>
              <div className="sn-map-popup">
                <strong><Link to={`/services/${s.service_id}`}>{s.service_name}</Link></strong>
                <div>{s.provider?.full_name || "SkillNest partner"}</div>
                <div>
                  ₹{s.price}
                  {s.review_count ? ` · ★ ${s.avg_rating} (${s.review_count})` : " · New"}
                  {s.distance_km != null ? ` · ~${s.distance_km} km` : ""}
                </div>
                <button type="button" onClick={() => onBook?.(s)}>Book now</button>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
      <p className="sn-map-note">
        Circles show the provider's approximate area (within about 1 km), never their exact address.
        {hidden > 0 ? ` ${hidden} service${hidden === 1 ? "" : "s"} without a known area ${hidden === 1 ? "is" : "are"} only in the list view.` : ""}
      </p>
    </div>
  );
}
