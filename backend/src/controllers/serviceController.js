const supabase = require("../config/supabase");
const storage = require("../config/storage");
const locationService = require("../modules/location/location.service");
const reviewService = require("../modules/reviews/review.service");
const travelService = require("../modules/location/travel.service");
const geo = require("../modules/location/geo");
const { rankServices, SORTERS } = require("../modules/ranking/ranking");

// At most this many new OpenStreetMap lookups per listing request (the rest come from cache)
const MAX_GEOCODES_PER_REQUEST = 3;

/** service_id -> number of completed bookings (popularity signal for ranking) */
const completedBookingCounts = async (serviceIds) => {
  if (!serviceIds.length) return {};
  const { data, error } = await supabase
    .from("bookings")
    .select("service_id")
    .eq("status", "completed")
    .in("service_id", serviceIds);
  if (error) {
    console.warn("completed booking counts unavailable:", error.message);
    return {};
  }
  return (data || []).reduce((acc, b) => {
    acc[b.service_id] = (acc[b.service_id] || 0) + 1;
    return acc;
  }, {});
};

/**
 * Coordinates for each provider: stored coordinates if present, otherwise the geocoded
 * home location (cache first, a few network lookups per request at most).
 */
const providerCoordinates = async (services) => {
  const coords = {};
  let budget = MAX_GEOCODES_PER_REQUEST;
  for (const s of services) {
    const pid = s.provider_id;
    if (!pid || pid in coords) continue;
    const home = s._home;
    if (home && geo.validCoords(geo.toCoord(home.latitude), geo.toCoord(home.longitude))) {
      coords[pid] = { lat: Number(home.latitude), lng: Number(home.longitude) };
      continue;
    }
    const place = home?.city ? home : (s.location && s.location !== "Local Service Area" ? { city: s.location } : null);
    if (!place) {
      coords[pid] = null;
      continue;
    }
    let hit = await geo.geocodeLocation(place, { allowNetwork: false });
    if (!hit && budget > 0) {
      budget -= 1;
      hit = await geo.geocodeLocation(place, { allowNetwork: true });
    }
    coords[pid] = hit ? { lat: hit.lat, lng: hit.lng } : null;
  }
  return coords;
};

/**
 * Helper to attach provider information to services
 */
const attachProviderInfo = async (services) => {
  if (!services || services.length === 0) return services;
  
  const providerIds = [...new Set(services.map((s) => s.provider_id).filter(Boolean))];
  if (providerIds.length === 0) return services;

  const { data: providers } = await supabase
    .from("users")
    // Public listing: never expose provider contact details (SDD §9.4)
    .select("user_id, full_name, role, is_verified")
    .in("user_id", providerIds);

  const providerMap = (providers || []).reduce((acc, p) => {
    acc[p.user_id] = p;
    return acc;
  }, {});

  // Fetch location summaries for providers
  const locationSummaries = {};
  await Promise.all(
    providerIds.map(async (pid) => {
      try {
        locationSummaries[pid] = await locationService.getProviderLocationSummary(pid);
      } catch {
        locationSummaries[pid] = null;
      }
    })
  );

  const ratings = await reviewService.getRatingsForServices(services.map((s) => s.service_id));

  return services.map((s) => {
    const locSummary = locationSummaries[s.provider_id];
    return {
      ...s,
      avg_rating: ratings[s.service_id]?.avg_rating || null,
      review_count: ratings[s.service_id]?.review_count || 0,
      provider: providerMap[s.provider_id] || {
        full_name: "SkillNest Provider",
        is_verified: false
      },
      // Public listing: city/state only. The full home record (street address, pincode,
      // coordinates) used to be returned here to anonymous visitors.
      provider_location: locSummary?.home ? { city: String(locSummary.home.city || "").split(",")[0].trim().slice(0, 60), state: locSummary.home.state || "" } : null,
      _home: locSummary?.home || null,
      service_areas: locSummary?.service_areas || [],
      location: s.location && s.location !== "Local Service Area" ? s.location : (locSummary?.display_string || "Local Service Area")
    };
  });
};

/**
 * Get All Services (with optional filters)
 * GET /api/services
 * Query parameters:
 *  - category_id: Filter by category UUID
 *  - search: Search text in title or description
 *  - provider_id: Filter by provider UUID (e.g. My Services)
 */
