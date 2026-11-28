import { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import PaymentModal from "../components/PaymentModal";
import ProviderPortfolioModal from "../components/ProviderPortfolioModal";
import CustomServiceRequestModal from "../components/CustomServiceRequestModal";
import { useWorkspace } from "../context/WorkspaceContext";
import { CHAT_READ_EVENT } from "../context/workspaceConstants";
import ReviewModal from "../components/ReviewModal";
import AppHeader, { AppShell, PageContainer } from "../components/layout/AppHeader";
import { resolveView, viewPath, viewTitle } from "../components/layout/navConfig";
import { getServicePhoto, handleServicePhotoError } from "../utils/serviceImages";
import { getInitial } from "../utils/initial";
import StatCard, { StatGrid } from "../components/ui/StatCard";
import InsightsPanel from "../components/onboarding/InsightsPanel";
import { customerInsights } from "../utils/insights";
import { API_BASE_URL } from "../config";
import "./Dashboard.css";
import Icon from "../components/ui/Icon";
import NearMeBar from "../components/discovery/NearMeBar";
import ServiceBadges from "../components/discovery/ServiceBadges";

// Leaflet is ~150 kB: only download it when someone opens the map
const ServiceMap = lazy(() => import("../components/discovery/ServiceMap"));

// A custom request keeps accepting quotes after the first provider responds (status "responded")
const isAcceptingQuotes = (status) => ["open", "responded"].includes((status || "").toLowerCase());

// Helper for category icons
const getCategoryIcon = (categoryName) => {
    const name = (categoryName || "").toLowerCase();
    if (name.includes("cook") || name.includes("chef") || name.includes("food")) return "ChefHat";
    if (name.includes("clean")) return "SprayCan";
    if (name.includes("beauty") || name.includes("spa") || name.includes("salon")) return "Scissors";
    if (name.includes("baby") || name.includes("child") || name.includes("care")) return "Baby";
    if (name.includes("repair") || name.includes("electric") || name.includes("plumb")) return "Wrench";
    if (name.includes("tech") || name.includes("web") || name.includes("code")) return "Laptop";
    if (name.includes("tutor") || name.includes("teach") || name.includes("book")) return "BookOpen";
    if (name.includes("garden") || name.includes("plant")) return "Sprout";
    if (name.includes("fitness") || name.includes("yoga")) return "Dumbbell";
    return "Sparkles";
};

function extractCityFromAddress(addr) {
    if (!addr || typeof addr !== "string") return "";
    const KNOWN_CITIES = [
        "bengaluru", "bangalore", "kottayam", "hyderabad", "kochi", "mumbai",
        "chennai", "delhi", "new delhi", "pune", "kolkata", "changanassery",
        "thiruvananthapuram", "trivandrum", "kozhikode", "calicut", "thrissur",
        "ahmedabad", "jaipur", "lucknow", "chandigarh", "mysuru", "mysore", "gurugram", "gurgaon"
    ];
    const clean = addr.toLowerCase();
    for (const kc of KNOWN_CITIES) {
        if (clean.includes(kc)) {
            if (kc === "bengaluru" || kc === "bangalore") return "Bengaluru";
            if (kc === "kottayam") return "Kottayam";
            if (kc === "hyderabad") return "Hyderabad";
            if (kc === "kochi") return "Kochi";
            if (kc === "mumbai") return "Mumbai";
            if (kc === "chennai") return "Chennai";
            if (kc === "delhi" || kc === "new delhi") return "Delhi";
            if (kc === "pune") return "Pune";
            if (kc === "kolkata") return "Kolkata";
            if (kc === "changanassery") return "Changanassery";
            return kc.charAt(0).toUpperCase() + kc.slice(1);
        }
    }
    const parts = addr.split(/[,\-\n]/).map((p) => p.trim()).filter(Boolean);
    for (const p of parts) {
        if (!/^\d{6}$/.test(p) && p.length > 2 && !["india", "bharat"].includes(p.toLowerCase())) {
            return p;
        }
    }
    return "";
}

const filterLabelStyle = { display: "flex", flexDirection: "column", gap: "4px", fontSize: "11px", fontWeight: "700", color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.4px" };
const filterInputStyle = { padding: "7px 10px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px", color: "var(--text)", background: "var(--surface)", outline: "none" };
const unreadBadgeStyle = { position: "absolute", top: "-7px", right: "-7px", minWidth: "18px", height: "18px", padding: "0 5px", borderRadius: "9px", background: "var(--danger)", color: "var(--on-primary)", fontSize: "11px", lineHeight: "18px", textAlign: "center", boxSizing: "border-box" };

function CustomerDashboard() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { user, token } = useAuth();


    // Feature 1: Location Filter & Discovery State
    const [selectedLocationCity, setSelectedLocationCity] = useState(() => {
        return localStorage.getItem("skillnest_customer_city") || user?.city || user?.location?.city || "";
    });
    const [showLocationModal, setShowLocationModal] = useState(false);
    const [tempCityInput, setTempCityInput] = useState("");

    // Member 2: Categories and Services State
    const [categories, setCategories] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState(null);
    const [services, setServices] = useState([]);
    const [servicesLoading, setServicesLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState("");

    // Dashboard view: "explore" | "bookings" | "requests"
    const { view: viewParam } = useParams();
    const activeView = resolveView("CUSTOMER", viewParam);
    const setActiveView = (view) => navigate(viewPath("CUSTOMER", view));
    // Typing in the header search always shows the service results
    const handleSearchChange = (value) => {
        setSearchQuery(value);
        if (value && activeView !== "explore") setActiveView("explore");
    };

    // Service search filters
    const [minPrice, setMinPrice] = useState("");
    const [maxPrice, setMaxPrice] = useState("");
    const [minRating, setMinRating] = useState("");
    const [verifiedOnly, setVerifiedOnly] = useState(false);
    const [sortBy, setSortBy] = useState("");
    // Map search: where the customer is searching from, how far, and list vs map
    const [nearOrigin, setNearOrigin] = useState(null);
    const [radiusKm, setRadiusKm] = useState(10);
    const [resultsView, setResultsView] = useState("list");

    // Member 3: Bookings State
    const [bookings, setBookings] = useState([]);
    const [bookingsLoading, setBookingsLoading] = useState(true);
    const [bookingFilterTab, setBookingFilterTab] = useState("all");

    // Member 4: Payments State
    const [paymentsMap, setPaymentsMap] = useState({});
    const [paymentModalBooking, setPaymentModalBooking] = useState(null);

    // Book Now Modal State (Feature 1: Structured Location)
    const [bookingModalService, setBookingModalService] = useState(null);
    const [bookingDate, setBookingDate] = useState("");
    const [bookingTime, setBookingTime] = useState("");
    const [slotInfo, setSlotInfo] = useState(null);
    const [slotsLoading, setSlotsLoading] = useState(false);
    const [bookingAddress, setBookingAddress] = useState(user?.address || "");
    const [bookingCity, setBookingCity] = useState(user?.city || user?.location?.city || "");
    const [bookingState, setBookingState] = useState(user?.state || user?.location?.state || "");
    const [bookingPincode, setBookingPincode] = useState(user?.pincode || user?.location?.pincode || "");
    const [bookingUseProfileLocation, setBookingUseProfileLocation] = useState(true);
    const [bookingSubmitting, setBookingSubmitting] = useState(false);
    const [bookingError, setBookingError] = useState("");
    const [bookingSuccess, setBookingSuccess] = useState("");

    // Booking Details Modal State
    const [selectedBookingDetails, setSelectedBookingDetails] = useState(null);

    // Booking messages + reviews
    const { openChat } = useWorkspace();
    const [unreadByBooking, setUnreadByBooking] = useState({});
    const [reviewBooking, setReviewBooking] = useState(null);

    // Feature 4: Portfolio Modal State
    const [portfolioModalOpen, setPortfolioModalOpen] = useState(false);
    const [selectedPortfolioProviderId, setSelectedPortfolioProviderId] = useState(null);
    const [selectedPortfolioProviderName, setSelectedPortfolioProviderName] = useState("");

    // Feature 5: Custom Requests State
    const [showCustomRequestModal, setShowCustomRequestModal] = useState(false);
    const [myCustomRequests, setMyCustomRequests] = useState([]);
    const [customRequestsLoading, setCustomRequestsLoading] = useState(false);
    const [acceptingQuoteId, setAcceptingQuoteId] = useState(null);
    const [requestNotice, setRequestNotice] = useState("");

    // Initial data loading
    useEffect(() => {
        fetchCategories();
        fetchServices();
        if (token) {
            fetchCustomerBookings();
            fetchCustomerPayments();
            fetchMyCustomRequests();
            fetchUnreadMessages();
        }
    }, [token]);

    // Refetch services when category, search, location, or filters change.
    // Typing is debounced so each keystroke doesn't fire a request.
    useEffect(() => {
        const timer = setTimeout(fetchServices, searchQuery.trim() ? 300 : 0);
        return () => clearTimeout(timer);
    }, [selectedCategory, searchQuery, selectedLocationCity, minPrice, maxPrice, minRating, verifiedOnly, sortBy, nearOrigin, radiusKm]);

    // Load bookable time slots whenever the booking modal's service or date changes
    useEffect(() => {
        if (!bookingModalService || !bookingDate) return;
        let cancelled = false;
        setSlotsLoading(true);
        setBookingTime("");
        fetch(`${API_BASE_URL}/api/availability/services/${bookingModalService.service_id}/slots?date=${bookingDate}`)
            .then((res) => res.json())
            .then((data) => {
                if (!cancelled) setSlotInfo(data.success ? data : { slots: [], closed_reason: data.message });
            })
            .catch(() => {
                if (!cancelled) setSlotInfo({ slots: [], closed_reason: "Could not load available times." });
            })
            .finally(() => {
                if (!cancelled) setSlotsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [bookingModalService, bookingDate]);

    // The SkillNest AI chat asks to open the booking form for a service
    useEffect(() => {
        const openBookingFor = async (serviceId) => {
            try {
                const res = await fetch(`${API_BASE_URL}/api/services/${serviceId}`);
                const data = await res.json();
                if (data.success && data.service) handleOpenBookModal(data.service);
            } catch (err) {
                console.error("Could not open booking from chat:", err);
            }
        };
        const openFromChat = (e) => {
            if (e.detail?.serviceId) openBookingFor(e.detail.serviceId);
        };

        // Chat "Book" tapped on another page: it stored the service and navigated here
        const pendingServiceId = sessionStorage.getItem("skillnest_pending_book_service");
        if (pendingServiceId) {
            sessionStorage.removeItem("skillnest_pending_book_service");
            openBookingFor(pendingServiceId);
        }

        window.addEventListener("skillnest:book-service", openFromChat);
        return () => window.removeEventListener("skillnest:book-service", openFromChat);
    }, [user]);

    const markChatRead = useCallback((id) => {
        setUnreadByBooking((prev) => (prev[id] ? { ...prev, [id]: 0 } : prev));
    }, []);

    // The docked conversation reports which booking it has read
    useEffect(() => {
        const onRead = (e) => markChatRead(e.detail?.bookingId);
        window.addEventListener(CHAT_READ_EVENT, onRead);
        return () => window.removeEventListener(CHAT_READ_EVENT, onRead);
    }, [markChatRead]);

    const fetchUnreadMessages = async () => {
        if (!token) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/messages/unread`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) setUnreadByBooking(data.by_booking || {});
        } catch (err) {
            console.error("Error loading unread messages:", err);
        }
    };

    const fetchCategories = async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/categories`);
            const data = await res.json();
            if (data.success) {
                setCategories(data.categories || []);
            }
        } catch (err) {
            console.error("Error loading categories:", err);
        }
    };

    // Only the newest services request may update the list (older responses can arrive late)
    const servicesRequestRef = useRef(0);

    const fetchServices = async () => {
        const requestId = ++servicesRequestRef.current;
        setServicesLoading(true);
        try {
            let url = `${API_BASE_URL}/api/services?`;
            if (selectedCategory) {
                url += `category_id=${encodeURIComponent(selectedCategory)}&`;
            }
            if (searchQuery.trim()) {
                url += `search=${encodeURIComponent(searchQuery.trim())}&`;
            }
            if (selectedLocationCity && selectedLocationCity.trim()) {
                url += `city=${encodeURIComponent(selectedLocationCity.trim())}&`;
            }
            if (minPrice !== "") url += `min_price=${encodeURIComponent(minPrice)}&`;
            if (maxPrice !== "") url += `max_price=${encodeURIComponent(maxPrice)}&`;
            if (minRating) url += `min_rating=${minRating}&`;
            if (verifiedOnly) url += "verified_only=true&";
            if (sortBy) url += `sort=${sortBy}&`;
            if (nearOrigin) url += `lat=${nearOrigin.lat}&lng=${nearOrigin.lng}&radius_km=${radiusKm}&`;
            const res = await fetch(url);
            const data = await res.json();
            if (requestId !== servicesRequestRef.current) return;
            if (data.success) {
                setServices(data.services || []);
            }
        } catch (err) {
            console.error("Error loading services:", err);
        } finally {
            if (requestId === servicesRequestRef.current) setServicesLoading(false);
        }
    };

    const fetchCustomerBookings = async () => {
        if (!token) return;
        setBookingsLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/api/bookings/customer`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });
            const data = await res.json();
            if (data.success) {
                setBookings(data.bookings || []);
            }
        } catch (err) {
            console.error("Error loading customer bookings:", err);
        } finally {
            setBookingsLoading(false);
        }
    };

    const fetchCustomerPayments = async () => {
        if (!token) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/payments`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });
            const data = await res.json();
            if (data.success && data.payments) {
                const pMap = {};
                data.payments.forEach((p) => {
                    pMap[p.booking_id] = p;
                });
                setPaymentsMap(pMap);
            }
        } catch (err) {
            console.error("Error loading customer payments:", err);
        }
    };

    // Feature 5: Fetch Customer's Custom Requests
    const fetchMyCustomRequests = async () => {
        if (!token) return;
        setCustomRequestsLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/api/service-requests?my_requests=true`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                setMyCustomRequests(data.requests || []);
            }
        } catch (err) {
            console.error("Error loading custom requests:", err);
        } finally {
            setCustomRequestsLoading(false);
        }
    };

    // Customer accepts a provider's quote proposal
    const handleAcceptQuote = async (requestId, responseId) => {
        if (!window.confirm("Accept this provider's quote? A confirmed booking will be scheduled in your account.")) return;
        setAcceptingQuoteId(responseId);
        try {
            const res = await fetch(`${API_BASE_URL}/api/service-requests/${requestId}/accept`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ response_id: responseId })
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.message || "Failed to accept quote.");
            }
            setRequestNotice("✓ Quote accepted! Confirmed booking created below.");
            fetchMyCustomRequests();
            fetchCustomerBookings();
            fetchCustomerPayments();
            setTimeout(() => setRequestNotice(""), 6000);
        } catch (err) {
            alert(err.message || "Error accepting quote.");
        } finally {
            setAcceptingQuoteId(null);
        }
    };

    // Feature 4: Open Portfolio Modal
    const handleOpenPortfolioModal = (providerId, providerName) => {
        setSelectedPortfolioProviderId(providerId);
        setSelectedPortfolioProviderName(providerName || "SkillNest Partner");
        setPortfolioModalOpen(true);
    };



    // "Post a request" shortcut in the menu and in insights: /dashboard/requests?new=1
    const newRequestParam = searchParams.get("new");
    useEffect(() => {
        if (!newRequestParam) return;
        setShowCustomRequestModal(true);
        setSearchParams({}, { replace: true });
    }, [newRequestParam, setSearchParams]);

    // Open Book Now modal
    // Arriving from a service details page: /dashboard?book=<service id>
    const bookParam = searchParams.get("book");
    useEffect(() => {
        if (!bookParam) return;
        let active = true;
        fetch(`${API_BASE_URL}/api/services/${bookParam}`)
            .then((res) => res.json())
            .then((data) => {
                if (active && data.success && data.service) handleOpenBookModal(data.service);
            })
            .catch(() => {})
            .finally(() => {
                if (active) setSearchParams({}, { replace: true });
            });
        return () => {
            active = false;
        };
    }, [bookParam]);

    const handleOpenBookModal = (service) => {
        setBookingModalService(service);
        setBookingDate(new Date().toISOString().split("T")[0]);
        setBookingTime("");
        setSlotInfo(null);
        setBookingAddress(user?.address || "");
        const derivedCity = user?.city || user?.location?.city || selectedLocationCity || extractCityFromAddress(user?.address) || "";
        setBookingCity(derivedCity);
        setBookingState(user?.state || user?.location?.state || "");
        setBookingPincode(user?.pincode || user?.location?.pincode || "");
        setBookingUseProfileLocation(true);
        setBookingError("");
        setBookingSuccess("");
    };

    // Submit Booking
    const handleConfirmBooking = async (e) => {
        e.preventDefault();
        if (!token) {
            setBookingError("Please log in to book this service.");
            return;
        }

        if (!bookingDate) {
            setBookingError("Please select a booking date.");
            return;
        }

        if (!bookingTime) {
            setBookingError("Please pick an available time slot.");
            return;
        }

        const detectedFromAddr = extractCityFromAddress(bookingAddress);
        const effectiveCity = bookingUseProfileLocation
            ? (user?.city || user?.location?.city || selectedLocationCity || detectedFromAddr || bookingCity || (bookingModalService?.location || ""))
            : (bookingCity.trim() || detectedFromAddr || (bookingModalService?.location || ""));
        const effectiveState = bookingUseProfileLocation
            ? (user?.state || user?.location?.state || "")
            : bookingState.trim();
        const effectivePincode = bookingUseProfileLocation
            ? (user?.pincode || user?.location?.pincode || "")
            : bookingPincode.trim();
        const effectiveAddress = (bookingAddress || user?.address || "").trim();

        if (!effectiveAddress) {
            setBookingError("Please enter your service delivery address.");
            return;
        }

        setBookingSubmitting(true);
        setBookingError("");
        setBookingSuccess("");

        try {
            const response = await fetch(`${API_BASE_URL}/api/bookings`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    service_id: bookingModalService.service_id,
                    booking_date: bookingDate,
                    booking_time: bookingTime,
                    address: effectiveAddress,
                    city: effectiveCity,
                    state: effectiveState,
                    pincode: effectivePincode
                })
            });

            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data.message || "Failed to place booking.");
            }

            setBookingSuccess("Booking Confirmed! Provider has been notified.");
            fetchCustomerBookings();
            fetchCustomerPayments();
            window.dispatchEvent(new CustomEvent("skillnest_refresh_notifications"));

            setTimeout(() => {
                setBookingModalService(null);
                setBookingSuccess("");
            }, 1500);
        } catch (err) {
            setBookingError(err.message || "Error creating booking.");
        } finally {
            setBookingSubmitting(false);
        }
    };

    // Accept or decline a provider's revised inter-city price
    const handleRespondToRequote = async (bk, accept) => {
        const question = accept
            ? `Accept the new price of ₹${bk.requoted_amount}? The booking will be confirmed.`
            : "Decline the new price? This cancels the booking.";
        if (!window.confirm(question)) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/bookings/${bk.booking_id}/requote/respond`, {
                method: "PUT",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ accept })
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.message || "Could not respond to the new price.");
            fetchCustomerBookings();
            window.dispatchEvent(new CustomEvent("skillnest_refresh_notifications"));
        } catch (err) {
            alert(err.message);
        }
    };

    // Cancel Booking
    const handleCancelBooking = async (bk) => {
        const bookingId = bk.booking_id;
        const question = (bk.status || "").toLowerCase() === "confirmed"
            ? "Cancel this paid booking? You'll get a full refund to your original payment method."
            : "Are you sure you want to cancel this booking?";
        if (!window.confirm(question)) return;

        try {
            const response = await fetch(`${API_BASE_URL}/api/bookings/${bookingId}/status`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ status: "cancelled" })
            });

            const data = await response.json();
            if (data.success) {
                fetchCustomerBookings();
                fetchCustomerPayments();
                window.dispatchEvent(new CustomEvent("skillnest_refresh_notifications"));
            } else {
                alert(data.message || "Failed to cancel booking.");
            }
        } catch (err) {
            console.error("Cancel booking error:", err);
            alert("Unable to cancel booking at this time.");
        }
    };

    // Filter bookings by tab
    const filteredBookings = bookings.filter((b) => {
        if (bookingFilterTab === "all") return true;
        return (b.status || "").toLowerCase() === bookingFilterTab.toLowerCase();
    });

    const todayDateStr = new Date().toISOString().split("T")[0];

    // Overview figures
    const activeBookings = bookings.filter((b) => ["pending", "accepted", "confirmed"].includes(b.status));
    const upcomingBookings = activeBookings
        .filter((b) => b.booking_date >= todayDateStr)
        .sort((a, b) => `${a.booking_date} ${a.booking_time}`.localeCompare(`${b.booking_date} ${b.booking_time}`))
        .slice(0, 4);
    const totalSpent = Object.values(paymentsMap)
        .filter((p) => p.payment_status === "success")
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const awaitingPayment = bookings.filter((b) => b.status === "accepted" && paymentsMap[b.booking_id]?.payment_status !== "success").length;
    const toReview = bookings.filter((b) => b.status === "completed" && !b.review).length;

    const totalUnreadMessages = Object.values(unreadByBooking).reduce((sum, n) => sum + n, 0);
    const insights = customerInsights({ user, bookings, paymentsMap, requests: myCustomRequests, unread: totalUnreadMessages });
    // Live counts for the shared sidebar (the items themselves come from navConfig)
    const sidebarBadges = {
        bookings: {
            badge: totalUnreadMessages > 0 ? totalUnreadMessages : bookings.length || null,
            badgeTone: totalUnreadMessages > 0 ? "danger" : "primary"
        },
        requests: { badge: myCustomRequests.length || null }
    };

    return (
        <div className="dashboard-page">
            <AppShell badges={sidebarBadges}>

            {/* NAVBAR */}
            <AppHeader
                homeTo="/dashboard"
                title={viewTitle("CUSTOMER", activeView)}
                search={
                    <div className="dashboard-search">
                        <span aria-hidden="true"><Icon name="Search" /></span>
                        <input
                            type="search"
                            aria-label="Search services"
                            placeholder="Search services, skills or categories..."
                            value={searchQuery}
                            onChange={(e) => handleSearchChange(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Escape") setSearchQuery(""); }}
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                aria-label="Clear search"
                                onClick={() => setSearchQuery("")}
                                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-3)", marginRight: "10px" }}
                            >
                                ✕
                            </button>
                        )}
                    </div>
                }
            />

            {/* DASHBOARD CONTENT */}
            <PageContainer>

                {activeView === "overview" && (
                <>
                {/* HERO BANNER */}
                <section className="sn-page-head">
                    <div>
                        <span className="sn-eyebrow">SkillNest verified services</span>
                        <h1>
                            Welcome back, <span>{user?.name?.split(" ")[0] || "Friend"}!</span>
                        </h1>
                        <p>
                            Discover expert home chefs, deep cleaners, beauticians, and technicians. All services are vetted, transparently priced, and delivered to your doorstep.
                        </p>
                    </div>
                </section>

                <StatGrid>
                    <StatCard icon="Calendar" label="Active bookings" value={activeBookings.length} hint="Pending, accepted & confirmed" />
                    <StatCard icon="CircleCheck" label="Completed" value={bookings.filter(b => b.status === "completed").length} hint={`${bookings.filter(b => b.status === "completed" && !b.review).length} waiting for your review`} />
                    <StatCard icon="Wallet" label="Total spent" value={`₹${totalSpent.toLocaleString("en-IN")}`} hint="Paid bookings" />
                    <StatCard icon="Megaphone" label="Custom requests" value={myCustomRequests.length} hint="Posted by you" />
                </StatGrid>

                <InsightsPanel insights={insights} />

                <div className="sn-admin-grid">
                    <section className="sn-panel">
                        <h3>Upcoming bookings</h3>
                        {upcomingBookings.length === 0 ? (
                            <p className="sn-muted">Nothing scheduled. Find a service to book your next appointment.</p>
                        ) : (
                            <ul className="sn-list">
                                {upcomingBookings.map((b) => (
                                    <li key={b.booking_id}>
                                        <div>
                                            <strong>{b.services?.service_name || "Service"}</strong>
                                            <span>{b.booking_date} · {String(b.booking_time || "").slice(0, 5)} · {b.provider?.full_name || "Provider"}</span>
                                        </div>
                                        <span className={`sn-badge sn-badge--${b.status === "pending" ? "warning" : b.status === "accepted" ? "info" : "violet"}`}>{b.status}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <Link to="/dashboard/bookings" className="sn-btn sn-btn-secondary" style={{ marginTop: 12 }}>All bookings</Link>
                    </section>

                    <section className="sn-panel">
                        <h3>Things to do</h3>
                        <ul className="sn-todo">
                            <li>
                                <span><strong>{awaitingPayment}</strong> accepted booking{awaitingPayment === 1 ? "" : "s"} waiting for payment</span>
                                <Link to="/dashboard/bookings" className="sn-btn sn-btn-secondary">Pay</Link>
                            </li>
                            <li>
                                <span><strong>{toReview}</strong> completed booking{toReview === 1 ? "" : "s"} to review</span>
                                <Link to="/dashboard/bookings" className="sn-btn sn-btn-secondary">Review</Link>
                            </li>
                            <li>
                                <span>Looking for something new?</span>
                                <Link to="/dashboard" className="sn-btn sn-btn-secondary">Explore</Link>
                            </li>
                        </ul>
                    </section>
                </div>
                </>
                )}




                {activeView === "explore" && (
                <>
                {/* ================================
                    MEMBER 2: POPULAR CATEGORIES
                ================================ */}
                <section className="dashboard-section">
                    <div className="section-header">
                        <div>
                            <span className="section-label">POPULAR CATEGORIES</span>
                            <h2>Explore Service Categories</h2>
                        </div>
                        {selectedCategory && (
                            <button
                                type="button"
                                className="sn-clear-chip"
                                onClick={() => setSelectedCategory(null)}
                                title="Remove the category filter and show every service"
                            >
                                <span className="sn-clear-chip-label">
                                    {categories.find((c) => c.category_id === selectedCategory)?.category_name || "Category"}
                                </span>
                                <span className="sn-clear-chip-sep" aria-hidden="true" />
                                Show all
                                <span className="sn-clear-chip-x" aria-hidden="true">✕</span>
                            </button>
                        )}
                    </div>

                    <div className="category-grid">
                        <div
                            className={`category-card ${!selectedCategory ? "active-category" : ""}`}
                            onClick={() => setSelectedCategory(null)}
                            style={{
                                cursor: "pointer",
                                border: !selectedCategory ? "2px solid var(--accent)" : "1px solid var(--border)",
                                background: !selectedCategory ? "var(--surface-2)" : "var(--surface)"
                            }}
                        >
                            <div className="category-icon"><Icon name="LayoutGrid" /></div>
                            <h3>All Categories</h3>
                            <p>{services.length} services</p>
                        </div>

                        {categories.map((cat) => (
                            <div
                                key={cat.category_id}
                                className={`category-card ${selectedCategory === cat.category_id ? "active-category" : ""}`}
                                onClick={() => setSelectedCategory(cat.category_id)}
                                style={{
                                    cursor: "pointer",
                                    border: selectedCategory === cat.category_id ? "2px solid var(--accent)" : "1px solid var(--border)",
                                    background: selectedCategory === cat.category_id ? "var(--surface-2)" : "var(--surface)"
                                }}
                            >
                                <div className="category-icon"><Icon name={getCategoryIcon(cat.category_name)} /></div>
                                <h3>{cat.category_name}</h3>
                                <p style={{ fontSize: "12px", color: "var(--text-3)" }}>
                                    {cat.description ? cat.description.slice(0, 45) + "..." : "Available now"}
                                </p>
                            </div>
                        ))}
                    </div>
                </section>

                {/* ================================
                    MEMBER 2: AVAILABLE SERVICES
                ================================ */}
                <section className="dashboard-section" id="services-section">
                    <div className="section-header">
                        <div>
                            <span className="section-label">AVAILABLE SERVICES</span>
                            <h2>Available Services {selectedCategory && "(Filtered)"}</h2>
                        </div>
                        <span style={{ fontSize: "14px", color: "var(--text-3)", fontWeight: "600" }}>
                            {services.length} service{services.length === 1 ? "" : "s"} found
                        </span>
                    </div>

                    {/* FEATURE 1: Location-Based Filter Bar */}
                    <div style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "12px 18px",
                        background: "linear-gradient(135deg, var(--surface), var(--surface-2))",
                        border: "1px solid var(--border)",
                        borderRadius: "14px",
                        marginBottom: "20px",
                        flexWrap: "wrap",
                        gap: "12px"
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <span style={{ fontSize: "22px" }}><Icon name="MapPin" /></span>
                            <div>
                                <div style={{ fontSize: "11px", fontWeight: "700", color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                                    Delivery City & Area
                                </div>
                                <div style={{ fontSize: "14px", fontWeight: "700", color: "var(--text)" }}>
                                    {selectedLocationCity ? (
                                        <span>Showing providers serving: <strong style={{ color: "var(--accent-text)" }}>{selectedLocationCity}</strong></span>
                                    ) : (
                                        <span>All Service Areas (No city filter active)</span>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            {selectedLocationCity && (
                                <button
                                    onClick={() => {
                                        setSelectedLocationCity("");
                                        localStorage.removeItem("skillnest_customer_city");
                                    }}
                                    type="button"
                                    className="sn-clear-chip"
                                    title="Clear city filter and show services nationwide"
                                >
                                    Clear filter
                                    <span className="sn-clear-chip-x" aria-hidden="true">✕</span>
                                </button>
                            )}
                            <button
                                onClick={() => {
                                    setTempCityInput(selectedLocationCity || "");
                                    setShowLocationModal(true);
                                }}
                                style={{
                                    padding: "7px 16px",
                                    background: "var(--primary)",
                                    border: "none",
                                    borderRadius: "8px",
                                    color: "var(--on-primary)",
                                    fontSize: "12px",
                                    fontWeight: "700",
                                    cursor: "pointer",
                                    boxShadow: "0 2px 8px color-mix(in srgb, var(--accent) 25%, transparent)"
                                }}
                            >
                                <Icon name="MapPin" /> {selectedLocationCity ? "Change Location" : "Set Your City"}
                            </button>
                        </div>
                    </div>

                    <NearMeBar
                        origin={nearOrigin}
                        onOriginChange={(o) => { setNearOrigin(o); if (!o && sortBy === "distance") setSortBy(""); }}
                        radiusKm={radiusKm}
                        onRadiusChange={setRadiusKm}
                        view={resultsView}
                        onViewChange={setResultsView}
                    />

                    {/* Price / rating / verification filters */}
                    <div style={{
                        display: "flex",
                        alignItems: "flex-end",
                        flexWrap: "wrap",
                        gap: "12px",
                        padding: "12px 18px",
                        background: "var(--surface)",
                        border: "1px solid var(--border)",
                        borderRadius: "14px",
                        marginBottom: "20px"
                    }}>
                        <label style={filterLabelStyle}>
                            Min price (₹)
                            <input type="number" min="0" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder="0" style={{ ...filterInputStyle, width: "100px" }} />
                        </label>
                        <label style={filterLabelStyle}>
                            Max price (₹)
                            <input type="number" min="0" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Any" style={{ ...filterInputStyle, width: "100px" }} />
                        </label>
                        <label style={filterLabelStyle}>
                            Rating
                            <select value={minRating} onChange={(e) => setMinRating(e.target.value)} style={filterInputStyle}>
                                <option value="">Any rating</option>
                                <option value="4">4★ & up</option>
                                <option value="3">3★ & up</option>
                            </select>
                        </label>
                        <label style={filterLabelStyle}>
                            Sort by
                            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} style={filterInputStyle}
                                title="Recommended balances confidence-adjusted ratings, completed bookings and (if you searched near a place) distance">
                                <option value="">Recommended</option>
                                <option value="rating">Top rated</option>
                                <option value="popular">Most booked</option>
                                {nearOrigin && <option value="distance">Nearest first</option>}
                                <option value="price_asc">Price: low to high</option>
                                <option value="price_desc">Price: high to low</option>
                                <option value="newest">Newest</option>
                            </select>
                        </label>
                        <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: "700", color: "var(--text)", paddingBottom: "8px", cursor: "pointer" }}>
                            <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} />
                            ✓ Verified providers only
                        </label>
                        {(minPrice || maxPrice || minRating || verifiedOnly || sortBy) && (
                            <button
                                onClick={() => { setMinPrice(""); setMaxPrice(""); setMinRating(""); setVerifiedOnly(false); setSortBy(""); }}
                                style={{ marginLeft: "auto", padding: "7px 12px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "8px", color: "var(--text-2)", fontSize: "12px", fontWeight: "600", cursor: "pointer" }}
                            >
                                ✕ Reset filters
                            </button>
                        )}
                    </div>

                    {servicesLoading ? (
                        <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-3)" }}>
                            Loading SkillNest services...
                        </div>
                    ) : services.length === 0 ? (
                        <div style={{
                            textAlign: "center",
                            padding: "50px 20px",
                            background: "var(--surface)",
                            borderRadius: "16px",
                            border: "1px dashed var(--border)"
                        }}>
                            <span style={{ fontSize: "36px" }}><Icon name="Search" /></span>
                            <h3 style={{ marginTop: "12px", color: "var(--text)" }}>No services found</h3>
                            <p style={{ color: "var(--text-3)", fontSize: "14px" }}>
                                {nearOrigin
                                    ? `Nothing within ${radiusKm} km of ${nearOrigin.label}. Try a bigger radius or clear the location.`
                                    : "Try selecting another category or clearing your search term."}
                            </p>
                            <button
                                onClick={() => { setSelectedCategory(null); setSearchQuery(""); setMinPrice(""); setMaxPrice(""); setMinRating(""); setVerifiedOnly(false); }}
                                style={{
                                    marginTop: "14px",
                                    padding: "8px 20px",
                                    background: "var(--primary)",
                                    color: "var(--on-primary)",
                                    borderRadius: "8px",
                                    border: "none",
                                    cursor: "pointer",
                                    fontWeight: "600"
                                }}
                            >
                                Reset Filters
                            </button>
                        </div>
                    ) : resultsView === "map" ? (
                        <Suspense fallback={<div style={{ padding: "40px", textAlign: "center", color: "var(--text-3)" }}>Loading map…</div>}>
                            <ServiceMap services={services} center={nearOrigin} radiusKm={nearOrigin ? radiusKm : null} onBook={handleOpenBookModal} />
                        </Suspense>
                    ) : (
                        <div className="service-grid">
                            {services.map((srv) => (
                                <div className="service-card" key={srv.service_id}>
                                    <div className="service-media">
                                        <img
                                            src={getServicePhoto(srv)}
                                            alt={srv.service_name}
                                            loading="lazy"
                                            onError={(e) => handleServicePhotoError(e, srv)}
                                        />
                                        <span className="service-media-chip">
                                            <Icon name="Timer" /> {srv.duration_minutes || 60} mins
                                        </span>
                                        <span className="service-media-avatar" title={srv.provider?.full_name || "SkillNest Partner"} aria-hidden="true">
                                            {getInitial(srv.provider?.full_name, "S")}
                                        </span>
                                    </div>

                                    <div className="service-card-body">
                                        <div className="service-top">
                                            <span className="service-category">
                                                {srv.service_categories?.category_name || "GENERAL"}
                                            </span>
                                            <span className="verified-badge" style={{
                                                background: srv.provider?.is_verified ? "var(--success-bg)" : "var(--surface-2)",
                                                color: srv.provider?.is_verified ? "var(--success)" : "var(--accent-text)",
                                                border: srv.provider?.is_verified ? "1px solid var(--success-border)" : "1px solid var(--border)",
                                                padding: "3px 8px",
                                                borderRadius: "12px",
                                                fontSize: "11px",
                                                fontWeight: "700"
                                            }}>
                                                {srv.provider?.is_verified ? "✓ Identity Verified" : "Verification pending"}
                                            </span>
                                        </div>

                                        <h3><Link to={`/services/${srv.service_id}`} className="service-title-link">{srv.service_name}</Link></h3>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "4px 0" }}>
                                            <p className="provider-name" style={{ margin: 0 }}>
                                                by {srv.provider?.full_name || "SkillNest Partner"}
                                            </p>
                                            {srv.provider_id && (
                                                <button
                                                    onClick={() => handleOpenPortfolioModal(srv.provider_id, srv.provider?.full_name)}
                                                    style={{
                                                        background: "var(--surface-2)",
                                                        border: "1px solid var(--border)",
                                                        color: "var(--text-2)",
                                                        fontWeight: "700",
                                                        fontSize: "11px",
                                                        borderRadius: "12px",
                                                        padding: "3px 8px",
                                                        cursor: "pointer"
                                                    }}
                                                    title="View Provider's Real Work Portfolio"
                                                >
                                                    <Icon name="Palette" /> Portfolio
                                                </button>
                                            )}
                                        </div>

                                        <ServiceBadges service={srv} />

                                        <p style={{
                                            fontSize: "13px",
                                            color: "var(--text-2)",
                                            margin: "8px 0",
                                            lineHeight: "1.4",
                                            display: "-webkit-box",
                                            WebkitLineClamp: 2,
                                            WebkitBoxOrient: "vertical",
                                            overflow: "hidden"
                                        }}>
                                            {srv.description}
                                        </p>

                                        <div className="service-rating" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "4px" }}>
                                            <span title={srv.review_count ? `${srv.review_count} review${srv.review_count === 1 ? "" : "s"}` : "No reviews yet"}>
                                                {srv.review_count ? <><span className="sn-star">★</span> {srv.avg_rating} <span style={{ color: "var(--text-3)", fontWeight: "500" }}>({srv.review_count})</span></> : <span style={{ color: "var(--text-3)" }}>☆ New</span>}
                                            </span>
                                            <span style={{ fontSize: "12px", color: "var(--text-3)", display: "inline-flex", alignItems: "center", gap: "4px" }} title="Service Coverage Area">
                                                <Icon name="MapPin" /> {srv.service_areas_text || srv.location || "Local Service Area"}
                                            </span>
                                        </div>
                                        {selectedLocationCity && (srv.intercity ? (
                                            <div style={{ fontSize: "11px", fontWeight: "700", color: "var(--violet)", margin: "2px 0 6px 0" }} title="This provider is based elsewhere but takes inter-city jobs. They may send you a revised price.">
                                                <Icon name="Truck" /> Travels to {selectedLocationCity}{srv.travel_fee > 0 ? ` · +₹${srv.travel_fee} travel fee` : ""}
                                            </div>
                                        ) : (
                                            <div style={{ fontSize: "11px", fontWeight: "700", color: "var(--success)", margin: "2px 0 6px 0" }}>
                                                ✓ Confirmed Coverage: {selectedLocationCity}
                                            </div>
                                        ))}

                                        <div className="service-bottom">
                                            <span className="service-price">Price: <strong>₹{srv.price}</strong></span>
                                            <button
                                                onClick={() => handleOpenBookModal(srv)}
                                                style={{
                                                    background: "var(--primary)",
                                                    color: "var(--on-primary)",
                                                    border: "none",
                                                    padding: "9px 18px",
                                                    borderRadius: "10px",
                                                    fontWeight: "700",
                                                    cursor: "pointer"
                                                }}
                                            >
                                                Book Now →
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
                </>
                )}

                {activeView === "requests" && (
                <>
                {/* ================================
                    FEATURE 5: CUSTOM SERVICE REQUESTS & PROPOSALS
                ================================ */}
                <section className="dashboard-section">
                    <div className="section-header">
                        <div>
                            <span className="section-label">CUSTOM SERVICE REQUESTS</span>
                            <h2>My Custom Requirements & Proposals</h2>
                            <p style={{ margin: "4px 0 0 0", fontSize: "13px", color: "var(--text-2)" }}>
                                Need specialized help? Post a custom requirement and verified SkillNest providers will submit quotes.
                            </p>
                        </div>
                        <div style={{ display: "flex", gap: "10px" }}>
                            <button
                                className="view-all-button"
                                onClick={fetchMyCustomRequests}
                                style={{ padding: "8px 14px", borderRadius: "8px", border: "1px solid var(--info-border)", background: "var(--info-bg)", cursor: "pointer", fontWeight: "600" }}
                            >
                                ↻ Refresh
                            </button>
                            <button
                                onClick={() => setShowCustomRequestModal(true)}
                                style={{
                                    background: "var(--primary)",
                                    color: "var(--on-primary)",
                                    border: "none",
                                    padding: "9px 18px",
                                    borderRadius: "10px",
                                    fontWeight: "700",
                                    cursor: "pointer",
                                    boxShadow: "0 4px 12px color-mix(in srgb, var(--accent) 25%, transparent)",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "6px"
                                }}
                            >
                                <span><Icon name="Plus" /> Post Custom Requirement</span>
                            </button>
                        </div>
                    </div>

                    {requestNotice && (
                        <div style={{ padding: "12px 16px", background: "var(--success-bg)", border: "1px solid var(--success-border)", borderRadius: "8px", color: "var(--success)", marginBottom: "16px", fontWeight: "600", fontSize: "14px" }}>
                            {requestNotice}
                        </div>
                    )}

                    {customRequestsLoading ? (
                        <div style={{ textAlign: "center", padding: "30px", color: "var(--text-2)" }}>Loading your custom requests...</div>
                    ) : myCustomRequests.length === 0 ? (
                        <div style={{ textAlign: "center", padding: "36px 20px", background: "var(--surface)", borderRadius: "12px", border: "1px dashed var(--info-border)" }}>
                            <div style={{ fontSize: "36px", marginBottom: "8px" }}><Icon name="ClipboardList" /></div>
                            <h3 style={{ margin: "0 0 6px 0", color: "var(--text-2)", fontSize: "16px" }}>No custom requests posted yet</h3>
                            <p style={{ margin: "0 0 16px 0", color: "var(--text-2)", fontSize: "13px", maxWidth: "450px", marginLeft: "auto", marginRight: "auto" }}>
                                Can't find an exact match among standard services? Post your unique requirements and receive custom quotes directly from top providers.
                            </p>
                            <button
                                onClick={() => setShowCustomRequestModal(true)}
                                style={{
                                    background: "var(--primary)",
                                    color: "var(--on-primary)",
                                    border: "none",
                                    padding: "9px 20px",
                                    borderRadius: "8px",
                                    fontWeight: "700",
                                    cursor: "pointer"
                                }}
                            >
                                Post Your First Requirement
                            </button>
                        </div>
                    ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                            {myCustomRequests.map((req) => (
                                <div
                                    key={req.id}
                                    style={{
                                        border: "1px solid var(--info-border)",
                                        borderRadius: "12px",
                                        padding: "18px",
                                        background: "var(--surface)",
                                        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)"
                                    }}
                                >
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
                                        <div>
                                            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                                                <h3 style={{ margin: 0, fontSize: "17px", color: "var(--text)" }}>{req.title}</h3>
                                                <span
                                                    style={{
                                                        fontSize: "11px",
                                                        padding: "3px 8px",
                                                        borderRadius: "12px",
                                                        fontWeight: "700",
                                                        textTransform: "uppercase",
                                                        background: req.status === "open" ? "var(--info-bg)" : req.status === "accepted" ? "var(--success-bg)" : "var(--info-bg)",
                                                        color: req.status === "open" ? "var(--info)" : req.status === "accepted" ? "var(--success)" : "var(--text-2)"
                                                    }}
                                                >
                                                    {req.status}
                                                </span>
                                            </div>
                                            <p style={{ margin: "4px 0 10px 0", color: "var(--text-2)", fontSize: "13.5px", lineHeight: "1.5" }}>
                                                {req.description}
                                            </p>
                                            <div style={{ display: "flex", gap: "14px", fontSize: "12.5px", color: "var(--text-2)", flexWrap: "wrap" }}>
                                                <span><Icon name="Tag" /> <strong>Category:</strong> {req.category_name || "General"}</span>
                                                <span><Icon name="Wallet" /> <strong>Budget:</strong> {req.budget_max ? `Up to ₹${req.budget_max}` : "Flexible"}</span>
                                                {req.preferred_date && <span><Icon name="Calendar" /> <strong>Target Date:</strong> {req.preferred_date}</span>}
                                                <span><Icon name="AlarmClock" /> <strong>Posted:</strong> {new Date(req.created_at).toLocaleDateString()}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Received Quotes / Proposals */}
                                    <div style={{ marginTop: "14px", borderTop: "1px dashed var(--info-border)", paddingTop: "12px" }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                                            <span style={{ fontSize: "13px", fontWeight: "700", color: "var(--text-2)" }}>
                                                <Icon name="MessageCircle" /> Provider Proposals ({req.responses ? req.responses.length : 0})
                                            </span>
                                            {isAcceptingQuotes(req.status) && req.responses && req.responses.length > 0 && (
                                                <span style={{ fontSize: "12px", color: "var(--success)", fontWeight: "600" }}>
                                                    Quotes available for review
                                                </span>
                                            )}
                                        </div>

                                        {(!req.responses || req.responses.length === 0) ? (
                                            <p style={{ margin: 0, fontSize: "12.5px", color: "var(--text-3)", fontStyle: "italic" }}>
                                                Waiting for providers to review and submit quotes...
                                            </p>
                                        ) : (
                                            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                                                {req.responses.map((resp) => {
                                                    const isSelected = req.accepted_response_id === resp.id || resp.status === "accepted";
                                                    return (
                                                        <div
                                                            key={resp.id}
                                                            style={{
                                                                display: "flex",
                                                                justifyContent: "space-between",
                                                                alignItems: "center",
                                                                padding: "12px 14px",
                                                                background: isSelected ? "var(--success-bg)" : "var(--info-bg)",
                                                                borderRadius: "8px",
                                                                border: isSelected ? "1px solid var(--success-border)" : "1px solid var(--info-border)",
                                                                flexWrap: "wrap",
                                                                gap: "10px"
                                                            }}
                                                        >
                                                            <div style={{ flex: 1, minWidth: "200px" }}>
                                                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                                                    <strong style={{ color: "var(--info)", fontSize: "13.5px" }}>
                                                                        {resp.provider_name || "SkillNest Partner"}
                                                                    </strong>
                                                                    <span style={{ fontSize: "14px", fontWeight: "700", color: "var(--accent-text)" }}>
                                                                        ₹{resp.quote_price}
                                                                    </span>
                                                                    {resp.turnaround_days && (
                                                                        <span style={{ fontSize: "11px", color: "var(--text-2)", background: "var(--info-bg)", padding: "2px 6px", borderRadius: "4px" }}>
                                                                            <Icon name="Hourglass" /> {resp.turnaround_days} days
                                                                        </span>
                                                                    )}
                                                                    {isSelected && (
                                                                        <span style={{ fontSize: "11px", color: "var(--success)", fontWeight: "700", background: "var(--success-bg)", padding: "2px 6px", borderRadius: "4px" }}>
                                                                            ✓ ACCEPTED & BOOKED
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <p style={{ margin: "4px 0 0 0", fontSize: "12.5px", color: "var(--text-2)" }}>
                                                                    "{resp.proposal_message}"
                                                                </p>
                                                            </div>

                                                            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                                                                <button
                                                                    onClick={() => handleOpenPortfolioModal(resp.provider_id, resp.provider_name)}
                                                                    style={{
                                                                        padding: "6px 12px",
                                                                        borderRadius: "6px",
                                                                        border: "1px solid var(--info-border)",
                                                                        background: "var(--surface)",
                                                                        fontSize: "12px",
                                                                        fontWeight: "600",
                                                                        cursor: "pointer",
                                                                        color: "var(--text-2)"
                                                                    }}
                                                                >
                                                                    <Icon name="Palette" /> View Portfolio
                                                                </button>
                                                                {isAcceptingQuotes(req.status) && (
                                                                    <button
                                                                        onClick={() => handleAcceptQuote(req.id, resp.id)}
                                                                        disabled={acceptingQuoteId === resp.id}
                                                                        style={{
                                                                            padding: "7px 14px",
                                                                            borderRadius: "6px",
                                                                            border: "none",
                                                                            background: "var(--success)",
                                                                            color: "var(--on-primary)",
                                                                            fontSize: "12.5px",
                                                                            fontWeight: "700",
                                                                            cursor: acceptingQuoteId === resp.id ? "not-allowed" : "pointer"
                                                                        }}
                                                                    >
                                                                        {acceptingQuoteId === resp.id ? "Accepting..." : "Accept & Book →"}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
                </>
                )}

                {activeView === "bookings" && (
                <>
                {/* ================================
                    MEMBER 3: MY BOOKINGS
                ================================ */}
                <section className="dashboard-section">
                    <div className="section-header">
                        <div>
                            <span className="section-label">MY BOOKINGS & APPOINTMENTS</span>
                            <h2>My Service Bookings</h2>
                        </div>
                        <button className="view-all-button" onClick={fetchCustomerBookings}>
                            ↻ Refresh
                        </button>
                    </div>

                    {/* Booking Tabs */}
                    <div style={{ display: "flex", gap: "10px", marginBottom: "20px", flexWrap: "wrap" }}>
                        {["all", "pending", "accepted", "confirmed", "completed", "cancelled", "rejected"].map((tab) => (
                            <button
                                key={tab}
                                onClick={() => setBookingFilterTab(tab)}
                                style={{
                                    padding: "8px 16px",
                                    borderRadius: "20px",
                                    border: bookingFilterTab === tab ? "2px solid var(--accent)" : "1px solid var(--border)",
                                    background: bookingFilterTab === tab ? "var(--primary)" : "var(--surface)",
                                    color: bookingFilterTab === tab ? "var(--on-primary)" : "var(--text-2)",
                                    fontWeight: "700",
                                    fontSize: "13px",
                                    cursor: "pointer",
                                    textTransform: "capitalize"
                                }}
                            >
                                {tab}
                            </button>
                        ))}
                    </div>

                    {bookingsLoading ? (
                        <div style={{ textAlign: "center", padding: "30px 0", color: "var(--text-3)" }}>
                            Loading your bookings...
                        </div>
                    ) : filteredBookings.length === 0 ? (
                        <div style={{
                            textAlign: "center",
                            padding: "40px 20px",
                            background: "var(--surface)",
                            borderRadius: "16px",
                            border: "1px dashed var(--border)"
                        }}>
                            <span style={{ fontSize: "32px" }}><Icon name="Calendar" /></span>
                            <h3 style={{ marginTop: "10px", color: "var(--text)" }}>No {bookingFilterTab} bookings yet</h3>
                            <p style={{ color: "var(--text-3)", fontSize: "14px" }}>
                                Explore our verified services above and schedule your first appointment!
                            </p>
                        </div>
                    ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                            {filteredBookings.map((bk) => {
                                const status = (bk.status || "pending").toLowerCase();
                                const isPending = status === "pending";
                                const isAccepted = status === "accepted";
                                const isConfirmed = status === "confirmed";
                                const isCompleted = status === "completed";
                                // Declined bookings end the same way as cancelled ones
                                const isCancelled = status === "cancelled" || status === "rejected";

                                return (
                                    <div
                                        key={bk.booking_id}
                                        style={{
                                            background: "var(--surface)",
                                            borderRadius: "16px",
                                            padding: "20px",
                                            border: "1px solid var(--border)",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "space-between",
                                            flexWrap: "wrap",
                                            gap: "16px",
                                            boxShadow: "0 4px 15px color-mix(in srgb, var(--accent) 5%, transparent)"
                                        }}
                                    >
                                        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                                            <div style={{
                                                width: "52px",
                                                height: "52px",
                                                borderRadius: "14px",
                                                background: "var(--surface-2)",
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                fontSize: "24px"
                                            }}>
                                                <Icon name={getCategoryIcon(bk.services?.service_categories?.category_name)} />
                                            </div>

                                            <div>
                                                <span style={{
                                                    fontSize: "11px",
                                                    fontWeight: "700",
                                                    color: "var(--accent-text)",
                                                    textTransform: "uppercase"
                                                }}>
                                                    {bk.services?.service_categories?.category_name || "SERVICE"}
                                                </span>
                                                <h3 style={{ margin: "2px 0 4px 0", fontSize: "17px", color: "var(--text)" }}>
                                                    {bk.services?.service_name || "Service Booking"}
                                                </h3>
                                                <p style={{ margin: 0, fontSize: "13px", color: "var(--text-3)" }}>
                                                    Provider: <strong>{bk.provider?.full_name || "SkillNest Provider"}</strong> · <Icon name="Calendar" /> {bk.booking_date} at {bk.booking_time}
                                                </p>
                                                <p style={{ margin: "4px 0 0 0", fontSize: "12px", color: "var(--text-3)" }}>
                                                    <Icon name="MapPin" /> {bk.address}
                                                </p>
                                                {bk.is_intercity && bk.requote_status !== "pending_customer" && (
                                                    <p style={{ margin: "4px 0 0 0", fontSize: "12px", fontWeight: "700", color: "var(--violet)" }}>
                                                        <Icon name="Truck" /> Inter-city booking{Number(bk.travel_fee) > 0 ? ` · includes ₹${bk.travel_fee} travel fee` : ""}
                                                        {bk.requote_status === "accepted" && " · revised price accepted"}
                                                    </p>
                                                )}
                                                {bk.requote_status === "pending_customer" && (
                                                    <div style={{ marginTop: "8px", padding: "10px 12px", background: "var(--violet-bg)", border: "1px solid var(--violet-border)", borderRadius: "10px" }}>
                                                        <div style={{ fontSize: "13px", color: "var(--violet)" }}>
                                                            <Icon name="Truck" /> The provider asks <strong>₹{bk.requoted_amount}</strong> instead of ₹{bk.total_amount} to travel to you.
                                                            {bk.requote_note && <span style={{ display: "block", fontStyle: "italic", marginTop: "2px" }}>"{bk.requote_note}"</span>}
                                                        </div>
                                                        <div style={{ display: "flex", gap: "6px", marginTop: "8px" }}>
                                                            <button
                                                                onClick={() => handleRespondToRequote(bk, true)}
                                                                style={{ padding: "6px 12px", background: "var(--violet)", color: "var(--on-primary)", border: "none", borderRadius: "8px", fontWeight: "700", fontSize: "12px", cursor: "pointer" }}
                                                            >
                                                                Accept ₹{bk.requoted_amount}
                                                            </button>
                                                            <button
                                                                onClick={() => handleRespondToRequote(bk, false)}
                                                                style={{ padding: "6px 12px", background: "var(--surface)", color: "var(--danger)", border: "1px solid var(--danger-border)", borderRadius: "8px", fontWeight: "700", fontSize: "12px", cursor: "pointer" }}
                                                            >
                                                                Decline & cancel
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                                            <div style={{ textAlign: "right" }}>
                                                <strong style={{ fontSize: "18px", color: "var(--text)" }}>
                                                    ₹{bk.total_amount}
                                                </strong>
                                                <div style={{ marginTop: "4px", display: "flex", gap: "6px", justifyContent: "flex-end" }}>
                                                    <span style={{
                                                        padding: "4px 10px",
                                                        borderRadius: "20px",
                                                        fontSize: "11px",
                                                        fontWeight: "700",
                                                        textTransform: "uppercase",
                                                        background:
                                                            isPending ? "var(--accent-soft)" :
                                                            isAccepted || isConfirmed ? "var(--info-bg)" :
                                                            isCompleted ? "var(--success-bg)" : "var(--danger-bg)",
                                                        color:
                                                            isPending ? "var(--text-2)" :
                                                            isAccepted || isConfirmed ? "var(--info)" :
                                                            isCompleted ? "var(--success)" : "var(--danger)"
                                                    }}>
                                                        {status === "rejected" ? "declined" : status}
                                                    </span>

                                                    {/* Member 4: Payment Status Indicator */}
                                                    {(() => {
                                                        const p = paymentsMap[bk.booking_id];
                                                        const isPaid = p && p.payment_status === "success";
                                                        const isFailed = p && p.payment_status === "failed";
                                                        const isRefunded = p && p.payment_status === "refunded";
                                                        // Nothing to pay before the provider accepts, or after a decline without payment
                                                        if (!p && (isPending || isCancelled)) return null;
                                                        return (
                                                            <span style={{
                                                                padding: "4px 10px",
                                                                borderRadius: "20px",
                                                                fontSize: "11px",
                                                                fontWeight: "700",
                                                                textTransform: "uppercase",
                                                                background: isPaid ? "var(--success-bg)" : isFailed ? "var(--danger-bg)" : "var(--surface-2)",
                                                                color: isPaid ? "var(--success)" : isFailed ? "var(--danger)" : "var(--text-2)",
                                                                border: isPaid ? "1px solid var(--success-border)" : "1px solid var(--border)"
                                                            }}>
                                                                {isPaid ? "✓ Paid" : isRefunded ? "↺ Refunded" : isFailed ? "✕ Pay Failed" : "Unpaid"}
                                                            </span>
                                                        );
                                                    })()}
                                                </div>
                                            </div>

                                            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                                                {/* Member 4: Pay Now Action */}
                                                {(() => {
                                                    const p = paymentsMap[bk.booking_id];
                                                    const isPaid = p && p.payment_status === "success";
                                                    const hasReceipt = p && ["success", "refunded"].includes(p.payment_status);
                                                    if (isAccepted && !isPaid && bk.requote_status !== "pending_customer") {
                                                        return (
                                                            <button
                                                                onClick={() => setPaymentModalBooking(bk)}
                                                                style={{
                                                                    padding: "8px 14px",
                                                                    background: "var(--primary)",
                                                                    border: "none",
                                                                    borderRadius: "8px",
                                                                    fontWeight: "700",
                                                                    fontSize: "13px",
                                                                    color: "var(--on-primary)",
                                                                    cursor: "pointer",
                                                                    boxShadow: "0 2px 6px color-mix(in srgb, var(--accent) 30%, transparent)"
                                                                }}
                                                            >
                                                                <Icon name="CreditCard" /> Pay Now
                                                            </button>
                                                        );
                                                    }
                                                    if (hasReceipt) {
                                                        return (
                                                            <button
                                                                onClick={() => navigate(`/payment/${bk.booking_id}`)}
                                                                style={{
                                                                    padding: "8px 12px",
                                                                    background: "var(--success-bg)",
                                                                    border: "1px solid var(--success-border)",
                                                                    borderRadius: "8px",
                                                                    fontWeight: "700",
                                                                    fontSize: "12px",
                                                                    color: "var(--success)",
                                                                    cursor: "pointer"
                                                                }}
                                                            >
                                                                Receipt
                                                            </button>
                                                        );
                                                    }
                                                    return null;
                                                })()}

                                                {!isCancelled && (
                                                    <button
                                                        onClick={() => openChat(bk, (bk.provider?.full_name || "Your provider"))}
                                                        style={{
                                                            position: "relative",
                                                            padding: "8px 12px",
                                                            background: "var(--surface)",
                                                            border: "1px solid var(--border)",
                                                            borderRadius: "8px",
                                                            fontWeight: "700",
                                                            fontSize: "12px",
                                                            color: "var(--text-2)",
                                                            cursor: "pointer"
                                                        }}
                                                    >
                                                        <Icon name="MessageCircle" /> Message
                                                        {unreadByBooking[bk.booking_id] > 0 && (
                                                            <span style={unreadBadgeStyle}>{unreadByBooking[bk.booking_id]}</span>
                                                        )}
                                                    </button>
                                                )}

                                                {isCompleted && (bk.review ? (
                                                    <span style={{ fontSize: "12px", fontWeight: "700", color: "var(--success)" }} title={bk.review.review_text || ""}>
                                                        You rated {bk.review.rating}★
                                                    </span>
                                                ) : (
                                                    <button
                                                        onClick={() => setReviewBooking(bk)}
                                                        style={{
                                                            padding: "8px 12px",
                                                            background: "var(--accent-soft)",
                                                            border: "1px solid var(--border)",
                                                            borderRadius: "8px",
                                                            fontWeight: "700",
                                                            fontSize: "12px",
                                                            color: "var(--text-2)",
                                                            cursor: "pointer"
                                                        }}
                                                    >
                                                        ★ Rate
                                                    </button>
                                                ))}

                                                <button
                                                    onClick={() => setSelectedBookingDetails(bk)}
                                                    style={{
                                                        padding: "8px 14px",
                                                        background: "var(--surface-2)",
                                                        border: "1px solid var(--border)",
                                                        borderRadius: "8px",
                                                        fontWeight: "600",
                                                        fontSize: "13px",
                                                        color: "var(--text-2)",
                                                        cursor: "pointer"
                                                    }}
                                                >
                                                    Details
                                                </button>

                                                {(isPending || isAccepted || isConfirmed) && (
                                                    <button
                                                        onClick={() => handleCancelBooking(bk)}
                                                        style={{
                                                            padding: "8px 14px",
                                                            background: "var(--danger-bg)",
                                                            border: "1px solid var(--danger-border)",
                                                            borderRadius: "8px",
                                                            fontWeight: "600",
                                                            fontSize: "13px",
                                                            color: "var(--danger)",
                                                            cursor: "pointer"
                                                        }}
                                                    >
                                                        Cancel
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
                </>
                )}

                {/* QUICK STATS */}
            </PageContainer>

            {/* FOOTER */}
            <footer className="dashboard-footer">
                <span>SkillNest Customer Portal · Trusted Local Services</span>
                <span>© 2026 SkillNest</span>
            </footer>
            </AppShell>

            {/* ================================
                MEMBER 3: BOOK NOW MODAL
            ================================ */}
            {bookingModalService && (
                <div style={{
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
                }}>
                    <div style={{
                        background: "var(--surface)",
                        borderRadius: "16px",
                        padding: "30px",
                        maxWidth: "500px",
                        width: "100%",
                        boxShadow: "0 20px 40px rgba(0, 0, 0, 0.2)",
                        border: "1px solid var(--border)",
                        position: "relative"
                    }}>
                        <button
                            type="button"
                            onClick={() => setBookingModalService(null)}
                            style={{
                                position: "absolute",
                                top: "18px",
                                right: "18px",
                                background: "none",
                                border: "none",
                                fontSize: "18px",
                                cursor: "pointer",
                                color: "var(--text-3)"
                            }}
                        >
                            ✕
                        </button>

                        <span style={{ fontSize: "11px", fontWeight: "700", color: "var(--accent-text)", textTransform: "uppercase" }}>
                            SCHEDULE SERVICE APPOINTMENT
                        </span>
                        <h2 style={{ margin: "4px 0 16px 0", color: "var(--text)" }}>
                            Book {bookingModalService.service_name}
                        </h2>

                        <div style={{
                            background: "var(--surface-2)",
                            padding: "14px",
                            borderRadius: "12px",
                            border: "1px solid var(--border)",
                            marginBottom: "18px"
                        }}>
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                                <span style={{ fontSize: "13px", color: "var(--text-2)" }}>Provider:</span>
                                <strong style={{ fontSize: "13px", color: "var(--text)" }}>
                                    {bookingModalService.provider?.full_name || "SkillNest Partner"}
                                </strong>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                                <span style={{ fontSize: "13px", color: "var(--text-2)" }}>Service Fee:</span>
                                <strong style={{ fontSize: "14px", color: "var(--accent-text)" }}>
                                    ₹{bookingModalService.price}
                                </strong>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between" }}>
                                <span style={{ fontSize: "13px", color: "var(--text-2)" }}>Estimated Duration:</span>
                                <span style={{ fontSize: "13px", color: "var(--text)" }}>
                                    {bookingModalService.duration_minutes || 60} minutes
                                </span>
                            </div>
                        </div>

                        {bookingError && (
                            <div style={{
                                padding: "10px 14px",
                                background: "var(--danger-bg)",
                                border: "1px solid var(--danger-border)",
                                borderRadius: "8px",
                                color: "var(--danger)",
                                fontSize: "13px",
                                marginBottom: "16px"
                            }}>
                                {bookingError}
                            </div>
                        )}

                        {bookingSuccess && (
                            <div style={{
                                padding: "10px 14px",
                                background: "var(--success-bg)",
                                border: "1px solid var(--success-border)",
                                borderRadius: "8px",
                                color: "var(--success)",
                                fontSize: "13px",
                                marginBottom: "16px",
                                fontWeight: "700"
                            }}>
                                ✓ {bookingSuccess}
                            </div>
                        )}

                        <form onSubmit={handleConfirmBooking}>
                            <div style={{ marginBottom: "14px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Appointment Date *
                                </label>
                                <input
                                    type="date"
                                    min={todayDateStr}
                                    value={bookingDate}
                                    onChange={(e) => setBookingDate(e.target.value)}
                                    required
                                    style={{
                                        width: "100%",
                                        padding: "10px 14px",
                                        borderRadius: "10px",
                                        border: "1px solid var(--border)",
                                        fontSize: "14px",
                                        outline: "none"
                                    }}
                                />
                            </div>

                            {bookingModalService?.intercity && (
                                <div style={{ marginBottom: "14px", padding: "10px 12px", background: "var(--violet-bg)", border: "1px solid var(--violet-border)", borderRadius: "10px", fontSize: "12px", color: "var(--violet)", lineHeight: 1.5 }}>
                                    <Icon name="Truck" /> <strong>Inter-city request.</strong> This provider is based outside your city
                                    {bookingModalService.travel_fee > 0 ? <> and adds a <strong>₹{bookingModalService.travel_fee}</strong> travel fee</> : ""}.
                                    They can accept, send you a revised price to approve, or decline.
                                </div>
                            )}

                            <div style={{ marginBottom: "14px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Available Time Slots *
                                </label>
                                {slotsLoading ? (
                                    <div style={{ fontSize: "13px", color: "var(--text-3)", padding: "8px 0" }}>Checking the provider's availability...</div>
                                ) : slotInfo?.closed_reason ? (
                                    <div style={{ fontSize: "13px", color: "var(--danger)", background: "var(--danger-bg)", borderRadius: "8px", padding: "10px 12px" }}>
                                        {slotInfo.closed_reason} Please choose another date.
                                    </div>
                                ) : slotInfo?.slots?.some((sl) => sl.available) ? (
                                    <>
                                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(72px, 1fr))", gap: "6px" }}>
                                            {slotInfo.slots.map((sl) => (
                                                <button
                                                    key={sl.time}
                                                    type="button"
                                                    disabled={!sl.available}
                                                    onClick={() => setBookingTime(sl.time)}
                                                    style={{
                                                        padding: "8px 0",
                                                        borderRadius: "8px",
                                                        fontSize: "13px",
                                                        fontWeight: "700",
                                                        border: bookingTime === sl.time ? "2px solid var(--accent)" : "1px solid var(--border)",
                                                        background: bookingTime === sl.time ? "var(--accent-soft)" : sl.available ? "var(--surface)" : "var(--surface-2)",
                                                        color: sl.available ? "var(--text)" : "var(--text-3)",
                                                        textDecoration: sl.available ? "none" : "line-through",
                                                        cursor: sl.available ? "pointer" : "not-allowed"
                                                    }}
                                                >
                                                    {sl.time}
                                                </button>
                                            ))}
                                        </div>
                                        <div style={{ fontSize: "11px", color: "var(--text-3)", marginTop: "6px" }}>
                                            Working hours {slotInfo.working_hours} · each visit takes about {slotInfo.duration_minutes} min · crossed-out times are taken
                                        </div>
                                    </>
                                ) : (
                                    <div style={{ fontSize: "13px", color: "var(--danger)", background: "var(--danger-bg)", borderRadius: "8px", padding: "10px 12px" }}>
                                        No free times left on this date. Please choose another date.
                                    </div>
                                )}
                            </div>

                            {/* FEATURE 1: Booking Location Selection */}
                            <div style={{
                                marginBottom: "20px",
                                padding: "14px",
                                background: "var(--surface-2)",
                                border: "1px solid var(--border)",
                                borderRadius: "12px"
                            }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", flexWrap: "wrap", gap: "6px" }}>
                                    <label style={{ fontSize: "12px", fontWeight: "700", color: "var(--text-2)", textTransform: "uppercase" }}>
                                        <Icon name="MapPin" /> Service Delivery Location
                                    </label>
                                    <span style={{ fontSize: "11px", color: "var(--text-3)", background: "var(--accent-soft)", padding: "2px 8px", borderRadius: "10px" }} title="Provider Coverage">
                                        Coverage: {bookingModalService.service_areas_text || bookingModalService.location || "Local Service Area"}
                                    </span>
                                </div>

                                <div style={{ display: "flex", gap: "16px", marginBottom: "12px", flexWrap: "wrap" }}>
                                    <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", cursor: "pointer", fontWeight: "600", color: "var(--text)" }}>
                                        <input
                                            type="radio"
                                            name="bookingLocType"
                                            checked={bookingUseProfileLocation}
                                            onChange={() => setBookingUseProfileLocation(true)}
                                            style={{ accentColor: "var(--accent)" }}
                                        />
                                        Profile Location ({user?.city || selectedLocationCity || "Saved Profile"})
                                    </label>
                                    <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", cursor: "pointer", fontWeight: "600", color: "var(--text)" }}>
                                        <input
                                            type="radio"
                                            name="bookingLocType"
                                            checked={!bookingUseProfileLocation}
                                            onChange={() => setBookingUseProfileLocation(false)}
                                            style={{ accentColor: "var(--accent)" }}
                                        />
                                        Deliver to Another City / Address
                                    </label>
                                </div>

                                {bookingUseProfileLocation ? (
                                    <div>
                                        <div style={{ fontSize: "12px", color: "var(--text-2)", marginBottom: "8px" }}>
                                            <strong>Delivering to:</strong> {(() => {
                                                const dCity = user?.city || user?.location?.city || selectedLocationCity || extractCityFromAddress(bookingAddress) || (bookingModalService?.location || "");
                                                return dCity ? `${dCity}${user?.state ? `, ${user.state}` : ''}` : "Local Delivery Area";
                                            })()}
                                        </div>
                                        <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                            Street Address / Apartment *
                                        </label>
                                        <textarea
                                            rows="2"
                                            value={bookingAddress}
                                            onChange={(e) => setBookingAddress(e.target.value)}
                                            placeholder="Enter your flat/house no, street, landmark..."
                                            required
                                            style={{
                                                width: "100%",
                                                padding: "8px 12px",
                                                borderRadius: "8px",
                                                border: "1px solid var(--border)",
                                                fontSize: "13px",
                                                outline: "none",
                                                background: "var(--surface)"
                                            }}
                                        />
                                    </div>
                                ) : (
                                    <div>
                                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                                            <div>
                                                <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                                    Delivery City *
                                                </label>
                                                <input
                                                    type="text"
                                                    required
                                                    placeholder="e.g. Kottayam, Bengaluru"
                                                    value={bookingCity}
                                                    onChange={(e) => setBookingCity(e.target.value)}
                                                    style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px", background: "var(--surface)" }}
                                                />
                                            </div>
                                            <div>
                                                <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                                    State
                                                </label>
                                                <input
                                                    type="text"
                                                    placeholder="e.g. Kerala, Karnataka"
                                                    value={bookingState}
                                                    onChange={(e) => setBookingState(e.target.value)}
                                                    style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px", background: "var(--surface)" }}
                                                />
                                            </div>
                                        </div>
                                        <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "10px", marginBottom: "10px" }}>
                                            <div>
                                                <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                                    PIN Code
                                                </label>
                                                <input
                                                    type="text"
                                                    placeholder="e.g. 686001"
                                                    value={bookingPincode}
                                                    onChange={(e) => setBookingPincode(e.target.value)}
                                                    style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px", background: "var(--surface)" }}
                                                />
                                            </div>
                                            <div>
                                                <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                                    Street Address *
                                                </label>
                                                <input
                                                    type="text"
                                                    required
                                                    placeholder="e.g. Flat 3A, Baker Junction"
                                                    value={bookingAddress}
                                                    onChange={(e) => setBookingAddress(e.target.value)}
                                                    style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px", background: "var(--surface)" }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div style={{ display: "flex", gap: "12px" }}>
                                <button
                                    type="button"
                                    onClick={() => setBookingModalService(null)}
                                    style={{
                                        flex: 1,
                                        padding: "12px",
                                        borderRadius: "10px",
                                        border: "1px solid var(--border)",
                                        background: "var(--surface)",
                                        color: "var(--text-2)",
                                        fontWeight: "700",
                                        cursor: "pointer"
                                    }}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={bookingSubmitting}
                                    style={{
                                        flex: 2,
                                        padding: "12px",
                                        borderRadius: "10px",
                                        border: "none",
                                        background: "var(--primary)",
                                        color: "var(--on-primary)",
                                        fontWeight: "700",
                                        cursor: bookingSubmitting ? "not-allowed" : "pointer"
                                    }}
                                >
                                    {bookingSubmitting ? "Confirming..." : `Confirm Booking (₹${bookingModalService.price})`}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ================================
                BOOKING DETAILS MODAL
            ================================ */}
            {selectedBookingDetails && (
                <div style={{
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
                }}>
                    <div style={{
                        background: "var(--surface)",
                        borderRadius: "16px",
                        padding: "28px",
                        maxWidth: "480px",
                        width: "100%",
                        boxShadow: "0 20px 40px rgba(0, 0, 0, 0.2)",
                        border: "1px solid var(--border)",
                        position: "relative"
                    }}>
                        <button
                            type="button"
                            onClick={() => setSelectedBookingDetails(null)}
                            style={{
                                position: "absolute",
                                top: "18px",
                                right: "18px",
                                background: "none",
                                border: "none",
                                fontSize: "18px",
                                cursor: "pointer",
                                color: "var(--text-3)"
                            }}
                        >
                            ✕
                        </button>

                        <span style={{ fontSize: "11px", fontWeight: "700", color: "var(--accent-text)", textTransform: "uppercase" }}>
                            BOOKING DETAILS & RECEIPT
                        </span>
                        <h2 style={{ margin: "4px 0 16px 0", color: "var(--text)" }}>
                            {selectedBookingDetails.services?.service_name}
                        </h2>

                        <div style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "14px" }}>
                            <div>
                                <span style={{ color: "var(--text-3)" }}>Booking ID:</span>
                                <div style={{ fontFamily: "monospace", color: "var(--text)", fontWeight: "700" }}>
                                    {selectedBookingDetails.booking_id}
                                </div>
                            </div>

                            <div>
                                <span style={{ color: "var(--text-3)" }}>Status:</span>
                                <div style={{ fontWeight: "700", textTransform: "uppercase", color: "var(--accent-text)" }}>
                                    {selectedBookingDetails.status}
                                </div>
                            </div>

                            <div>
                                <span style={{ color: "var(--text-3)" }}>Provider:</span>
                                <div style={{ fontWeight: "700", color: "var(--text)" }}>
                                    {selectedBookingDetails.provider?.full_name || "SkillNest Partner"}
                                </div>
                            </div>

                            <div>
                                <span style={{ color: "var(--text-3)" }}>Appointment Schedule:</span>
                                <div style={{ fontWeight: "700", color: "var(--text)" }}>
                                    <Icon name="Calendar" /> {selectedBookingDetails.booking_date} at {selectedBookingDetails.booking_time}
                                </div>
                            </div>

                            <div>
                                <span style={{ color: "var(--text-3)" }}>Service Address:</span>
                                <div style={{ color: "var(--text)" }}>
                                    {selectedBookingDetails.address}
                                </div>
                            </div>

                            <div style={{ borderTop: "1px solid var(--border)", paddingTop: "12px", display: "flex", justifyContent: "space-between" }}>
                                <span style={{ fontWeight: "700", color: "var(--text)" }}>Total Amount:</span>
                                <strong style={{ fontSize: "18px", color: "var(--accent-text)" }}>
                                    ₹{selectedBookingDetails.total_amount}
                                </strong>
                            </div>
                        </div>

                        <button
                            onClick={() => setSelectedBookingDetails(null)}
                            style={{
                                width: "100%",
                                marginTop: "20px",
                                padding: "12px",
                                background: "var(--primary)",
                                color: "var(--on-primary)",
                                border: "none",
                                borderRadius: "10px",
                                fontWeight: "700",
                                cursor: "pointer"
                            }}
                        >
                            Close Details
                        </button>
                    </div>
                </div>
            )}


            {/* Review a completed booking */}
            {reviewBooking && (
                <ReviewModal
                    booking={reviewBooking}
                    token={token}
                    onClose={() => setReviewBooking(null)}
                    onSubmitted={() => {
                        fetchCustomerBookings();
                        fetchServices();
                    }}
                />
            )}

            {/* Payment Modal */}
            {paymentModalBooking && (
                <PaymentModal
                    booking={paymentModalBooking}
                    onClose={() => setPaymentModalBooking(null)}
                    onPaymentSuccess={() => {
                        fetchCustomerBookings();
                        fetchCustomerPayments();
                        window.dispatchEvent(new CustomEvent("skillnest_refresh_notifications"));
                    }}
                />
            )}

            {/* Feature 4: Provider Portfolio Modal */}
            <ProviderPortfolioModal
                isOpen={portfolioModalOpen}
                onClose={() => setPortfolioModalOpen(false)}
                providerId={selectedPortfolioProviderId}
                providerName={selectedPortfolioProviderName}
            />

            {/* Feature 5: Post Custom Service Request Modal */}
            <CustomServiceRequestModal
                isOpen={showCustomRequestModal}
                onClose={() => setShowCustomRequestModal(false)}
                categories={categories}
                onRequestCreated={() => {
                    fetchMyCustomRequests();
                    setRequestNotice("✓ Custom requirement posted successfully! Providers can now submit quotes.");
                    setTimeout(() => setRequestNotice(""), 6000);
                }}
            />

            {/* FEATURE 1: Location Discovery Modal */}
            {showLocationModal && (
                <div style={{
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
                }}>
                    <div style={{
                        background: "var(--surface)",
                        borderRadius: "16px",
                        padding: "28px",
                        maxWidth: "460px",
                        width: "100%",
                        boxShadow: "0 20px 40px rgba(0, 0, 0, 0.2)",
                        border: "1px solid var(--border)",
                        position: "relative"
                    }}>
                        <button
                            type="button"
                            onClick={() => setShowLocationModal(false)}
                            style={{
                                position: "absolute",
                                top: "18px",
                                right: "18px",
                                background: "none",
                                border: "none",
                                fontSize: "18px",
                                cursor: "pointer",
                                color: "var(--text-3)"
                            }}
                        >
                            ✕
                        </button>

                        <span style={{ fontSize: "11px", fontWeight: "700", color: "var(--accent-text)", textTransform: "uppercase" }}>
                            SERVICE DELIVERY AREA
                        </span>
                        <h2 style={{ margin: "4px 0 8px 0", color: "var(--text)" }}>
                            Select Service Location
                        </h2>
                        <p style={{ margin: "0 0 18px 0", fontSize: "13px", color: "var(--text-3)" }}>
                            Choose your delivery city to discover providers who serve your exact area.
                        </p>

                        <div style={{ marginBottom: "16px" }}>
                            <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "8px" }}>
                                Popular Cities
                            </label>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                                {["Kottayam", "Bengaluru", "Hyderabad", "Kochi", "Mumbai", "Chennai"].map((city) => (
                                    <button
                                        key={city}
                                        type="button"
                                        onClick={() => {
                                            setSelectedLocationCity(city);
                                            localStorage.setItem("skillnest_customer_city", city);
                                            setShowLocationModal(false);
                                        }}
                                        style={{
                                            padding: "6px 14px",
                                            borderRadius: "16px",
                                            border: (selectedLocationCity || "").toLowerCase() === city.toLowerCase()
                                                ? "2px solid var(--accent-text)"
                                                : "1px solid var(--text-3)",
                                            background: (selectedLocationCity || "").toLowerCase() === city.toLowerCase()
                                                ? "var(--surface-2)"
                                                : "var(--surface)",
                                            color: "var(--text)",
                                            fontSize: "13px",
                                            fontWeight: "600",
                                            cursor: "pointer"
                                        }}
                                    >
                                        <Icon name="MapPin" /> {city}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div style={{ marginBottom: "20px" }}>
                            <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                Or Enter Custom City / PIN
                            </label>
                            <div style={{ display: "flex", gap: "8px" }}>
                                <input
                                    type="text"
                                    placeholder="Type city name (e.g. Changanassery)..."
                                    value={tempCityInput}
                                    onChange={(e) => setTempCityInput(e.target.value)}
                                    style={{
                                        flex: 1,
                                        padding: "10px 14px",
                                        borderRadius: "10px",
                                        border: "1px solid var(--border)",
                                        fontSize: "14px",
                                        outline: "none"
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (tempCityInput.trim()) {
                                            setSelectedLocationCity(tempCityInput.trim());
                                            localStorage.setItem("skillnest_customer_city", tempCityInput.trim());
                                            setShowLocationModal(false);
                                        }
                                    }}
                                    style={{
                                        padding: "10px 18px",
                                        background: "var(--primary)",
                                        border: "none",
                                        borderRadius: "10px",
                                        color: "var(--on-primary)",
                                        fontWeight: "700",
                                        fontSize: "13px",
                                        cursor: "pointer"
                                    }}
                                >
                                    Apply
                                </button>
                            </div>
                        </div>

                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "14px", borderTop: "1px solid var(--border)" }}>
                            {user?.city ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedLocationCity(user.city);
                                        localStorage.setItem("skillnest_customer_city", user.city);
                                        setShowLocationModal(false);
                                    }}
                                    style={{
                                        background: "none",
                                        border: "none",
                                        color: "var(--accent-text)",
                                        fontSize: "13px",
                                        fontWeight: "700",
                                        cursor: "pointer",
                                        textDecoration: "underline"
                                    }}
                                >
                                    Use Profile Location ({user.city})
                                </button>
                            ) : <div></div>}

                            <button
                                type="button"
                                onClick={() => {
                                    setSelectedLocationCity("");
                                    localStorage.removeItem("skillnest_customer_city");
                                    setShowLocationModal(false);
                                }}
                                type="button"
                                className="sn-clear-chip"
                            >
                                Show all
                                <span className="sn-clear-chip-x" aria-hidden="true">✕</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default CustomerDashboard;