const fs = require("fs");
const path = require("path");

const supabase = require("../../config/supabase");

const TABLE = "portfolio_items";

async function listForProvider(providerId) {
  const { data, error } = await supabase.from(TABLE).select("*").eq("provider_id", providerId);
  if (error) throw new Error("Failed to load portfolio.", { cause: error });
  return data || [];
}

async function findItem(portfolioId) {
  const { data, error } = await supabase.from(TABLE).select("*").eq("id", portfolioId).maybeSingle();
  if (error) throw new Error("Failed to load portfolio item.", { cause: error });
  return data;
}

async function setPrimaryFor(providerId, portfolioId) {
  await supabase.from(TABLE).update({ is_primary: false }).eq("provider_id", providerId).neq("id", portfolioId);
  await supabase.from(TABLE).update({ is_primary: true }).eq("id", portfolioId);
}

class PortfolioService {
  /**
   * Get all portfolio items for a given provider
   * @param {string} providerId
   */
  async getByProvider(providerId) {
    const providerItems = await listForProvider(providerId);
    // Sort: primary first, then most recent
    return providerItems.sort((a, b) => {
      if (a.is_primary && !b.is_primary) return -1;
      if (!a.is_primary && b.is_primary) return 1;
      return new Date(b.created_at) - new Date(a.created_at);
    });
  }

  /**
   * Add a new portfolio item
   * @param {Object} item
   */
  async addItem({ providerId, imageUrl, caption = "", isPrimary = false }) {
    if (!providerId || !imageUrl) {
      throw new Error("Provider ID and image URL are required.");
    }

    const existing = await listForProvider(providerId);
    const now = new Date().toISOString();
    const shouldBePrimary = Boolean(isPrimary) || existing.length === 0;

    const newItem = {
      id: `port_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      provider_id: providerId,
      image_url: imageUrl,
      caption: (caption || "").trim(),
      is_primary: shouldBePrimary,
      created_at: now
    };

    const { error } = await supabase.from(TABLE).insert(newItem);
    if (error) throw new Error("Failed to save portfolio item.", { cause: error });

    // If marked as primary, reset other items for this provider
    if (shouldBePrimary) await setPrimaryFor(providerId, newItem.id);
    return newItem;
  }

  /**
   * Set a portfolio item as primary
   * @param {Object} params
   */
  async setPrimary({ portfolioId, providerId, isAdmin = false }) {
    const item = await findItem(portfolioId);

    if (!item) {
      throw new Error("Portfolio item not found.");
    }
    if (item.provider_id !== providerId && !isAdmin) {
      throw new Error("Access denied. You do not own this portfolio item.");
    }

    await setPrimaryFor(item.provider_id, portfolioId);
    return { ...item, is_primary: true };
  }

  /**
   * Delete a portfolio item
   * @param {Object} params
   */
  async deleteItem({ portfolioId, providerId, isAdmin = false }) {
    const item = await findItem(portfolioId);

    if (!item) {
      throw new Error("Portfolio item not found.");
    }

    if (item.provider_id !== providerId && !isAdmin) {
      throw new Error("Access denied. You do not own this portfolio item.");
    }

    // Try unlinking local file if it resides in /uploads/
    if (item.image_url && item.image_url.includes("/uploads/")) {
      try {
        const filename = item.image_url.split("/uploads/").pop();
        const filePath = path.resolve(__dirname, "../../../uploads", filename);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch (err) {
        console.warn("Could not delete local file:", err.message);
      }
    }

    const { error } = await supabase.from(TABLE).delete().eq("id", portfolioId);
    if (error) throw new Error("Failed to delete portfolio item.", { cause: error });

    // If deleted item was primary, promote the most recent remaining item
    if (item.is_primary) {
      const remaining = (await listForProvider(item.provider_id))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      if (remaining.length > 0) await setPrimaryFor(item.provider_id, remaining[0].id);
    }

    return { success: true, message: "Portfolio item deleted." };
  }
}

module.exports = new PortfolioService();
