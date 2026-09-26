import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL } from "../../config";
import Icon from "../ui/Icon";
import { adminRequest } from "./adminApi";

const EMPTY = { category_name: "", description: "" };

/** Administrator-maintained service category catalogue (SDD C-10, FR-14) */
export default function AdminCategories({ token }) {
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`${API_BASE_URL}/api/categories`);
    const data = await res.json();
    setCategories(data.categories || []);
  }, []);

  useEffect(() => {
    load().catch(() => setError("Couldn't load categories."));
  }, [load]);

  const flash = (text) => {
    setMessage(text);
    setTimeout(() => setMessage(""), 3000);
  };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const data = editingId
        ? await adminRequest(token, `/api/admin/categories/${editingId}`, { method: "PUT", body: form })
        : await adminRequest(token, "/api/admin/categories", { method: "POST", body: form });
      flash(data.message);
      setForm(EMPTY);
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (c) => {
    setEditingId(c.category_id);
    setForm({ category_name: c.category_name, description: c.description || "" });
    setError("");
  };

  const remove = async (c) => {
    if (!window.confirm(`Delete the category "${c.category_name}"? This can't be undone.`)) return;
    setError("");
    try {
      const data = await adminRequest(token, `/api/admin/categories/${c.category_id}`, { method: "DELETE" });
      flash(data.message);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="sn-admin-grid sn-admin-grid--wide-right">
      <section className="sn-panel">
        <h3>{editingId ? "Edit category" : "Add a category"}</h3>
        <form className="sn-form" onSubmit={submit}>
          <label>
            Name
            <input
              value={form.category_name}
              onChange={(e) => setForm({ ...form, category_name: e.target.value })}
              placeholder="e.g. Baking & Desserts"
              required
              minLength={2}
              maxLength={100}
            />
          </label>
          <label>
            Description
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Shown to customers under the category name"
              maxLength={500}
            />
          </label>
          {error && <div className="sn-alert sn-alert--danger" role="alert">{error}</div>}
          {message && <div className="sn-alert sn-alert--success" role="status">{message}</div>}
          <div className="sn-form-actions">
            <button type="submit" className="sn-btn sn-btn-primary" disabled={busy}>
              <Icon name={editingId ? "Pencil" : "Plus"} /> {editingId ? "Save changes" : "Add category"}
            </button>
            {editingId && (
              <button type="button" className="sn-btn sn-btn-secondary" onClick={() => { setEditingId(null); setForm(EMPTY); }}>
                Cancel
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="sn-panel">
        <h3>Catalogue ({categories.length})</h3>
        <ul className="sn-list">
          {categories.map((c) => (
            <li key={c.category_id}>
              <div>
                <strong>{c.category_name}</strong>
                {c.description && <span>{c.description}</span>}
              </div>
              <div className="sn-list-actions">
                <button type="button" className="sn-btn sn-btn-secondary" onClick={() => startEdit(c)} aria-label={`Edit ${c.category_name}`}>
                  <Icon name="Pencil" />
                </button>
                <button type="button" className="sn-btn sn-btn-danger" onClick={() => remove(c)} aria-label={`Delete ${c.category_name}`}>
                  <Icon name="Trash2" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
