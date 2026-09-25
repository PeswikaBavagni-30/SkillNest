import { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { API_BASE_URL } from "../config";
import Icon from "../components/ui/Icon";

export default function VerificationModal({ isOpen, onClose, onVerificationUpdated }) {
  const { token, user, updateUser } = useAuth();
  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [selectedDocType, setSelectedDocType] = useState("Government ID");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (isOpen && token) {
      fetchStatus();
    }
  }, [isOpen, token]);

  const fetchStatus = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE_URL}/api/verification/status`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setStatusData(data.data);
      }
    } catch (err) {
      console.error("Fetch verification status error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleStartVerification = async () => {
    setActionLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`${API_BASE_URL}/api/verification/start`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to initiate verification.");
      }
      setStatusData({
        status: "PENDING",
        verified: false,
        verification_reference: data.verification_reference,
        provider: data.provider,
        documents: []
      });
      setNotice("Verification session initiated! Please upload your verification documents below.");
    } catch (err) {
      setError(err.message || "Unable to start verification.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleFileUpload = async (e, docType) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingDoc(true);
    setError("");
    setNotice("");

    try {
      const formData = new FormData();
      formData.append("document", file);
      formData.append("document_type", docType);

      const res = await fetch(`${API_BASE_URL}/api/verification/upload-document`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Document upload failed.");
      }

      setNotice(`✓ ${docType} uploaded securely to private storage.`);
      fetchStatus();
    } catch (err) {
      setError(err.message || "Failed to upload document.");
    } finally {
      setUploadingDoc(false);
      e.target.value = "";
    }
  };

  if (!isOpen) return null;

  const currentStatus = statusData?.status || (user?.is_verified ? "VERIFIED" : "NOT_VERIFIED");
  const isVerified = currentStatus === "VERIFIED";
  const isPending = currentStatus === "PENDING";
  const isFailed = currentStatus === "FAILED";
  const uploadedDocs = statusData?.documents || [];

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        background: "rgba(0, 0, 0, 0.55)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: "20px"
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "var(--surface)",
          borderRadius: "16px",
          maxWidth: "540px",
          width: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          padding: "32px",
          border: "1px solid var(--border)",
          boxShadow: "0 20px 40px rgba(0, 0, 0, 0.25)",
          position: "relative"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          style={{
            position: "absolute",
            top: "20px",
            right: "20px",
            background: "var(--surface-2)",
            border: "none",
            borderRadius: "50%",
            width: "32px",
            height: "32px",
            cursor: "pointer",
            fontWeight: "700",
            color: "var(--text-2)"
          }}
        >
          ✕
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
          <span style={{ fontSize: "28px" }}><Icon name="ShieldCheck" /></span>
          <div>
            <h2 style={{ margin: 0, fontSize: "20px", color: "var(--text)" }}>Provider Identity Verification</h2>
            <span style={{ fontSize: "12px", color: "var(--text-3)" }}>Private & Secure Document Verification</span>
          </div>
        </div>

        <p style={{ fontSize: "13px", color: "var(--text-2)", lineHeight: "1.5", margin: "14px 0 18px 0" }}>
          Upload your verification documents for administrator approval. Documents are encrypted and held in strictly private storage. Normal customers or providers never have access to your personal documents.
        </p>

        {notice && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: "10px",
              fontSize: "13px",
              fontWeight: "600",
              marginBottom: "16px",
              background: isVerified ? "var(--success-bg)" : "var(--surface-2)",
              color: isVerified ? "var(--success)" : "var(--text-2)",
              border: isVerified ? "1px solid var(--success-border)" : "1px solid var(--border)"
            }}
          >
            {notice}
          </div>
        )}

        {error && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: "10px",
              fontSize: "13px",
              background: "var(--danger-bg)",
              color: "var(--danger)",
              border: "1px solid var(--danger-border)",
              marginBottom: "16px"
            }}
          >
            <Icon name="TriangleAlert" /> {error}
          </div>
        )}

        {/* Current Status Badge Card */}
        <div
          style={{
            background: "var(--surface-2)",
            borderRadius: "16px",
            padding: "16px",
            border: "1px solid var(--border)",
            marginBottom: "20px"
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "13px", color: "var(--text-3)", fontWeight: "600" }}>Verification Status</span>
            <span
              style={{
                padding: "5px 12px",
                borderRadius: "20px",
                fontSize: "12px",
                fontWeight: "700",
                textTransform: "uppercase",
                background: isVerified ? "var(--success-bg)" : isPending ? "var(--accent-soft)" : isFailed ? "var(--danger-bg)" : "var(--surface-2)",
                color: isVerified ? "var(--success)" : isPending ? "var(--text-2)" : isFailed ? "var(--danger)" : "var(--text-2)"
              }}
            >
              {isVerified ? "✓ Verified" : isPending ? <><Icon name="Hourglass" /> Pending Review</> : isFailed ? "✕ Verification Failed" : "Not Verified"}
            </span>
          </div>

          {statusData?.verification_reference && (
            <div style={{ marginTop: "10px", fontSize: "12px", color: "var(--text-3)" }}>
              Reference: <code>{statusData.verification_reference}</code>
            </div>
          )}

          {statusData?.failure_reason && (
            <div style={{ marginTop: "8px", fontSize: "12px", color: "var(--danger)", background: "var(--danger-bg)", padding: "8px 12px", borderRadius: "8px" }}>
              <strong>Admin Note:</strong> {statusData.failure_reason}
            </div>
          )}

          {statusData?.verified_at && (
            <div style={{ marginTop: "6px", fontSize: "11px", color: "var(--text-2)" }}>
              Verified on: {new Date(statusData.verified_at).toLocaleDateString()}
            </div>
          )}
        </div>

        {/* Secure Document Upload Section */}
        <div style={{ marginBottom: "20px" }}>
          <h3 style={{ fontSize: "14px", fontWeight: "700", color: "var(--text)", marginBottom: "10px" }}>
            <Icon name="Files" /> Identity & Proof Documents (Private)
          </h3>

          {/* Uploaded Documents List */}
          {uploadedDocs.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "14px" }}>
              {uploadedDocs.map((doc) => (
                <div
                  key={doc.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 14px",
                    background: "var(--surface)",
                    borderRadius: "10px",
                    border: "1px solid var(--border)"
                  }}
                >
                  <div>
                    <div style={{ fontSize: "13px", fontWeight: "700", color: "var(--info)" }}>
                      <Icon name="FileText" /> {doc.document_type}
                    </div>
                    <div style={{ fontSize: "11px", color: "var(--text-2)" }}>
                      {doc.original_name} • {(doc.file_size / 1024).toFixed(0)} KB
                    </div>
                  </div>
                  <span style={{ fontSize: "11.5px", color: "var(--success)", fontWeight: "700" }}>
                    ✓ Uploaded
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Upload buttons */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
            <label
              style={{
                display: "block",
                textAlign: "center",
                padding: "12px 10px",
                borderRadius: "10px",
                border: "1px dashed var(--accent)",
                background: "var(--surface)",
                cursor: uploadingDoc ? "wait" : "pointer",
                fontSize: "12px",
                fontWeight: "700",
                color: "var(--text-2)"
              }}
            >
              {uploadingDoc ? "Uploading..." : <><Icon name="Upload" /> Upload Government ID</>}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                style={{ display: "none" }}
                disabled={uploadingDoc}
                onChange={(e) => handleFileUpload(e, "Government ID")}
              />
            </label>

            <label
              style={{
                display: "block",
                textAlign: "center",
                padding: "12px 10px",
                borderRadius: "10px",
                border: "1px dashed var(--info-border)",
                background: "var(--info-bg)",
                cursor: uploadingDoc ? "wait" : "pointer",
                fontSize: "12px",
                fontWeight: "700",
                color: "var(--text-2)"
              }}
            >
              {uploadingDoc ? "Uploading..." : <><Icon name="Paperclip" /> Additional Document</>}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                style={{ display: "none" }}
                disabled={uploadingDoc}
                onChange={(e) => handleFileUpload(e, "Additional document")}
              />
            </label>
          </div>
        </div>

        {/* Verification Controls */}
        {isVerified ? (
          <div style={{ textAlign: "center", padding: "10px 0" }}>
            <p style={{ color: "var(--success)", fontWeight: "700", fontSize: "14px" }}>
              ✓ Your identity is officially verified.
            </p>
            <span style={{ fontSize: "12px", color: "var(--text-3)" }}>
              Clients can see your verified badge on all your service cards.
            </span>
          </div>
        ) : isPending ? (
          <div
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "16px",
              padding: "20px",
              textAlign: "center"
            }}
          >
            <div style={{ fontSize: "32px", marginBottom: "8px" }}><Icon name="Hourglass" /></div>
            <h4 style={{ margin: "0 0 6px 0", color: "var(--text-2)", fontSize: "15px", fontWeight: "700" }}>
              Verification Under Review by Admin
            </h4>
            <p style={{ margin: 0, fontSize: "13px", color: "var(--text-2)", lineHeight: "1.5" }}>
              Your identity proof has been submitted securely. An authorized SkillNest administrator will inspect your documentation and update your verified status.
            </p>
          </div>
        ) : (
          <div>
            <button
              onClick={handleStartVerification}
              disabled={actionLoading}
              style={{
                width: "100%",
                padding: "14px",
                background: "var(--primary)",
                color: "var(--on-primary)",
                border: "none",
                borderRadius: "12px",
                fontWeight: "700",
                fontSize: "15px",
                cursor: actionLoading ? "wait" : "pointer",
                boxShadow: "0 4px 12px color-mix(in srgb, var(--accent) 25%, transparent)"
              }}
            >
              {actionLoading ? "Initiating..." : "Start Identity Verification →"}
            </button>
          </div>
        )}

        <div style={{ marginTop: "18px", borderTop: "1px solid var(--border)", paddingTop: "12px" }}>
          <p style={{ margin: 0, fontSize: "11px", color: "var(--text-3)", lineHeight: "1.4" }}>
            Disclaimer: Identity verification verifies government identification authenticity.
            Documents are stored in a private directory and only reviewed by authorized administrators.
          </p>
        </div>
      </div>
    </div>
  );
}
