import { API_BASE_URL } from "../../config";

/**
 * Small fetch wrapper for the /api/admin endpoints.
 * Resolves with the JSON body, rejects with an Error carrying the server's message.
 */
export async function adminRequest(token, path, { method = "GET", body } = {}) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.message || `Request failed (${res.status}).`);
  }
  return data;
}

export const formatINR = (n) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export const STATUS_TONES = {
  pending: "warning",
  accepted: "info",
  confirmed: "violet",
  completed: "success",
  rejected: "danger",
  cancelled: "danger",
  success: "success",
  failed: "danger",
  refunded: "violet"
};
