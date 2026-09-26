const fs = require("fs");
const path = require("path");
const supabase = require("../../config/supabase");
const notificationService = require("../payments-notifications/notification.service");

const TABLE = "provider_verifications";
const PRIVATE_DOCS_DIR = path.resolve(__dirname, "../../../private_uploads/documents");

// Uploaded documents themselves stay on private disk storage; only metadata lives in the database
if (!fs.existsSync(PRIVATE_DOCS_DIR)) {
  fs.mkdirSync(PRIVATE_DOCS_DIR, { recursive: true });
}

async function findByUserId(userId) {
  const { data, error } = await supabase.from(TABLE).select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Failed to load verification.", { cause: error });
  return data;
}

async function saveRecord(record) {
  const { data, error } = await supabase.from(TABLE).upsert(record, { onConflict: "user_id" }).select().single();
  if (error) throw new Error("Failed to save verification.", { cause: error });
  return data;
}

/**
 * KYC / Identity Verification Service
 * Supports secure private document attachments, status tracking, admin review, and notifications.
 */
class VerificationService {
  /**
   * Start a new verification session for a provider
   * @param {string} userId - UUID of user
   */
  async startVerification(userId) {
    const verificationReference = `kyc_ref_${Date.now()}_${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const now = new Date().toISOString();
    const existing = await findByUserId(userId);

    return saveRecord({
      id: existing ? existing.id : `ver_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      user_id: userId,
      status: "PENDING",
      provider: "MOCK_DEVELOPMENT_KYC",
      verification_reference: verificationReference,
      documents: existing?.documents || [],
      verified_at: null,
      created_at: existing ? existing.created_at : now,
      updated_at: now
    });
  }

  /**
   * Get verification status for a user
   * @param {string} userId
   */
  async getStatus(userId) {
    const record = await findByUserId(userId);

    if (!record) {
      return {
        status: "NOT_VERIFIED",
        verified: false,
        message: "Identity verification has not been initiated.",
        documents: []
      };
    }

    return {
      id: record.id,
      status: record.status,
      verified: record.status === "VERIFIED",
      verification_reference: record.verification_reference,
      provider: record.provider,
      documents: (record.documents || []).map((d) => ({
        id: d.id,
        document_type: d.document_type,
        original_name: d.original_name,
        mime_type: d.mime_type,
        file_size: d.file_size,
        uploaded_at: d.uploaded_at
      })),
      failure_reason: record.failure_reason || null,
      verified_at: record.verified_at,
      created_at: record.created_at
    };
  }

  /**
   * Attach a verification document to a provider's verification session
   * @param {Object} options
   * @param {string} options.userId
   * @param {string} options.documentType - "Government ID" | "Additional document"
   * @param {Object} options.file - Multer file object
   */
  async attachDocument({ userId, documentType = "Government ID", file }) {
    if (!userId) throw new Error("User ID is required.");
    if (!file) throw new Error("File is required.");

    const record = (await findByUserId(userId)) || (await this.startVerification(userId));
    const documents = [...(record.documents || [])];

    // Document metadata without sensitive OCR or raw ID numbers
    const docEntry = {
      id: `doc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      document_type: documentType.trim() || "Government ID",
      original_name: file.originalname,
      filename: file.filename,
      mime_type: file.mimetype,
      file_size: file.size,
      storage_path: path.relative(path.resolve(__dirname, "../../../"), file.path).replace(/\\/g, "/"),
      uploaded_at: new Date().toISOString()
    };

    // If a document of same type exists, replace it
    const existingDocIdx = documents.findIndex(
      (d) => d.document_type.toLowerCase() === docEntry.document_type.toLowerCase()
    );
    if (existingDocIdx >= 0) {
      // Clean up old file if exists
      let oldFilePath = documents[existingDocIdx].storage_path;
      if (oldFilePath && !path.isAbsolute(oldFilePath)) {
        oldFilePath = path.resolve(__dirname, "../../../", oldFilePath);
      }
      if (oldFilePath && fs.existsSync(oldFilePath)) {
        try {
          fs.unlinkSync(oldFilePath);
        } catch (e) {
          console.warn("Could not delete old document file:", e.message);
        }
      }
      documents[existingDocIdx] = docEntry;
    } else {
      documents.push(docEntry);
    }

    await saveRecord({ ...record, documents, updated_at: new Date().toISOString() });

    return {
      success: true,
      document: {
        id: docEntry.id,
        document_type: docEntry.document_type,
        original_name: docEntry.original_name,
        mime_type: docEntry.mime_type,
        file_size: docEntry.file_size,
        uploaded_at: docEntry.uploaded_at
      }
    };
  }

  /**
   * Get single verification record by its ID or the owner's user ID
   * @param {string} verificationId
   */
  async getVerificationById(verificationId) {
    const { data: byId, error } = await supabase.from(TABLE).select("*").eq("id", verificationId).maybeSingle();
    if (error) throw new Error("Failed to load verification.", { cause: error });
    if (byId) return byId;

    // user_id is a UUID column, so only query it with UUID-shaped input
    if (/^[0-9a-f-]{36}$/i.test(verificationId)) {
      return findByUserId(verificationId);
    }
    return null;
  }

  /**
   * Get document metadata and file path by verification ID and document ID
   * @param {Object} query
   * @param {string} query.verificationId
   * @param {string} query.documentId
   */
  async getDocument({ verificationId, documentId }) {
    const record = await this.getVerificationById(verificationId);
    if (!record) {
      return null;
    }

    const doc = (record.documents || []).find((d) => d.id === documentId);
    if (!doc) {
      return null;
    }

    return {
      verification: record,
      document: doc
    };
  }

  /**
   * Admin approves verification
   * @param {Object} options
   * @param {string} options.verificationId
   * @param {string} options.adminId
   */
  async approveVerification({ verificationId, adminId }) {
    const existing = await this.getVerificationById(verificationId);

    if (!existing) {
      throw new Error("Verification record not found.");
    }

    const now = new Date().toISOString();
    const record = await saveRecord({
      ...existing,
      status: "VERIFIED",
      verified_at: now,
      updated_at: now,
      failure_reason: null,
      verified_by_admin: adminId
    });

    // Update user table in Supabase
    try {
      await supabase
        .from("users")
        .update({
          is_verified: true,
          updated_at: now
        })
        .eq("user_id", record.user_id);
    } catch (e) {
      console.error("Failed to update user is_verified in Supabase:", e.message);
    }

    // Send in-app notification to provider
    try {
      await notificationService.createNotification({
        userId: record.user_id,
        title: "Identity Verification Approved",
        message: "Your government identity documents have been approved by SkillNest Administration! Your profile now displays the Verified Provider badge."
      });
    } catch (notifErr) {
      console.error("Approve notification error:", notifErr);
    }

    return record;
  }

  /**
   * Admin rejects verification with reason
   * @param {Object} options
   * @param {string} options.verificationId
   * @param {string} options.adminId
   * @param {string} [options.reason]
   */
  async rejectVerification({ verificationId, adminId, reason = "Document is unclear" }) {
    const existing = await this.getVerificationById(verificationId);

    if (!existing) {
      throw new Error("Verification record not found.");
    }

    const now = new Date().toISOString();
    const record = await saveRecord({
      ...existing,
      status: "FAILED",
      verified_at: null,
      failure_reason: reason.trim() || "Document is unclear.",
      updated_at: now,
      rejected_by_admin: adminId
    });

    // Update user table in Supabase
    try {
      await supabase
        .from("users")
        .update({
          is_verified: false,
          updated_at: now
        })
        .eq("user_id", record.user_id);
    } catch (e) {
      console.error("Failed to update user is_verified in Supabase:", e.message);
    }

    // Send in-app notification to provider
    try {
      await notificationService.createNotification({
        userId: record.user_id,
        title: "Identity Verification Rejected",
        message: `Your identity verification was rejected. Reason: ${record.failure_reason}`
      });
    } catch (notifErr) {
      console.error("Reject notification error:", notifErr);
    }

    return record;
  }

  /**
   * Process a simulated KYC result (Development only)
   */
  async processMockResult({ userId, status, reason = null }) {
    const normalizedStatus = (status || "").toUpperCase();
    if (!["VERIFIED", "FAILED"].includes(normalizedStatus)) {
      throw new Error("Invalid mock result status. Allowed: 'VERIFIED' or 'FAILED'");
    }

    const now = new Date().toISOString();
    const isVerified = normalizedStatus === "VERIFIED";

    // 1. Update verification record
    const existing = await findByUserId(userId);
    const record = await saveRecord(
      existing
        ? {
            ...existing,
            status: normalizedStatus,
            verified_at: isVerified ? now : null,
            updated_at: now,
            failure_reason: reason || (isVerified ? null : existing.failure_reason)
          }
        : {
            id: `ver_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            user_id: userId,
            status: normalizedStatus,
            provider: "MOCK_DEVELOPMENT_KYC",
            verification_reference: `kyc_mock_${Date.now()}`,
            documents: [],
            verified_at: isVerified ? now : null,
            created_at: now,
            updated_at: now
          }
    );

    // 2. Update users table in Supabase
    try {
      await supabase
        .from("users")
        .update({
          is_verified: isVerified,
          updated_at: now
        })
        .eq("user_id", userId);
    } catch (dbErr) {
      console.error("Failed to update user is_verified in Supabase:", dbErr);
    }

    // 3. Dispatch in-app notification
    const title = isVerified ? "Identity Verification Successful" : "Identity Verification Failed";
    const message = isVerified
      ? "Your government ID & liveness verification is complete! Your profile now displays the Verified badge."
      : `Your identity verification could not be completed. ${reason || "Please review your documents and try again."}`;

    await notificationService.createNotification({
      userId,
      title,
      message
    });

    return record;
  }

  /**
   * Admin: List all verifications
   */
  async getAllVerifications() {
    const { data, error } = await supabase.from(TABLE).select("*").order("created_at", { ascending: false });
    if (error) throw new Error("Failed to load verifications.", { cause: error });
    return data || [];
  }
}

module.exports = new VerificationService();