const getServices = async (req, res) => {
  try {
    const {
      category_id, search, provider_id, available_only, city, state, pincode,
      min_price, max_price, min_rating, verified_only, sort, lat, lng, radius_km
    } = req.query;
    const origin = geo.validCoords(geo.toCoord(lat), geo.toCoord(lng))
      ? { lat: Number(lat), lng: Number(lng) }
      : null;
    const radius = Math.min(Math.max(Number(radius_km) || 0, 0), 100);

    let query = supabase
      .from("services")
      .select("*, service_categories(*)")
      .order("created_at", { ascending: false });

    if (category_id) {
      query = query.eq("category_id", category_id);
    }

    if (provider_id) {
      query = query.eq("provider_id", provider_id);
    }

    if (available_only === "true") {
      query = query.eq("availability", true);
    }

    if (search && search.trim()) {
      // Match the service name, its description, or its category name.
      // Characters that have meaning inside a PostgREST filter string are dropped.
      const term = search.replace(/[,()*%\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
      if (term) {
        const { data: matchingCategories } = await supabase
          .from("service_categories")
          .select("category_id")
          .ilike("category_name", `%${term}%`);
        const filters = [`service_name.ilike.%${term}%`, `description.ilike.%${term}%`];
        const categoryIds = (matchingCategories || []).map((c) => c.category_id);
        if (categoryIds.length) filters.push(`category_id.in.(${categoryIds.join(",")})`);
        query = query.or(filters.join(","));
      }
    }

    if (min_price !== undefined && min_price !== "" && !Number.isNaN(Number(min_price))) {
      query = query.gte("price", Number(min_price));
    }

    if (max_price !== undefined && max_price !== "" && !Number.isNaN(Number(max_price))) {
      query = query.lte("price", Number(max_price));
    }

    const { data: services, error } = await query;

    if (error) {
      console.error("getServices query error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to retrieve services.",
      });
    }

    // Attach provider user info and location
    const enrichedServices = await attachProviderInfo(services || []);

    // Filter by city / state / pincode if specified
    let filteredServices = enrichedServices;
    if (city && city.trim()) {
      const matchChecks = await Promise.all(
        enrichedServices.map(async (s) => {
          const serves = await locationService.isProviderServingLocation(s.provider_id, {
            city: city.trim(),
            state: state ? state.trim() : "",
            pincode: pincode ? pincode.trim() : "",
            serviceLocation: s.location || ""
          });
          return { service: s, serves };
        })
      );
      // Providers outside the city still appear if they take inter-city jobs, marked as such
      const outsideIds = [...new Set(matchChecks.filter((m) => !m.serves).map((m) => m.service.provider_id))];
      const travelPrefs = await travelService.getPreferencesFor(outsideIds);
      filteredServices = matchChecks
        .filter((m) => m.serves || travelPrefs[m.service.provider_id]?.accepts_intercity)
        .map((m) => (m.serves
          ? m.service
          : { ...m.service, intercity: true, travel_fee: travelPrefs[m.service.provider_id].default_travel_fee }));
    }

    // Only verified providers are listed publicly (SDD §6.5). A provider's own
    // catalogue (provider_id filter) still shows listings awaiting verification.
    if (!provider_id || verified_only === "true") {
      filteredServices = filteredServices.filter((s) => s.provider?.is_verified);
    }

    if (min_rating && Number(min_rating) > 0) {
      filteredServices = filteredServices.filter((s) => (s.avg_rating || 0) >= Number(min_rating));
    }

    // Map search: approximate provider positions, distance from the customer, radius filter
    const coords = await providerCoordinates(filteredServices);
    filteredServices = filteredServices.map((s) => {
      const c = coords[s.provider_id];
      const point = c ? geo.publicPoint(s.provider_id, c.lat, c.lng) : null;
      return {
        ...s,
        map_point: point,
        // Measured from the coarsened public point, never the real coordinates: exact
        // distances from a few search locations would let anyone triangulate a home.
        distance_km: point && origin ? Math.max(0.5, Math.round(geo.distanceKm(origin, point) * 2) / 2) : null
      };
    });
    if (origin && radius > 0) {
      filteredServices = filteredServices.filter((s) => s.distance_km != null && s.distance_km <= radius);
    }

    // Ranking (Bayesian rating + popularity + proximity) and badges
    const completed = await completedBookingCounts(filteredServices.map((s) => s.service_id));
    filteredServices = rankServices(filteredServices, completed, { hasLocation: Boolean(origin) });
    const sortKey = SORTERS[sort] ? sort : "recommended";
    filteredServices = [...filteredServices].sort(SORTERS[sortKey]);

    return res.json({
      success: true,
      count: filteredServices.length,
      sort: sortKey,
      center: origin,
      services: filteredServices.map(({ _home, ...rest }) => rest)
    });
  } catch (err) {
    console.error("getServices error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error while fetching services.",
    });
  }
};

/**
 * Get Single Service by ID
 * GET /api/services/:id
 */
