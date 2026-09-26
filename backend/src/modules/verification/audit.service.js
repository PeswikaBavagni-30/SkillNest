const supabase = require("../../config/supabase");

class DocumentAuditService {
  /**
   * Record an audit entry when an admin views a sensitive provider document
   * @param {Object} entry
   * @param {string} entry.adminId - UUID of the viewing administrator
   * @param {string} entry.providerId - UUID of the document owner
   * @param {string} entry.documentId - Unique document identifier
   * @param {string} [entry.action] - "ADMIN_DOCUMENT_VIEWED"
   */
  async logDocumentView({ adminId, providerId, documentId, action = "ADMIN_DOCUMENT_VIEWED" }) {
    if (!adminId || !documentId) {
      throw new Error("adminId and documentId are required for document audit logging.");
    }

    const entry = {
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      admin_id: adminId,
      provider_id: providerId || "UNKNOWN",
      document_id: documentId,
      action: action || "ADMIN_DOCUMENT_VIEWED",
      timestamp: new Date().toISOString()
    };

    const { error } = await supabase.from("document_audit_logs").insert(entry);
    if (error) throw new Error("Failed to write audit log.", { cause: error });

    return entry;
  }

  /**
   * Retrieve document audit logs for administrators
   */
  async getAuditLogs() {
    const { data, error } = await supabase
      .from("document_audit_logs")
      .select("*")
      .order("timestamp", { ascending: false });
    if (error) throw new Error("Failed to load audit logs.", { cause: error });
    return data || [];
  }
}

module.exports = new DocumentAuditService();
