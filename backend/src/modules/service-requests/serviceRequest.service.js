const supabase = require("../../config/supabase");
const notificationService = require("../payments-notifications/notification.service");
const locationService = require("../location/location.service");

// Legacy field names the dashboards still read
const withAliases = (res) => ({
  ...res,
  quote_price: res.quote_amount,
  proposal_message: res.message,
  turnaround_days: res.estimated_days
});

async function findRequest(requestId) {
  const { data, error } = await supabase.from("service_requests").select("*").eq("id", requestId).maybeSingle();
  if (error) throw new Error("Failed to load service request.", { cause: error });
  return data;
}

async function listResponses(requestIds) {
  if (requestIds.length === 0) return [];
  const { data, error } = await supabase
    .from("request_responses")
    .select("*")
    .in("request_id", requestIds)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Failed to load quotes.", { cause: error });
  return (data || []).map(withAliases);
}

async function updateRequestRow(requestId, fields) {
  const { data, error } = await supabase
    .from("service_requests")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", requestId)
    .select()
    .single();
  if (error) throw new Error("Failed to update service request.", { cause: error });
  return data;
}

class ServiceRequestService {
  /**
   * Customer creates a new custom service request
   */
  async createRequest({
    customerId,
    customerName,
    title,
    category,
    categoryId,
    description,
    budget,
    deadline,
    preferredDate,
    location,
    city,
    state,
    pincode,
    area
  }) {
    if (!customerId || !title || !description) {
      throw new Error("Title, description, and customer ID are required.");
    }

    const trimmedCity = city ? city.trim() : "";
    const trimmedState = state ? state.trim() : "";
    const trimmedPincode = pincode ? pincode.trim() : "";
    const trimmedArea = area ? area.trim() : "";

    let finalLocation = location?.trim();
    if (!finalLocation && (trimmedCity || trimmedArea)) {
      finalLocation = [trimmedArea, trimmedCity, trimmedState ? `${trimmedState} - ${trimmedPincode}` : trimmedPincode]
        .filter(Boolean)
        .join(", ");
    }
    if (!finalLocation) finalLocation = "Local Service Area";

    const now = new Date().toISOString();
    const newRequest = {
      id: `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      customer_id: customerId,
      customer_name: customerName || "Customer",
      title: title.trim(),
      category: category || "General Service",
      category_id: categoryId || null,
      description: description.trim(),
      budget: Number(budget) || 0,
      budget_max: Number(budget) || 0,
      deadline: deadline || null,
      preferred_date: preferredDate || deadline || null,
      location: finalLocation,
      city: trimmedCity,
      state: trimmedState,
      pincode: trimmedPincode,
      area: trimmedArea,
      status: "open", // open, responded, accepted, closed, cancelled
      created_at: now,
      updated_at: now
    };

    const { data: saved, error } = await supabase.from("service_requests").insert(newRequest).select().single();
    if (error) throw new Error("Failed to create service request.", { cause: error });

    return saved;
  }

  /**
   * List custom service requests with optional filters
   */
  async getRequests({ customerId, status, category, providerId }) {
    let query = supabase.from("service_requests").select("*").order("created_at", { ascending: false });

    if (customerId) {
      query = query.eq("customer_id", customerId);
    } else if (status) {
      query = query.ilike("status", status);
    } else {
      // By default for providers browsing, show open and responded
      query = query.in("status", ["open", "responded", "OPEN", "RESPONDED"]);
    }

    if (category) {
      query = query.ilike("category", `%${category}%`);
    }

    const { data: requests, error } = await query;
    if (error) throw new Error("Failed to load service requests.", { cause: error });
    let filtered = requests || [];

    // FEATURE 1: Location-Aware Custom Service Requests
    // If provider has configured location/service areas, filter out requests from outside their service area
    if (providerId && !customerId) {
      const provLoc = await locationService.getUserLocation(providerId);
      const provAreas = await locationService.getProviderServiceAreas(providerId);
      const hasConfiguredLocation = (provLoc && provLoc.city && provLoc.city.trim()) || (provAreas && provAreas.length > 0);

      if (hasConfiguredLocation) {
        const providerCheckResults = await Promise.all(
          filtered.map(async (r) => {
            if (!r.city || !r.city.trim()) return { req: r, canServe: true };
            const canServe = await locationService.isProviderServingLocation(providerId, {
              city: r.city,
              state: r.state,
              pincode: r.pincode,
              address: r.location
            });
            return { req: r, canServe };
          })
        );
        filtered = providerCheckResults.filter((p) => p.canServe).map((p) => p.req);
      }
    }

    // Attach response summary and whether provider already responded
    const responses = await listResponses(filtered.map((r) => r.id));
    return filtered.map((req) => {
      const reqResponses = responses.filter((res) => res.request_id === req.id);
      const hasProviderResponded = providerId ? reqResponses.some((res) => res.provider_id === providerId) : false;

      return {
        ...req,
        budget_max: req.budget_max || req.budget,
        responses_count: reqResponses.length,
        has_responded: hasProviderResponded,
        // Providers browsing the marketplace see only their own quote, never competitors' prices
        responses: providerId && !customerId ? reqResponses.filter((r) => r.provider_id === providerId) : reqResponses
      };
    });
  }

  /**
   * Get single request details by ID
   */
  async getRequestById(requestId) {
    const request = await findRequest(requestId);
    if (!request) {
      return null;
    }

    const responses = await listResponses([requestId]);

    return {
      ...request,
      responses_count: responses.length,
      responses: responses
    };
  }

  /**
   * Update or cancel custom service request
   */
  async updateRequest(requestId, updates, customerId) {
    const req = await findRequest(requestId);
    if (!req) {
      throw new Error("Custom service request not found.");
    }

    if (req.customer_id !== customerId) {
      throw new Error("Unauthorized. You can only edit your own custom requests.");
    }

    if (["accepted", "closed"].includes(req.status.toLowerCase())) {
      throw new Error("Cannot edit a request that has already been accepted or closed.");
    }

    const allowed = ["title", "category", "category_id", "description", "budget", "deadline", "preferred_date", "location", "status"];
    const changes = {};
    allowed.forEach((field) => {
      if (updates[field] !== undefined) {
        changes[field] = updates[field];
      }
    });

    return updateRequestRow(requestId, changes);
  }

  /**
   * Delete custom request
   */
  async deleteRequest(requestId, customerId, isAdmin = false) {
    const req = await findRequest(requestId);
    if (!req) {
      throw new Error("Custom request not found.");
    }

    if (req.customer_id !== customerId && !isAdmin) {
      throw new Error("Unauthorized. You can only delete your own custom requests.");
    }

    // Quotes are removed by the ON DELETE CASCADE on request_responses
    const { error } = await supabase.from("service_requests").delete().eq("id", requestId);
    if (error) throw new Error("Failed to delete service request.", { cause: error });

    return { success: true };
  }

  /**
   * Provider submits a quote/response to an open custom service request
   */
  async addResponse({
    requestId,
    providerId,
    providerName,
    isVerified = false,
    quoteAmount,
    message,
    estimatedDays
  }) {
    const request = await findRequest(requestId);

    if (!request) {
      throw new Error("Custom service request not found.");
    }
    if (request.status.toLowerCase() !== "open" && request.status.toLowerCase() !== "responded") {
      throw new Error("This service request is no longer accepting proposals.");
    }
    if (request.customer_id === providerId) {
      throw new Error("You cannot submit a quote for your own custom request.");
    }

    const { data: existing } = await supabase
      .from("request_responses")
      .select("id, created_at")
      .eq("request_id", requestId)
      .eq("provider_id", providerId)
      .maybeSingle();

    const now = new Date().toISOString();
    const row = {
      id: existing ? existing.id : `resp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      request_id: requestId,
      provider_id: providerId,
      provider_name: providerName || "SkillNest Partner",
      provider_verified: Boolean(isVerified),
      quote_amount: Number(quoteAmount) || 0,
      message: (message || "").trim(),
      estimated_days: estimatedDays ? Number(estimatedDays) : 3,
      status: "pending",
      created_at: existing ? existing.created_at : now,
      updated_at: now
    };

    const { error: saveErr } = await supabase.from("request_responses").upsert(row, { onConflict: "id" });
    if (saveErr) throw new Error("Failed to save quote.", { cause: saveErr });
    const responsePayload = withAliases(row);

    // Mark request as responded
    if (request.status.toLowerCase() === "open") {
      await updateRequestRow(requestId, { status: "responded" });
    }

    // Send in-app notification to the Customer
    try {
      await notificationService.createNotification({
        userId: request.customer_id,
        title: "New Quote on Custom Request",
        message: `${providerName || "A provider"} quoted ₹${quoteAmount} for "${request.title}": "${(message || "").substring(0, 80)}..."`
      });
    } catch (notifErr) {
      console.warn("Failed to notify customer of quote:", notifErr);
    }

    return responsePayload;
  }