const getServiceById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Service ID is required."
      });
    }

    const { data: service, error } = await supabase
      .from("services")
      .select("*, service_categories(*)")
      .eq("service_id", id)
      .single();

    if (error || !service) {
      return res.status(404).json({
        success: false,
        message: "Service not found."
      });
    }

    // Attach provider profile
    const enrichedList = await attachProviderInfo([service]);
    const { _home, ...detailedService } = enrichedList[0]; // internal field: never sent to clients

    return res.json({
      success: true,
      service: detailedService
    });
  } catch (err) {
    console.error("getServiceById error:", err);
    return res.status(500).json({
      success: false,
      message: "Error fetching service details.",
    });
  }
};

/**
 * Create New Service (Provider Only)
 * POST /api/services
 */
const createService = async (req, res) => {
  try {
    const providerId = req.user.id;

    // A provider must be verified before publishing services (SDD §6.5, FR-4)
    if (req.user.role !== "ADMIN" && !req.user.is_verified) {
      return res.status(403).json({
        success: false,
        code: "PROVIDER_NOT_VERIFIED",
        message: "Complete identity verification (KYC) before listing services. An administrator reviews it, usually within a day."
      });
    }
    const {
      service_name,
      category_id,
      description,
      price,
      duration_minutes,
      location,
      availability,
      image_url
    } = req.body;

    // Validate required fields
    if (!service_name || !service_name.trim()) {
      return res.status(400).json({
        success: false,
        message: "Service title / name is required."
      });
    }

    if (!category_id) {
      return res.status(400).json({
        success: false,
        message: "Category is required."
      });
    }

    if (price === undefined || price === null || isNaN(Number(price)) || Number(price) <= 0) {
      return res.status(400).json({
        success: false,
        message: "Price must be greater than zero."
      });
    }

    // Verify category exists
    const { data: category } = await supabase
      .from("service_categories")
      .select("category_id")
      .eq("category_id", category_id)
      .single();

    if (!category) {
      return res.status(400).json({
        success: false,
        message: "Selected category does not exist."
      });
    }

    // Default location to provider's configured location summary if not provided
    let finalLocation = location?.trim();
    if (!finalLocation) {
      const locSummary = await locationService.getProviderLocationSummary(providerId);
      finalLocation = locSummary?.display_string || "Local Service Area";
    }

    const newServicePayload = {
      provider_id: providerId,
      category_id: category_id,
      service_name: service_name.trim(),
      description: description?.trim() || "",
      price: Number(price),
      duration_minutes: duration_minutes ? Number(duration_minutes) : 60,
      location: finalLocation,
      availability: availability !== undefined ? Boolean(availability) : true,
      image_url: image_url?.trim() || null
    };

    const { data: createdService, error } = await supabase
      .from("services")
      .insert(newServicePayload)
      .select("*, service_categories(*)")
      .single();

    if (error) {
      console.error("createService insert error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to create service.",
      });
    }

    return res.status(201).json({
      success: true,
      message: "Service added successfully!",
      service: createdService
    });
  } catch (err) {
    console.error("createService error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error while adding service.",
    });
  }
};

/**
 * Update Existing Service (Provider Only - Ownership Checked)
 * PUT /api/services/:id
 */
const updateService = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;

    // Check service existence and ownership
    const { data: existingService, error: fetchErr } = await supabase
      .from("services")
      .select("*")
      .eq("service_id", id)
      .single();

    if (fetchErr || !existingService) {
      return res.status(404).json({
        success: false,
        message: "Service not found."
      });
    }

    if (existingService.provider_id !== userId && userRole !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "Access denied. You can only edit services you created."
      });
    }

    const {
      service_name,
      category_id,
      description,
      price,
      duration_minutes,
      location,
      availability,
      image_url
    } = req.body;

    const updates = {
      updated_at: new Date().toISOString()
    };

    if (service_name !== undefined) updates.service_name = service_name.trim();
    if (category_id !== undefined) updates.category_id = category_id;
    if (description !== undefined) updates.description = description.trim();
    if (price !== undefined) {
      if (isNaN(Number(price)) || Number(price) <= 0) {
        return res.status(400).json({ success: false, message: "Price must be greater than zero." });
      }
      updates.price = Number(price);
    }
    if (duration_minutes !== undefined) updates.duration_minutes = Number(duration_minutes);
    if (location !== undefined) updates.location = location.trim();
    if (availability !== undefined) updates.availability = Boolean(availability);
    if (image_url !== undefined) updates.image_url = image_url.trim();

    const { data: updatedService, error: updateErr } = await supabase
      .from("services")
      .update(updates)
      .eq("service_id", id)
      .select("*, service_categories(*)")
      .single();

    if (updateErr) {
      return res.status(500).json({
        success: false,
        message: "Failed to update service.",
      });
    }

    return res.json({
      success: true,
      message: "Service updated successfully!",
      service: updatedService
    });
  } catch (err) {
    console.error("updateService error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error while updating service.",
    });
  }
};

