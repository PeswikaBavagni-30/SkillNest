/**
 * Picture for a service card: the provider's own upload when there is one,
 * otherwise a stock photo (Unsplash, free licence) matched to the service.
 */
const photo = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=800&q=70`;

// Checked in order against the service name, then its category
const PHOTOS = [
  { match: /mehendi|mehndi|henna/i, src: photo("photo-1505932794465-147d1f1b2c97") },
  { match: /beaut|salon|hair|makeup|make-up|facial|spa|groom/i, src: photo("photo-1634449571010-02389ed0f9b0") },
  { match: /clean|housekeep|laundry|maid/i, src: photo("photo-1563453392212-326f5e854473") },
  { match: /cook|chef|food|meal|bak|tiffin|cater|salad/i, src: photo("photo-1556911220-e15b29be8c8f") },
  { match: /tailor|boutique|stitch|sew|blouse|alteration|embroider/i, src: photo("photo-1578353022142-09264fd64295") },
  { match: /tutor|lesson|teach|class|coach|music|homework/i, src: photo("photo-1758525861568-ddaf9c5f7ee6") },
  { match: /handicraft|craft|\bart\b|paint|pottery|basket|jewel/i, src: photo("photo-1751725154557-b10ab73f1564") }
];

export const DEFAULT_SERVICE_PHOTO = photo("photo-1556911073-a517e752729c");

export function getServicePhoto(service) {
  if (service?.image_url) return service.image_url;
  const name = service?.service_name || "";
  const category = service?.service_categories?.category_name || service?.category_name || "";
  const hit = PHOTOS.find((p) => p.match.test(name)) || PHOTOS.find((p) => p.match.test(category));
  return hit ? hit.src : DEFAULT_SERVICE_PHOTO;
}

// <img onError>: fall back to the category photo if an uploaded image is missing
export function handleServicePhotoError(event, service) {
  const img = event.currentTarget;
  const fallback = getServicePhoto({ ...service, image_url: null });
  if (img.dataset.fallback === "1") return;
  img.dataset.fallback = "1";
  img.src = fallback;
}