  /**
   * Customer accepts a provider's quote:
   * 1. Updates response status to ACCEPTED
   * 2. Updates request status to ACCEPTED
   * 3. Integrates with existing Member 3 BOOKINGS table
   * 4. Sends in-app notifications to both customer and provider
   */
  async acceptResponse({ requestId, responseId, customerId }) {
    let request = await findRequest(requestId);

    if (!request) {
      throw new Error("Custom service request not found.");
    }
    if (request.customer_id !== customerId) {
      throw new Error("Unauthorized. Only the request owner can accept quotes.");
    }
    if (request.status.toLowerCase() === "accepted") {
      throw new Error("This request has already been accepted.");
    }

    const responses = await listResponses([requestId]);
    const targetResponse = responses.find((res) => res.id === responseId);

    if (!targetResponse) {
      throw new Error("Quote response not found for this request.");
    }

    const now = new Date().toISOString();

    // Mark target response accepted, others declined
    await supabase.from("request_responses").update({ status: "declined", updated_at: now }).eq("request_id", requestId).neq("id", responseId);
    await supabase.from("request_responses").update({ status: "accepted", updated_at: now }).eq("id", responseId);
    targetResponse.status = "accepted";

    // Mark request accepted
    request = await updateRequestRow(requestId, {
      status: "accepted",
      accepted_response_id: responseId,
      accepted_provider_id: targetResponse.provider_id,
      accepted_quote_amount: targetResponse.quote_amount
    });

    // Integrate with Member 3 BOOKINGS table:
    // 1. Check if provider has an existing service in this category, or any service
    let serviceId = null;
    const { data: providerServices } = await supabase
      .from("services")
      .select("service_id")
      .eq("provider_id", targetResponse.provider_id)
      .limit(1);

    if (providerServices && providerServices.length > 0) {
      serviceId = providerServices[0].service_id;
    } else {
      // Fetch default category or first category
      const { data: cats } = await supabase.from("service_categories").select("category_id").limit(1);
      const catId = cats && cats.length > 0 ? cats[0].category_id : request.category_id;

      // Create a service record for this custom booking
      const { data: newSrv } = await supabase
        .from("services")
        .insert({
          provider_id: targetResponse.provider_id,
          category_id: catId,
          service_name: `Custom: ${request.title}`,
          description: request.description,
          price: targetResponse.quote_amount,
          duration_minutes: 120,
          location: request.location || "On-site",
          availability: true
        })
        .select("service_id")
        .single();

      if (newSrv) {
        serviceId = newSrv.service_id;
      }
    }

    // Insert into Supabase bookings table (never against another provider's service)
    let createdBooking = null;
    if (serviceId) {
      const bookingDate = request.preferred_date || request.deadline || new Date(Date.now() + 86400000).toISOString().split("T")[0];
      const { data: bookingData, error: bookingErr } = await supabase
        .from("bookings")
        .insert({
          customer_id: customerId,
          provider_id: targetResponse.provider_id,
          service_id: serviceId,
          booking_date: bookingDate,
          booking_time: "10:00 AM",
          address: request.location || "Address to be confirmed with the customer",
          total_amount: targetResponse.quote_amount,
          status: "accepted" // Automatically accepted upon agreement
        })
        .select()
        .single();

      if (!bookingErr && bookingData) {
        createdBooking = bookingData;
        request = await updateRequestRow(requestId, { booking_id: bookingData.booking_id });
      } else {
        console.error("Failed to insert booking for custom request:", bookingErr);
      }
    }

    // Send notifications to both parties
    try {
      // Provider notification
      await notificationService.createNotification({
        userId: targetResponse.provider_id,
        title: "Quote Accepted!",
        message: `Your quote of ₹${targetResponse.quote_amount} for "${request.title}" was accepted! A new confirmed booking has been created.`
      });

      // Customer notification
      await notificationService.createNotification({
        userId: customerId,
        title: "Custom Request Confirmed",
        message: `You accepted ${targetResponse.provider_name}'s quote of ₹${targetResponse.quote_amount} for "${request.title}". You can manage and pay in My Bookings.`
      });
    } catch (notifErr) {
      console.warn("Notification error on accepting custom request quote:", notifErr);
    }

    return {
      request,
      accepted_response: targetResponse,
      booking: createdBooking
    };
  }
}

module.exports = new ServiceRequestService();