/**
 * Delete Service (Provider Only - Ownership Checked)
 * DELETE /api/services/:id
 */
const deleteService = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;

    // Check service existence and ownership
    const { data: existingService, error: fetchErr } = await supabase
      .from("services")
      .select("*")
      .eq("service_id", id)
      .single();

    if (fetchErr || !existingService) {
      return res.status(404).json({
        success: false,
        message: "Service not found."
      });
    }

    if (existingService.provider_id !== userId && userRole !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "Access denied. You can only delete services you created."
      });
    }

    const { error: deleteErr } = await supabase
      .from("services")
      .delete()
      .eq("service_id", id);

    if (deleteErr) {
      return res.status(500).json({
        success: false,
        message: "Failed to delete service.",
      });
    }

    return res.json({
      success: true,
      message: "Service deleted successfully!"
    });
  } catch (err) {
    console.error("deleteService error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error while deleting service.",
    });
  }
};

/**
 * Upload Service Image (Generic or draft)
 * POST /api/services/upload-image
 */
const uploadServiceImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "No image file provided."
      });
    }

    const imageUrl = await storage.saveImage(req.file, { baseUrl: storage.baseUrlOf(req) });

    return res.status(200).json({
      success: true,
      message: "Image uploaded successfully!",
      imageUrl,
      image_url: imageUrl,
      filename: imageUrl.split("/").pop()
    });
  } catch (err) {
    console.error("uploadServiceImage error:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to process image upload.",
    });
  }
};

/**
 * Upload Image For Specific Service
 * POST /api/services/:id/image
 */
const uploadServiceImageForId = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "No image file provided."
      });
    }

    // Verify service ownership
    const { data: service, error: fetchErr } = await supabase
      .from("services")
      .select("*")
      .eq("service_id", id)
      .single();

    if (fetchErr || !service) {
      return res.status(404).json({
        success: false,
        message: "Service not found."
      });
    }

    if (service.provider_id !== userId && userRole !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "Unauthorized. You can only update your own service images."
      });
    }

    const imageUrl = await storage.saveImage(req.file, { baseUrl: storage.baseUrlOf(req) });
    const previousImage = service.image_url;

    const { data: updated, error: updateErr } = await supabase
      .from("services")
      .update({
        image_url: imageUrl,
        updated_at: new Date().toISOString()
      })
      .eq("service_id", id)
      .select("*, service_categories(*)")
      .single();

    if (updateErr) {
      await storage.deleteImageByUrl(imageUrl);
      return res.status(500).json({
        success: false,
        message: "Failed to update service record with image.",
      });
    }
    // replaced photo: don't leave the old file behind
    if (previousImage && previousImage !== imageUrl) await storage.deleteImageByUrl(previousImage);

    return res.json({
      success: true,
      message: "Service image uploaded successfully!",
      imageUrl,
      image_url: imageUrl,
      service: updated
    });
  } catch (err) {
    console.error("uploadServiceImageForId error:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to upload service image.",
    });
  }
};

/**
 * Delete Service Image
 * DELETE /api/services/:id/image
 */
const deleteServiceImage = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;

    const { data: service, error: fetchErr } = await supabase
      .from("services")
      .select("*")
      .eq("service_id", id)
      .single();

    if (fetchErr || !service) {
      return res.status(404).json({
        success: false,
        message: "Service not found."
      });
    }

    if (service.provider_id !== userId && userRole !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "Unauthorized. You can only delete your own service images."
      });
    }

    await storage.deleteImageByUrl(service.image_url);

    const { data: updated, error: updateErr } = await supabase
      .from("services")
      .update({
        image_url: null,
        updated_at: new Date().toISOString()
      })
      .eq("service_id", id)
      .select("*, service_categories(*)")
      .single();

    if (updateErr) {
      return res.status(500).json({
        success: false,
        message: "Failed to clear service image.",
      });
    }

    return res.json({
      success: true,
      message: "Service image removed.",
      service: updated
    });
  } catch (err) {
    console.error("deleteServiceImage error:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to delete service image.",
    });
  }
};

module.exports = {
  getServices,
  getServiceById,
  createService,
  updateService,
  deleteService,
  uploadServiceImage,
  uploadServiceImageForId,
  deleteServiceImage
};
