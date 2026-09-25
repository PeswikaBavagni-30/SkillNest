import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import NotificationBell from "../components/NotificationBell";
import ModeSwitcher from "../components/ModeSwitcher";
import VerificationModal from "../components/VerificationModal";
import BookingChatModal from "../components/BookingChatModal";
import EarningsPanel from "../components/EarningsPanel";
import AvailabilityPanel from "../components/AvailabilityPanel";
import TravelPreferencesCard from "../components/TravelPreferencesCard";
import AppHeader, { ProfileChip } from "../components/layout/AppHeader";
import StatCard, { StatGrid } from "../components/ui/StatCard";
import { API_BASE_URL } from "../config";
import "./Dashboard.css";
import Icon from "../components/ui/Icon";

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
    return "Wrench";
};

function ProviderDashboard() {
    const navigate = useNavigate();
    const { user, token, updateUser, logoutUser } = useAuth();

    // Active Sidebar Tab: "dashboard" | "services" | "bookings"
    const [activeTab, setActiveTab] = useState("dashboard");

    // Profile state
    const [showProfileModal, setShowProfileModal] = useState(false);
    const [profileName, setProfileName] = useState(user?.name || "");
    const [profilePhone, setProfilePhone] = useState(user?.phone || "");
    const [profileAddress, setProfileAddress] = useState(user?.address || "");
    const [profileCity, setProfileCity] = useState(user?.city || user?.location?.city || "");
    const [profileState, setProfileState] = useState(user?.state || user?.location?.state || "");
    const [profilePincode, setProfilePincode] = useState(user?.pincode || user?.location?.pincode || "");
    const [profileCountry, setProfileCountry] = useState(user?.country || user?.location?.country || "India");
    const [profileLoading, setProfileLoading] = useState(false);
    const [profileError, setProfileError] = useState("");
    const [profileSuccess, setProfileSuccess] = useState("");

    // Feature 1: Provider Service Areas State
    const [serviceAreas, setServiceAreas] = useState([]);
    const [serviceAreasLoading, setServiceAreasLoading] = useState(false);
    const [newAreaCity, setNewAreaCity] = useState("");
    const [newAreaState, setNewAreaState] = useState("");
    const [newAreaPincode, setNewAreaPincode] = useState("");
    const [newAreaLocality, setNewAreaLocality] = useState("");
    const [areaActionLoading, setAreaActionLoading] = useState(false);
    const [areaActionError, setAreaActionError] = useState("");
    const [areaActionSuccess, setAreaActionSuccess] = useState("");

    // Member 2: Categories and Services State
    const [categories, setCategories] = useState([]);
    const [myServices, setMyServices] = useState([]);
    const [servicesLoading, setServicesLoading] = useState(true);

    // Add Service Modal State
    const [showAddServiceModal, setShowAddServiceModal] = useState(false);
    const [newServiceName, setNewServiceName] = useState("");
    const [newServiceCategory, setNewServiceCategory] = useState("");
    const [newServicePrice, setNewServicePrice] = useState("");
    const [newServiceDuration, setNewServiceDuration] = useState("60");
    const [newServiceLocation, setNewServiceLocation] = useState(user?.address || "Bengaluru");
    const [newServiceImage, setNewServiceImage] = useState("");
    const [newServiceDescription, setNewServiceDescription] = useState("");
    const [serviceActionLoading, setServiceActionLoading] = useState(false);
    const [serviceActionError, setServiceActionError] = useState("");
    const [serviceActionSuccess, setServiceActionSuccess] = useState("");

    // Edit Service Modal State
    const [editingService, setEditingService] = useState(null);

    // Member 3: Provider Bookings State
    const [bookings, setBookings] = useState([]);
    const [bookingsLoading, setBookingsLoading] = useState(true);
    const [bookingFilterTab, setBookingFilterTab] = useState("all");
    const [selectedBookingDetails, setSelectedBookingDetails] = useState(null);

    // Member 4: Payments State
    const [paymentsMap, setPaymentsMap] = useState({});

    // Feature 2: Verification Modal State
    const [showVerificationModal, setShowVerificationModal] = useState(false);

    // Feature 3: Service Image Upload State
    const [serviceImageUploading, setServiceImageUploading] = useState(false);
    const [serviceImagePreview, setServiceImagePreview] = useState("");

    // Feature 4: Portfolio State
    const [portfolio, setPortfolio] = useState([]);
    const [portfolioLoading, setPortfolioLoading] = useState(false);
    const [showAddPortfolioModal, setShowAddPortfolioModal] = useState(false);
    const [portfolioFile, setPortfolioFile] = useState(null);
    const [portfolioPreview, setPortfolioPreview] = useState("");
    const [portfolioCaption, setPortfolioCaption] = useState("");
    const [portfolioIsPrimary, setPortfolioIsPrimary] = useState(false);
    const [portfolioActionLoading, setPortfolioActionLoading] = useState(false);

    // Feature 5: Custom Requests State
    const [openRequests, setOpenRequests] = useState([]);
    const [openRequestsLoading, setOpenRequestsLoading] = useState(false);
    const [activeQuoteRequestId, setActiveQuoteRequestId] = useState(null);
    const [quoteAmount, setQuoteAmount] = useState("");
    const [quoteMessage, setQuoteMessage] = useState("");
    const [quoteDays, setQuoteDays] = useState("3");
    const [quoteSubmitting, setQuoteSubmitting] = useState(false);
    const [quoteSuccessMsg, setQuoteSuccessMsg] = useState("");

    // Booking messages
    const [chatBooking, setChatBooking] = useState(null);
    const [unreadByBooking, setUnreadByBooking] = useState({});

    // Inter-city requote form (one booking at a time)
    const [requoteBookingId, setRequoteBookingId] = useState(null);
    const [requoteAmount, setRequoteAmount] = useState("");
    const [requoteNote, setRequoteNote] = useState("");
    const [requoteSubmitting, setRequoteSubmitting] = useState(false);

    // Initial Load
    useEffect(() => {
        fetchCategories();
        if (user?.id) {
            fetchMyServices();
            fetchPortfolio();
        }
        if (token) {
            fetchProviderBookings();
            fetchProviderPayments();
            fetchOpenRequests();
            fetchServiceAreas();
            fetchUnreadMessages();
        }
    }, [user?.id, token]);

    const fetchUnreadMessages = async () => {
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

    const openRequoteForm = (bk) => {
        setRequoteBookingId(bk.booking_id);
        setRequoteAmount(String(bk.total_amount));
        setRequoteNote("");
    };

    const handleSendRequote = async (bookingId) => {
        if (!(Number(requoteAmount) > 0)) {
            alert("Enter a valid new price.");
            return;
        }
        setRequoteSubmitting(true);
        try {
            const res = await fetch(`${API_BASE_URL}/api/bookings/${bookingId}/requote`, {
                method: "PUT",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ amount: Number(requoteAmount), note: requoteNote })
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.message || "Could not send the new price.");
            setRequoteBookingId(null);
            fetchProviderBookings();
        } catch (err) {
            alert(err.message);
        } finally {
            setRequoteSubmitting(false);
        }
    };

    // Stable so the chat modal's polling effect doesn't restart every render
    const markChatRead = useCallback((id) => {
        setUnreadByBooking((prev) => (prev[id] ? { ...prev, [id]: 0 } : prev));
    }, []);

    const fetchCategories = async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/categories`);
            const data = await res.json();
            if (data.success && data.categories?.length > 0) {
                setCategories(data.categories);
                setNewServiceCategory(data.categories[0].category_id);
            }
        } catch (err) {
            console.error("Error loading categories:", err);
        }
    };

    const fetchMyServices = async () => {
        setServicesLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/api/services?provider_id=${user?.id}`);
            const data = await res.json();
            if (data.success) {
                setMyServices(data.services || []);
            }
        } catch (err) {
            console.error("Error loading provider services:", err);
        } finally {
            setServicesLoading(false);
        }
    };

    const fetchProviderBookings = async () => {
        if (!token) return;
        setBookingsLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/api/bookings/provider`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });
            const data = await res.json();
            if (data.success) {
                setBookings(data.bookings || []);
            }
        } catch (err) {
            console.error("Error loading provider bookings:", err);
        } finally {
            setBookingsLoading(false);
        }
    };

    const fetchProviderPayments = async () => {
        if (!token) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/payments`, {
                headers: { Authorization: `Bearer ${token}` }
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
            console.error("Error loading provider payments:", err);
        }
    };

    // Upload service or portfolio image file
    const handleUploadImageFile = async (file) => {
        if (!file) return null;
        if (file.size > 5 * 1024 * 1024) {
            alert("File is too large. Maximum size is 5MB.");
            return null;
        }
        const validTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/jpg"];
        if (!validTypes.includes(file.type)) {
            alert("Only JPEG, PNG, WEBP, and GIF images are allowed.");
            return null;
        }

        const formData = new FormData();
        formData.append("image", file);

        const res = await fetch(`${API_BASE_URL}/api/services/upload-image`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`
            },
            body: formData
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            throw new Error(data.message || "Failed to upload image.");
        }
        return data.imageUrl;
    };

    // Feature 4: Portfolio Fetch and Actions
    const fetchPortfolio = async () => {
        if (!user?.id) return;
        setPortfolioLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/api/portfolio/${user.id}`);
            const data = await res.json();
            if (data.success) {
                setPortfolio(data.portfolio || []);
            }
        } catch (err) {
            console.error("Error loading portfolio:", err);
        } finally {
            setPortfolioLoading(false);
        }
    };

    const handleAddPortfolioItem = async (e) => {
        e.preventDefault();
        if (!portfolioFile) {
            alert("Please select a photo of your work to upload.");
            return;
        }
        setPortfolioActionLoading(true);
        try {
            const formData = new FormData();
            formData.append("image", portfolioFile);
            formData.append("caption", portfolioCaption);
            formData.append("is_primary", portfolioIsPrimary);

            const res = await fetch(`${API_BASE_URL}/api/portfolio`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${token}`
                },
                body: formData
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.message || "Failed to add portfolio item.");
            }
            setShowAddPortfolioModal(false);
            setPortfolioFile(null);
            setPortfolioPreview("");
            setPortfolioCaption("");
            setPortfolioIsPrimary(false);
            fetchPortfolio();
        } catch (err) {
            alert(err.message || "Portfolio upload failed.");
        } finally {
            setPortfolioActionLoading(false);
        }
    };

    const handleSetPrimaryPortfolio = async (id) => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/portfolio/${id}/primary`, {
                method: "PUT",
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                fetchPortfolio();
            }
        } catch (err) {
            console.error("Set primary error:", err);
        }
    };

    const handleDeletePortfolio = async (id) => {
        if (!window.confirm("Are you sure you want to remove this work image from your portfolio?")) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/portfolio/${id}`, {
                method: "DELETE",
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                fetchPortfolio();
            }
        } catch (err) {
            console.error("Delete portfolio error:", err);
        }
    };

    // Feature 5: Custom Requests Fetch & Quote Submission
    const fetchOpenRequests = async () => {
        setOpenRequestsLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/api/service-requests?status=OPEN`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                setOpenRequests(data.requests || []);
            }
        } catch (err) {
            console.error("Error loading open requests:", err);
        } finally {
            setOpenRequestsLoading(false);
        }
    };

    const handleSubmitQuote = async (requestId) => {
        if (!quoteAmount || Number(quoteAmount) <= 0) {
            alert("Please enter a valid positive quote amount in ₹.");
            return;
        }
        setQuoteSubmitting(true);
        setQuoteSuccessMsg("");
        try {
            const res = await fetch(`${API_BASE_URL}/api/service-requests/${requestId}/responses`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    quote_amount: Number(quoteAmount),
                    message: quoteMessage,
                    estimated_days: Number(quoteDays) || 3
                })
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.message || "Failed to submit quote.");
            }
            setQuoteSuccessMsg("✓ Quote proposal submitted! The customer will be notified.");
            setActiveQuoteRequestId(null);
            setQuoteAmount("");
            setQuoteMessage("");
            fetchOpenRequests();
            setTimeout(() => setQuoteSuccessMsg(""), 4000);
        } catch (err) {
            alert(err.message || "Failed to submit quote.");
        } finally {
            setQuoteSubmitting(false);
        }
    };

    // Feature 1: Location & Service Areas Handlers
    const fetchServiceAreas = async () => {
        if (!token) return;
        setServiceAreasLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/api/location/service-areas`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                setServiceAreas(data.service_areas || []);
            }
        } catch (err) {
            console.error("Error loading service areas:", err);
        } finally {
            setServiceAreasLoading(false);
        }
    };

    const handleAddServiceArea = async (e) => {
        e.preventDefault();
        if (!newAreaCity.trim()) {
            setAreaActionError("Please enter a city name.");
            return;
        }
        setAreaActionLoading(true);
        setAreaActionError("");
        setAreaActionSuccess("");
        try {
            const res = await fetch(`${API_BASE_URL}/api/location/service-areas`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    city: newAreaCity.trim(),
                    state: newAreaState.trim(),
                    pincode: newAreaPincode.trim(),
                    area: newAreaLocality.trim()
                })
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.message || "Failed to add service area.");
            }
            setAreaActionSuccess(`✓ Added "${newAreaCity.trim()}" to your active service coverage!`);
            setNewAreaCity("");
            setNewAreaState("");
            setNewAreaPincode("");
            setNewAreaLocality("");
            fetchServiceAreas();
            setTimeout(() => setAreaActionSuccess(""), 4000);
        } catch (err) {
            setAreaActionError(err.message || "Error adding service area.");
        } finally {
            setAreaActionLoading(false);
        }
    };

    const handleRemoveServiceArea = async (areaId) => {
        if (!window.confirm("Remove this service area from your active coverage?")) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/location/service-areas/${areaId}`, {
                method: "DELETE",
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            if (data.success) {
                fetchServiceAreas();
            } else {
                alert(data.message || "Failed to remove service area.");
            }
        } catch (err) {
            console.error("Error removing service area:", err);
        }
    };

    const handleLogout = () => {
        logoutUser();
        navigate("/login");
    };

    const handleSaveProfile = async (e) => {
        e.preventDefault();
        setProfileError("");
        setProfileSuccess("");
        setProfileLoading(true);

        try {
            const response = await fetch(`${API_BASE_URL}/api/users/profile`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    userId: user?.id,
                    name: profileName,
                    phone: profilePhone,
                    address: profileAddress,
                    city: profileCity.trim(),
                    state: profileState.trim(),
                    pincode: profilePincode.trim(),
                    country: profileCountry.trim()
                })
            });

            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data.message || "Failed to update provider profile.");
            }

            updateUser(data.user);
            fetchServiceAreas();
            setProfileSuccess("Provider profile updated successfully!");
            setTimeout(() => {
                setShowProfileModal(false);
                setProfileSuccess("");
            }, 1200);
        } catch (err) {
            setProfileError(err.message || "An unexpected error occurred.");
        } finally {
            setProfileLoading(false);
        }
    };

    // Add New Service
    const handleAddService = async (e) => {
        e.preventDefault();
        setServiceActionError("");
        setServiceActionSuccess("");
        setServiceActionLoading(true);

        try {
            const response = await fetch(`${API_BASE_URL}/api/services`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    service_name: newServiceName,
                    category_id: newServiceCategory,
                    price: Number(newServicePrice),
                    duration_minutes: Number(newServiceDuration),
                    location: newServiceLocation,
                    image_url: newServiceImage || "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=800&q=80",
                    description: newServiceDescription
                })
            });

            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data.message || "Failed to create service.");
            }

            setServiceActionSuccess("Service added successfully!");
            fetchMyServices();

            setTimeout(() => {
                setShowAddServiceModal(false);
                setNewServiceName("");
                setNewServicePrice("");
                setNewServiceDescription("");
                setServiceActionSuccess("");
            }, 1200);
        } catch (err) {
            setServiceActionError(err.message || "Error adding service.");
        } finally {
            setServiceActionLoading(false);
        }
    };

    // Update Service
    const handleUpdateService = async (e) => {
        e.preventDefault();
        setServiceActionError("");
        setServiceActionSuccess("");
        setServiceActionLoading(true);

        try {
            const response = await fetch(`${API_BASE_URL}/api/services/${editingService.service_id}`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    service_name: editingService.service_name,
                    category_id: editingService.category_id,
                    price: Number(editingService.price),
                    duration_minutes: Number(editingService.duration_minutes),
                    location: editingService.location,
                    availability: editingService.availability,
                    image_url: editingService.image_url,
                    description: editingService.description
                })
            });

            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data.message || "Failed to update service.");
            }

            setServiceActionSuccess("Service updated successfully!");
            fetchMyServices();

            setTimeout(() => {
                setEditingService(null);
                setServiceActionSuccess("");
            }, 1200);
        } catch (err) {
            setServiceActionError(err.message || "Error updating service.");
        } finally {
            setServiceActionLoading(false);
        }
    };

    // Delete Service
    const handleDeleteService = async (serviceId) => {
        if (!window.confirm("Are you sure you want to permanently delete this service?")) return;

        try {
            const response = await fetch(`${API_BASE_URL}/api/services/${serviceId}`, {
                method: "DELETE",
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            const data = await response.json();
            if (data.success) {
                fetchMyServices();
            } else {
                alert(data.message || "Failed to delete service.");
            }
        } catch (err) {
            console.error("Delete service error:", err);
            alert("Error deleting service.");
        }
    };

    // Update Booking Status (Accept, Complete, Cancel)
    const handleUpdateBookingStatus = async (bookingId, newStatus) => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/bookings/${bookingId}/status`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ status: newStatus })
            });

            const data = await response.json();
            if (data.success) {
                fetchProviderBookings();
            } else {
                alert(data.message || "Failed to update booking status.");
            }
        } catch (err) {
            console.error("Booking status update error:", err);
            alert("Error updating booking status.");
        }
    };

    // Filter provider bookings
    const filteredBookings = bookings.filter((b) => {
        if (bookingFilterTab === "all") return true;
        return (b.status || "").toLowerCase() === bookingFilterTab.toLowerCase();
    });

    // KPI Calculations
    const completedBookings = bookings.filter((b) => (b.status || "").toLowerCase() === "completed");
    const totalEarnings = bookings
        .filter((b) => (b.status || "").toLowerCase() !== "cancelled" && paymentsMap[b.booking_id]?.payment_status === "success")
        .reduce((sum, b) => sum + (Number(paymentsMap[b.booking_id].amount) || Number(b.total_amount) || 0), 0);
    const ratedServices = myServices.filter((s) => s.review_count > 0);
    const totalReviews = ratedServices.reduce((sum, s) => sum + s.review_count, 0);
    const overallRating = totalReviews
        ? (ratedServices.reduce((sum, s) => sum + s.avg_rating * s.review_count, 0) / totalReviews).toFixed(1)
        : null;
    const totalUnread = Object.values(unreadByBooking).reduce((sum, n) => sum + n, 0);
    const activeBookingsCount = bookings.filter((b) => {
        const s = (b.status || "").toLowerCase();
        return s === "pending" || s === "accepted";
    }).length;

    return (
        <div className="provider-dashboard">

            <AppHeader homeTo="/provider-dashboard" label="Provider">
                <ModeSwitcher />
                <NotificationBell />

                {/* Feature 2: Provider KYC Verification Trigger - Only show if not verified */}
                {!user?.is_verified && (
                    <button
                        onClick={() => setShowVerificationModal(true)}
                        className="sn-btn sn-btn-accent"
                        title="Click to check or update KYC Identity Verification"
                    >
                        <Icon name="ShieldCheck" /> Verify Identity (KYC)
                    </button>
                )}

                <ProfileChip
                    name={user?.name || "Provider"}
                    subtitle={user?.isProfileBuilt ? "Verified Pro" : "Build Profile"}
                    fallbackInitial="P"
                    onClick={() => setShowProfileModal(true)}
                    title="Click to view or edit your profile"
                />
                <button onClick={handleLogout} className="sn-btn sn-btn-secondary">
                    Sign out
                </button>
            </AppHeader>

            {/* MAIN LAYOUT */}
            <div className="provider-layout">

                {/* SIDEBAR */}
                <aside className="provider-sidebar">
                    <div className="provider-sidebar-menu">
                        <div className="sidebar-label">PROVIDER MENU</div>

                        <button
                            onClick={() => setActiveTab("dashboard")}
                            className={`sidebar-item ${activeTab === "dashboard" ? "active" : ""}`}
                            style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                        >
                            <span><Icon name="House" /></span>
                            Dashboard Overview
                        </button>

                        <button
                            onClick={() => setActiveTab("services")}
                            className={`sidebar-item ${activeTab === "services" ? "active" : ""}`}
                            style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                        >
                            <span><Icon name="Wrench" /></span>
                            My Services
                            <span className="sidebar-count">{myServices.length}</span>
                        </button>

                        <button
                            onClick={() => setActiveTab("bookings")}
                            className={`sidebar-item ${activeTab === "bookings" ? "active" : ""}`}
                            style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                        >
                            <span><Icon name="Calendar" /></span>
                            Customer Bookings
                            {activeBookingsCount > 0 && (
                                <span className="sidebar-count" style={{ background: "var(--primary)", color: "var(--on-primary)" }}>
                                    {activeBookingsCount}
                                </span>
                            )}
                            {totalUnread > 0 && (
                                <span className="sidebar-count" style={{ background: "var(--danger)", color: "var(--on-primary)" }} title="Unread messages">
                                    <Icon name="MessageCircle" /> {totalUnread}
                                </span>
                            )}
                        </button>

                        {/* Feature 4: Portfolio Tab */}
                        <button
                            onClick={() => setActiveTab("earnings")}
                            className={`sidebar-item ${activeTab === "earnings" ? "active" : ""}`}
                            style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                        >
                            <span><Icon name="Wallet" /></span>
                            Earnings
                        </button>

                        <button
                            onClick={() => setActiveTab("availability")}
                            className={`sidebar-item ${activeTab === "availability" ? "active" : ""}`}
                            style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                        >
                            <span><Icon name="CalendarDays" /></span>
                            Availability
                        </button>

                        <button
                            onClick={() => setActiveTab("portfolio")}
                            className={`sidebar-item ${activeTab === "portfolio" ? "active" : ""}`}
                            style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                        >
                            <span><Icon name="Palette" /></span>
                            Work Portfolio
                            <span className="sidebar-count">{portfolio.length}</span>
                        </button>

                        {/* Feature 5: Custom Service Requests Tab */}
                        <button
                            onClick={() => setActiveTab("custom-requests")}
                            className={`sidebar-item ${activeTab === "custom-requests" ? "active" : ""}`}
                            style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                        >
                            <span><Icon name="Megaphone" /></span>
                            Custom Requests
                            {openRequests.length > 0 && (
                                <span className="sidebar-count" style={{ background: "var(--primary)", color: "var(--on-primary)" }}>
                                    {openRequests.length}
                                </span>
                            )}
                        </button>

                        {/* Feature 1: Service Coverage Areas Tab */}
                        <button
                            onClick={() => setActiveTab("service-areas")}
                            className={`sidebar-item ${activeTab === "service-areas" ? "active" : ""}`}
                            style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                        >
                            <span><Icon name="MapPin" /></span>
                            Service Areas
                            <span className="sidebar-count" style={{ background: "var(--primary)", color: "var(--on-primary)" }}>
                                {serviceAreas.length + (user?.city ? 1 : 0)}
                            </span>
                        </button>

                        {/* Feature 2: Identity KYC Sidebar Item */}
                        <button
                            onClick={() => setShowVerificationModal(true)}
                            className="sidebar-item"
                            style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                        >
                            <span><Icon name="ShieldCheck" /></span>
                            Identity KYC
                            <span className="sidebar-count" style={{
                                background: user?.is_verified ? "var(--success)" : "var(--accent-soft)",
                                color: user?.is_verified ? "var(--on-primary)" : "var(--accent-text)"
                            }}>
                                {user?.is_verified ? "✓ Verified" : "Pending"}
                            </span>
                        </button>
                    </div>

                    <div className="sidebar-bottom-section">
                        <div className="sidebar-divider"></div>
                        <div className="sidebar-promo">
                            <span><Icon name="Lightbulb" /> Pro Tip</span>
                            <p>Keep your service prices competitive and respond to booking requests quickly to earn top provider badges.</p>
                        </div>
                    </div>
                </aside>

                {/* MAIN CONTENT AREA */}
                <main className="provider-main">

                    {/* Page heading */}
                    <div className="sn-page-head">
                        <div>
                            <span className="sn-eyebrow">Provider portal</span>
                            <h1>Welcome back, {user?.name?.split(" ")[0] || "Partner"}!</h1>
                            <p>Manage your services, bookings and earnings in one place.</p>
                        </div>
                    </div>

                    {/* Feature 2: Provider Identity Verification Request Banner - ONLY show when verification is pending */}
                    {!user?.is_verified && (
                        <div style={{
                            background: "linear-gradient(135deg, var(--surface-2), var(--accent-soft))",
                            border: "1px solid var(--border)",
                            borderRadius: "16px",
                            padding: "16px 20px",
                            marginBottom: "24px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: "16px"
                        }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                                <span style={{ fontSize: "32px" }}><Icon name="TriangleAlert" /></span>
                                <div>
                                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                        <strong style={{ color: "var(--warning)", fontSize: "15px" }}>
                                            Identity Verification Pending
                                        </strong>
                                        <span style={{
                                            background: "var(--accent-soft)",
                                            color: "var(--accent-text)",
                                            fontSize: "11px",
                                            fontWeight: "700",
                                            padding: "2px 8px",
                                            borderRadius: "10px"
                                        }}>
                                            ACTION RECOMMENDED
                                        </span>
                                    </div>
                                    <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--warning)" }}>
                                        Complete your quick KYC identity check to display the verified badge and attract more bookings.
                                    </p>
                                </div>
                            </div>

                            <button
                                onClick={() => setShowVerificationModal(true)}
                                style={{
                                    background: "var(--primary)",
                                    color: "var(--on-primary)",
                                    border: "none",
                                    padding: "9px 18px",
                                    borderRadius: "10px",
                                    fontWeight: "700",
                                    fontSize: "13px",
                                    cursor: "pointer",
                                    boxShadow: "0 2px 8px color-mix(in srgb, var(--accent) 30%, transparent)"
                                }}
                            >
                                <Icon name="ShieldCheck" /> Verify Identity Now
                            </button>
                        </div>
                    )}

                    <StatGrid>
                        <StatCard icon="Wallet" label="Total realized revenue" value={`₹${totalEarnings.toLocaleString()}`} hint="From paid bookings" />
                        <StatCard icon="Calendar" label="Active bookings" value={activeBookingsCount} hint="Pending & accepted" />
                        <StatCard icon="Wrench" label="Offered services" value={myServices.length} hint="Active in catalog" />
                        <StatCard
                            icon="Star"
                            label="Completed jobs"
                            value={completedBookings.length}
                            hint={overallRating ? `★ ${overallRating} from ${totalReviews} review${totalReviews === 1 ? "" : "s"}` : "No reviews yet"}
                        />
                    </StatGrid>

                    {/* ================================
                        MEMBER 2: MY SERVICES SECTION
                    ================================ */}
                    {activeTab === "earnings" && (
                        <section className="provider-section" style={{ marginTop: "24px" }}>
                            <div className="provider-section-header">
                                <div>
                                    <span className="section-label">EARNINGS</span>
                                    <h2>Your Earnings</h2>
                                </div>
                            </div>
                            <EarningsPanel token={token} />
                        </section>
                    )}

                    {activeTab === "availability" && (
                        <section className="provider-section" style={{ marginTop: "24px" }}>
                            <div className="provider-section-header">
                                <div>
                                    <span className="section-label">AVAILABILITY</span>
                                    <h2>Working Hours & Days Off</h2>
                                </div>
                            </div>
                            <AvailabilityPanel token={token} />
                        </section>
                    )}

                    {(activeTab === "dashboard" || activeTab === "services") && (
                        <section className="provider-section" style={{ marginTop: "24px" }}>
                            <div className="provider-section-header">
                                <div>
                                    <span className="section-label">MY SERVICES CATALOG</span>
                                    <h2>My Listed Services</h2>
                                </div>
                                <button
                                    className="add-service-button"
                                    onClick={() => setShowAddServiceModal(true)}
                                    style={{ cursor: "pointer" }}
                                >
                                    + Add New Service
                                </button>
                            </div>

                            {servicesLoading ? (
                                <div style={{ textAlign: "center", padding: "30px 0", color: "var(--text-3)" }}>
                                    Loading your services...
                                </div>
                            ) : myServices.length === 0 ? (
                                <div style={{
                                    textAlign: "center",
                                    padding: "40px 20px",
                                    background: "var(--surface)",
                                    borderRadius: "16px",
                                    border: "1px dashed var(--border)"
                                }}>
                                    <span style={{ fontSize: "36px" }}><Icon name="Wrench" /></span>
                                    <h3 style={{ marginTop: "12px", color: "var(--text)" }}>You haven't listed any services yet</h3>
                                    <p style={{ color: "var(--text-3)", fontSize: "14px" }}>
                                        Offer your expertise to local customers by adding your first service!
                                    </p>
                                    <button
                                        className="add-service-button"
                                        onClick={() => setShowAddServiceModal(true)}
                                        style={{ marginTop: "16px", cursor: "pointer" }}
                                    >
                                        + Create Service Now
                                    </button>
                                </div>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                                    {myServices.map((srv) => (
                                        <div className="provider-service-card" key={srv.service_id}>
                                            <div className="provider-service-icon">
                                                <Icon name={getCategoryIcon(srv.service_categories?.category_name)} />
                                            </div>

                                            <div className="provider-service-info">
                                                <span style={{ color: "var(--accent-text)", fontWeight: "700" }}>
                                                    {srv.service_categories?.category_name || "GENERAL SERVICE"}
                                                </span>
                                                <h3>{srv.service_name}</h3>
                                                <p>{srv.description}</p>

                                                <div className="provider-service-meta">
                                                    <span><Icon name="MapPin" /> {srv.location || "Bengaluru"}</span>
                                                    <span><Icon name="Timer" /> {srv.duration_minutes || 60} mins</span>
                                                    <span style={{
                                                        padding: "2px 8px",
                                                        borderRadius: "12px",
                                                        fontSize: "11px",
                                                        fontWeight: "700",
                                                        background: srv.availability ? "var(--success-bg)" : "var(--danger-bg)",
                                                        color: srv.availability ? "var(--success)" : "var(--danger)"
                                                    }}>
                                                        {srv.availability ? "Active" : "Paused"}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="provider-service-price">
                                                <strong>₹{srv.price}</strong>
                                                <span>per booking</span>
                                            </div>

                                            <div style={{ display: "flex", gap: "8px", flexDirection: "column" }}>
                                                <button
                                                    className="manage-button"
                                                    onClick={() => setEditingService(srv)}
                                                    style={{ cursor: "pointer" }}
                                                >
                                                    Edit <Icon name="Pencil" />
                                                </button>
                                                <button
                                                    onClick={() => handleDeleteService(srv.service_id)}
                                                    style={{
                                                        padding: "8px 16px",
                                                        background: "var(--danger-bg)",
                                                        border: "1px solid var(--danger-border)",
                                                        borderRadius: "10px",
                                                        color: "var(--danger)",
                                                        fontWeight: "700",
                                                        fontSize: "13px",
                                                        cursor: "pointer"
                                                    }}
                                                >
                                                    Delete <Icon name="Trash2" />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                    )}

                    {/* ================================
                        MEMBER 3: PROVIDER BOOKINGS SECTION
                    ================================ */}
                    {(activeTab === "dashboard" || activeTab === "bookings") && (
                        <section className="provider-section" style={{ marginTop: "32px" }}>
                            <div className="provider-section-header">
                                <div>
                                    <span className="section-label">CUSTOMER BOOKINGS & ORDERS</span>
                                    <h2>Customer Booking Requests</h2>
                                </div>
                                <button
                                    className="view-all-button"
                                    onClick={fetchProviderBookings}
                                    style={{ cursor: "pointer" }}
                                >
                                    ↻ Refresh
                                </button>
                            </div>

                            {/* Booking Status Tabs */}
                            <div style={{ display: "flex", gap: "10px", marginBottom: "20px", flexWrap: "wrap" }}>
                                {["all", "pending", "accepted", "completed", "cancelled"].map((tab) => (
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
                                    Loading customer bookings...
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
                                    <h3 style={{ marginTop: "10px", color: "var(--text)" }}>No {bookingFilterTab} bookings</h3>
                                    <p style={{ color: "var(--text-3)", fontSize: "14px" }}>
                                        New customer orders for your services will appear here automatically.
                                    </p>
                                </div>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                                    {filteredBookings.map((bk) => {
                                        const status = (bk.status || "pending").toLowerCase();
                                        const isPending = status === "pending";
                                        const isAccepted = status === "accepted";
                                        const isCompleted = status === "completed";
                                        const isCancelled = status === "cancelled";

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
                                                            {bk.services?.service_name || "Service Order"}
                                                        </span>
                                                        <h3 style={{ margin: "2px 0 4px 0", fontSize: "17px", color: "var(--text)" }}>
                                                            Customer: {bk.customer?.full_name || "Client"}
                                                        </h3>
                                                        <p style={{ margin: 0, fontSize: "13px", color: "var(--text-3)" }}>
                                                            <Icon name="Calendar" /> Scheduled: <strong>{bk.booking_date}</strong> at <strong>{bk.booking_time}</strong>
                                                        </p>
                                                        {bk.is_intercity && (
                                                            <p style={{ margin: "6px 0 0 0", fontSize: "12px", fontWeight: "700", color: "var(--violet)" }}>
                                                                <Icon name="Truck" /> Inter-city request{Number(bk.travel_fee) > 0 ? ` · includes ₹${bk.travel_fee} travel fee` : ""}
                                                                {bk.requote_status === "pending_customer" && (
                                                                    <span style={{ color: "var(--warning)" }}> · Your new price ₹{bk.requoted_amount} is waiting for the customer</span>
                                                                )}
                                                                {bk.requote_status === "rejected" && <span style={{ color: "var(--danger)" }}> · Customer declined your new price</span>}
                                                                {bk.requote_status === "accepted" && <span style={{ color: "var(--success)" }}> · Customer accepted ₹{bk.total_amount}</span>}
                                                            </p>
                                                        )}
                                                        <p style={{ margin: "4px 0 0 0", fontSize: "12px", color: "var(--text-3)" }}>
                                                            <Icon name="MapPin" /> Address: {bk.address}
                                                        </p>
                                                        {bk.customer?.phone && (
                                                            <p style={{ margin: "2px 0 0 0", fontSize: "12px", color: "var(--text-2)" }}>
                                                                <Icon name="Phone" /> Phone: {bk.customer.phone}
                                                            </p>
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
                                                                    isAccepted ? "var(--info-bg)" :
                                                                    isCompleted ? "var(--success-bg)" : "var(--danger-bg)",
                                                                color:
                                                                    isPending ? "var(--text-2)" :
                                                                    isAccepted ? "var(--info)" :
                                                                    isCompleted ? "var(--success)" : "var(--danger)"
                                                            }}>
                                                                {status}
                                                            </span>

                                                            {/* Member 4: Payment Status Indicator */}
                                                            {(() => {
                                                                const p = paymentsMap[bk.booking_id];
                                                                const isPaid = p && p.payment_status === "success";
                                                                return (
                                                                    <span style={{
                                                                        padding: "4px 10px",
                                                                        borderRadius: "20px",
                                                                        fontSize: "11px",
                                                                        fontWeight: "700",
                                                                        textTransform: "uppercase",
                                                                        background: isPaid ? "var(--success-bg)" : "var(--surface-2)",
                                                                        color: isPaid ? "var(--success)" : "var(--text-2)",
                                                                        border: isPaid ? "1px solid var(--success-border)" : "1px solid var(--border)"
                                                                    }}>
                                                                        {isPaid ? "✓ Paid" : "Unpaid"}
                                                                    </span>
                                                                );
                                                            })()}
                                                        </div>
                                                    </div>

                                                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                                                        {isPending && bk.is_intercity && requoteBookingId === bk.booking_id && (
                                                            <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap", width: "100%", padding: "10px", background: "var(--violet-bg)", border: "1px solid var(--violet-border)", borderRadius: "10px" }}>
                                                                <span style={{ fontSize: "12px", fontWeight: "700", color: "var(--violet)" }}>New price ₹</span>
                                                                <input
                                                                    type="number"
                                                                    min="1"
                                                                    value={requoteAmount}
                                                                    onChange={(e) => setRequoteAmount(e.target.value)}
                                                                    style={{ width: "90px", padding: "6px 8px", borderRadius: "6px", border: "1px solid var(--violet-border)", fontSize: "13px" }}
                                                                />
                                                                <input
                                                                    type="text"
                                                                    value={requoteNote}
                                                                    maxLength={300}
                                                                    onChange={(e) => setRequoteNote(e.target.value)}
                                                                    placeholder="Reason, e.g. 60 km travel + tolls"
                                                                    style={{ flex: 1, minWidth: "160px", padding: "6px 8px", borderRadius: "6px", border: "1px solid var(--violet-border)", fontSize: "13px" }}
                                                                />
                                                                <button
                                                                    onClick={() => handleSendRequote(bk.booking_id)}
                                                                    disabled={requoteSubmitting}
                                                                    style={{ padding: "7px 12px", background: "var(--violet)", color: "var(--on-primary)", border: "none", borderRadius: "8px", fontWeight: "700", fontSize: "12px", cursor: "pointer" }}
                                                                >
                                                                    {requoteSubmitting ? "Sending..." : "Send price"}
                                                                </button>
                                                                <button
                                                                    onClick={() => setRequoteBookingId(null)}
                                                                    style={{ padding: "7px 10px", background: "var(--surface)", color: "var(--violet)", border: "1px solid var(--violet-border)", borderRadius: "8px", fontWeight: "700", fontSize: "12px", cursor: "pointer" }}
                                                                >
                                                                    Cancel
                                                                </button>
                                                            </div>
                                                        )}

                                                        {isPending && bk.is_intercity && bk.requote_status !== "pending_customer" && requoteBookingId !== bk.booking_id && (
                                                            <button
                                                                onClick={() => openRequoteForm(bk)}
                                                                style={{
                                                                    padding: "8px 14px",
                                                                    background: "var(--violet-bg)",
                                                                    color: "var(--violet)",
                                                                    border: "1px solid var(--violet-border)",
                                                                    borderRadius: "8px",
                                                                    fontWeight: "700",
                                                                    fontSize: "13px",
                                                                    cursor: "pointer"
                                                                }}
                                                                title="Ask for a different price to cover travel"
                                                            >
                                                                ₹ Requote
                                                            </button>
                                                        )}

                                                        {isPending && (
                                                            <>
                                                                {bk.requote_status !== "pending_customer" && (
                                                                <button
                                                                    onClick={() => handleUpdateBookingStatus(bk.booking_id, "accepted")}
                                                                    style={{
                                                                        padding: "8px 14px",
                                                                        background: "var(--success)",
                                                                        color: "var(--on-primary)",
                                                                        border: "none",
                                                                        borderRadius: "8px",
                                                                        fontWeight: "700",
                                                                        fontSize: "13px",
                                                                        cursor: "pointer"
                                                                    }}
                                                                >
                                                                    ✓ Accept
                                                                </button>
                                                                )}
                                                                <button
                                                                    onClick={() => handleUpdateBookingStatus(bk.booking_id, "cancelled")}
                                                                    style={{
                                                                        padding: "8px 14px",
                                                                        background: "var(--danger-bg)",
                                                                        color: "var(--danger)",
                                                                        border: "1px solid var(--danger-border)",
                                                                        borderRadius: "8px",
                                                                        fontWeight: "700",
                                                                        fontSize: "13px",
                                                                        cursor: "pointer"
                                                                    }}
                                                                >
                                                                    ✕ Reject
                                                                </button>
                                                            </>
                                                        )}

                                                        {isAccepted && (
                                                            <>
                                                                <button
                                                                    onClick={() => handleUpdateBookingStatus(bk.booking_id, "completed")}
                                                                    style={{
                                                                        padding: "8px 14px",
                                                                        background: "var(--primary)",
                                                                        color: "var(--on-primary)",
                                                                        border: "none",
                                                                        borderRadius: "8px",
                                                                        fontWeight: "700",
                                                                        fontSize: "13px",
                                                                        cursor: "pointer"
                                                                    }}
                                                                >
                                                                    Mark Complete ★
                                                                </button>
                                                                <button
                                                                    onClick={() => handleUpdateBookingStatus(bk.booking_id, "cancelled")}
                                                                    style={{
                                                                        padding: "8px 14px",
                                                                        background: "var(--danger-bg)",
                                                                        color: "var(--danger)",
                                                                        border: "1px solid var(--danger-border)",
                                                                        borderRadius: "8px",
                                                                        fontWeight: "700",
                                                                        fontSize: "13px",
                                                                        cursor: "pointer"
                                                                    }}
                                                                >
                                                                    Cancel
                                                                </button>
                                                            </>
                                                        )}

                                                        {!isCancelled && (
                                                            <button
                                                                onClick={() => setChatBooking(bk)}
                                                                style={{
                                                                    position: "relative",
                                                                    padding: "8px 14px",
                                                                    background: "var(--surface)",
                                                                    border: "1px solid var(--border)",
                                                                    borderRadius: "8px",
                                                                    fontWeight: "700",
                                                                    fontSize: "13px",
                                                                    color: "var(--text-2)",
                                                                    cursor: "pointer"
                                                                }}
                                                            >
                                                                <Icon name="MessageCircle" /> Message
                                                                {unreadByBooking[bk.booking_id] > 0 && (
                                                                    <span style={{
                                                                        position: "absolute",
                                                                        top: "-7px",
                                                                        right: "-7px",
                                                                        minWidth: "18px",
                                                                        height: "18px",
                                                                        padding: "0 5px",
                                                                        borderRadius: "9px",
                                                                        background: "var(--danger)",
                                                                        color: "var(--on-primary)",
                                                                        fontSize: "11px",
                                                                        lineHeight: "18px",
                                                                        textAlign: "center",
                                                                        boxSizing: "border-box"
                                                                    }}>
                                                                        {unreadByBooking[bk.booking_id]}
                                                                    </span>
                                                                )}
                                                            </button>
                                                        )}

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
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    )}

                    {/* ================================
                        FEATURE 4: PROVIDER PORTFOLIO SECTION
                    ================================ */}
                    {activeTab === "portfolio" && (
                        <section className="provider-section" style={{ marginTop: "32px" }}>
                            <div className="provider-section-header">
                                <div>
                                    <span className="section-label">VERIFIED WORK & PORTFOLIO</span>
                                    <h2>Craftsmanship Showcase</h2>
                                    <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--text-3)" }}>
                                        Upload real photos of your past work (blouse stitching, bridal makeup, meals, carpentry). Clients view your portfolio before booking.
                                    </p>
                                </div>
                                <button
                                    className="add-service-button"
                                    onClick={() => setShowAddPortfolioModal(true)}
                                    style={{ cursor: "pointer" }}
                                >
                                    + Upload Showcase Work
                                </button>
                            </div>

                            {portfolioLoading ? (
                                <div style={{ textAlign: "center", padding: "30px 0", color: "var(--text-3)" }}>
                                    Loading your portfolio showcase...
                                </div>
                            ) : portfolio.length === 0 ? (
                                <div style={{
                                    textAlign: "center",
                                    padding: "40px 20px",
                                    background: "var(--surface)",
                                    borderRadius: "16px",
                                    border: "1px dashed var(--border)"
                                }}>
                                    <span style={{ fontSize: "36px" }}><Icon name="Camera" /></span>
                                    <h3 style={{ marginTop: "12px", color: "var(--text)" }}>No portfolio items uploaded yet</h3>
                                    <p style={{ color: "var(--text-3)", fontSize: "14px" }}>
                                        Showcase your real work to build credibility and win high-paying customers!
                                    </p>
                                    <button
                                        className="add-service-button"
                                        onClick={() => setShowAddPortfolioModal(true)}
                                        style={{ marginTop: "16px", cursor: "pointer" }}
                                    >
                                        + Add Your First Work Photo
                                    </button>
                                </div>
                            ) : (
                                <div style={{
                                    display: "grid",
                                    gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
                                    gap: "20px"
                                }}>
                                    {portfolio.map((item) => (
                                        <div
                                            key={item.id}
                                            style={{
                                                background: "var(--surface)",
                                                borderRadius: "16px",
                                                overflow: "hidden",
                                                border: item.is_primary ? "2px solid var(--accent)" : "1px solid var(--border)",
                                                boxShadow: "0 4px 15px color-mix(in srgb, var(--accent) 8%, transparent)",
                                                display: "flex",
                                                flexDirection: "column"
                                            }}
                                        >
                                            <div style={{ height: "180px", position: "relative", backgroundColor: "var(--surface-2)" }}>
                                                <img
                                                    src={item.image_url}
                                                    alt={item.caption || "Portfolio item"}
                                                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                                                />
                                                {item.is_primary && (
                                                    <span style={{
                                                        position: "absolute",
                                                        top: "10px",
                                                        left: "10px",
                                                        background: "var(--primary)",
                                                        color: "var(--on-primary)",
                                                        fontSize: "10px",
                                                        fontWeight: "700",
                                                        padding: "4px 8px",
                                                        borderRadius: "12px"
                                                    }}>
                                                        <Icon name="Star" /> PRIMARY COVER
                                                    </span>
                                                )}
                                            </div>
                                            <div style={{ padding: "14px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                                                <div>
                                                    <p style={{ margin: 0, fontSize: "13px", color: "var(--text)", fontWeight: "600" }}>
                                                        {item.caption || "Craftsmanship Sample"}
                                                    </p>
                                                </div>
                                                <div style={{ display: "flex", gap: "8px", marginTop: "14px" }}>
                                                    {!item.is_primary && (
                                                        <button
                                                            onClick={() => handleSetPrimaryPortfolio(item.id)}
                                                            style={{
                                                                flex: 1,
                                                                padding: "6px",
                                                                borderRadius: "8px",
                                                                border: "1px solid var(--border)",
                                                                background: "var(--surface-2)",
                                                                color: "var(--text-2)",
                                                                fontSize: "12px",
                                                                fontWeight: "700",
                                                                cursor: "pointer"
                                                            }}
                                                        >
                                                            Set Cover
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={() => handleDeletePortfolio(item.id)}
                                                        style={{
                                                            flex: 1,
                                                            padding: "6px",
                                                            borderRadius: "8px",
                                                            border: "1px solid var(--danger-border)",
                                                            background: "var(--danger-bg)",
                                                            color: "var(--danger)",
                                                            fontSize: "12px",
                                                            fontWeight: "700",
                                                            cursor: "pointer"
                                                        }}
                                                    >
                                                        Delete
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                    )}

                    {/* ================================
                        FEATURE 5: CUSTOM SERVICE REQUESTS (MARKETPLACE)
                    ================================ */}
                    {activeTab === "custom-requests" && (
                        <section className="provider-section" style={{ marginTop: "32px" }}>
                            <div className="provider-section-header">
                                <div>
                                    <span className="section-label">CUSTOM CLIENT REQUESTS</span>
                                    <h2>Open Customer Requests (Bidding Marketplace)</h2>
                                    <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--text-3)" }}>
                                        Clients submit unique bespoke requirements with target budgets and deadlines. Review requirements and submit your price quote to win the job.
                                    </p>
                                </div>
                                <button
                                    className="view-all-button"
                                    onClick={fetchOpenRequests}
                                    style={{ cursor: "pointer" }}
                                >
                                    ↻ Refresh Requests
                                </button>
                            </div>

                            {quoteSuccessMsg && (
                                <div style={{
                                    padding: "12px 18px",
                                    background: "var(--success-bg)",
                                    border: "1px solid var(--success-border)",
                                    color: "var(--success)",
                                    borderRadius: "12px",
                                    fontWeight: "700",
                                    fontSize: "14px",
                                    marginBottom: "20px"
                                }}>
                                    {quoteSuccessMsg}
                                </div>
                            )}

                            {openRequestsLoading ? (
                                <div style={{ textAlign: "center", padding: "30px 0", color: "var(--text-3)" }}>
                                    Loading open customer requests...
                                </div>
                            ) : openRequests.length === 0 ? (
                                <div style={{
                                    textAlign: "center",
                                    padding: "40px 20px",
                                    background: "var(--surface)",
                                    borderRadius: "16px",
                                    border: "1px dashed var(--border)"
                                }}>
                                    <span style={{ fontSize: "36px" }}><Icon name="Megaphone" /></span>
                                    <h3 style={{ marginTop: "12px", color: "var(--text)" }}>No open custom requests right now</h3>
                                    <p style={{ color: "var(--text-3)", fontSize: "14px" }}>
                                        When customers post tailored requirements in your area, they will appear here for bidding.
                                    </p>
                                </div>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                                    {openRequests.map((req) => (
                                        <div
                                            key={req.id}
                                            style={{
                                                background: "var(--surface)",
                                                borderRadius: "16px",
                                                padding: "22px",
                                                border: "1px solid var(--border)",
                                                boxShadow: "0 4px 15px color-mix(in srgb, var(--accent) 6%, transparent)"
                                            }}
                                        >
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
                                                <div>
                                                    <span style={{
                                                        fontSize: "11px",
                                                        fontWeight: "700",
                                                        color: "var(--accent-text)",
                                                        textTransform: "uppercase"
                                                    }}>
                                                        {req.category}
                                                    </span>
                                                    <h3 style={{ margin: "4px 0", fontSize: "18px", color: "var(--text)" }}>
                                                        {req.title}
                                                    </h3>
                                                    <p style={{ margin: "4px 0", fontSize: "13px", color: "var(--text-3)" }}>
                                                        Client: <strong>{req.customer_name}</strong> · <Icon name="MapPin" /> Location: {req.location}
                                                    </p>
                                                </div>

                                                <div style={{ textAlign: "right" }}>
                                                    <span style={{ fontSize: "12px", color: "var(--text-3)" }}>Client Target Budget</span>
                                                    <div style={{ fontSize: "20px", fontWeight: "700", color: "var(--text)" }}>
                                                        ₹{req.budget}
                                                    </div>
                                                    {req.deadline && (
                                                        <span style={{ fontSize: "11px", color: "var(--danger)", fontWeight: "700" }}>
                                                            <Icon name="Timer" /> Needed by: {req.deadline}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            <div style={{
                                                margin: "14px 0",
                                                padding: "12px 16px",
                                                background: "var(--surface-2)",
                                                borderRadius: "10px",
                                                fontSize: "13px",
                                                color: "var(--text)",
                                                lineHeight: "1.5"
                                            }}>
                                                {req.description}
                                            </div>

                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                                                <span style={{ fontSize: "12px", color: "var(--text-3)" }}>
                                                    <Icon name="MessageCircle" /> {req.responses_count || 0} provider quote(s) received
                                                </span>

                                                {req.has_responded ? (
                                                    <span style={{
                                                        padding: "6px 14px",
                                                        borderRadius: "20px",
                                                        background: "var(--success-bg)",
                                                        color: "var(--success)",
                                                        fontSize: "12px",
                                                        fontWeight: "700"
                                                    }}>
                                                        ✓ You Submitted a Quote
                                                    </span>
                                                ) : activeQuoteRequestId === req.id ? (
                                                    <button
                                                        onClick={() => setActiveQuoteRequestId(null)}
                                                        style={{
                                                            padding: "6px 14px",
                                                            borderRadius: "8px",
                                                            border: "1px solid var(--border)",
                                                            background: "var(--surface)",
                                                            color: "var(--text-2)",
                                                            fontWeight: "700",
                                                            fontSize: "12px",
                                                            cursor: "pointer"
                                                        }}
                                                    >
                                                        Cancel
                                                    </button>
                                                ) : (
                                                    <button
                                                        onClick={() => {
                                                            setActiveQuoteRequestId(req.id);
                                                            setQuoteAmount(String(req.budget || 500));
                                                        }}
                                                        style={{
                                                            padding: "8px 18px",
                                                            borderRadius: "10px",
                                                            border: "none",
                                                            background: "var(--primary)",
                                                            color: "var(--on-primary)",
                                                            fontWeight: "700",
                                                            fontSize: "13px",
                                                            cursor: "pointer"
                                                        }}
                                                    >
                                                        Submit Price Quote →
                                                    </button>
                                                )}
                                            </div>

                                            {/* Inline Quote Submission Drawer */}
                                            {activeQuoteRequestId === req.id && (
                                                <div style={{
                                                    marginTop: "16px",
                                                    padding: "16px",
                                                    background: "var(--surface)",
                                                    borderRadius: "12px",
                                                    border: "1px solid var(--border)"
                                                }}>
                                                    <h4 style={{ margin: "0 0 12px 0", color: "var(--text)" }}>
                                                        Send Proposal & Price Quote
                                                    </h4>
                                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "12px" }}>
                                                        <div>
                                                            <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                                                Your Quoted Price (₹) *
                                                            </label>
                                                            <input
                                                                type="number"
                                                                value={quoteAmount}
                                                                onChange={(e) => setQuoteAmount(e.target.value)}
                                                                style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "14px" }}
                                                            />
                                                        </div>
                                                        <div>
                                                            <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                                                Estimated Days to Complete
                                                            </label>
                                                            <input
                                                                type="number"
                                                                value={quoteDays}
                                                                onChange={(e) => setQuoteDays(e.target.value)}
                                                                style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "14px" }}
                                                            />
                                                        </div>
                                                    </div>
                                                    <div style={{ marginBottom: "12px" }}>
                                                        <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                                            Message / Scope Details to Client
                                                        </label>
                                                        <textarea
                                                            rows="2"
                                                            placeholder="e.g. I have 8 years experience in bridal tailoring. I can complete this with custom gold piping in 3 days..."
                                                            value={quoteMessage}
                                                            onChange={(e) => setQuoteMessage(e.target.value)}
                                                            style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px" }}
                                                        />
                                                    </div>
                                                    <button
                                                        onClick={() => handleSubmitQuote(req.id)}
                                                        disabled={quoteSubmitting}
                                                        style={{
                                                            padding: "9px 20px",
                                                            borderRadius: "8px",
                                                            border: "none",
                                                            background: "var(--primary)",
                                                            color: "var(--on-primary)",
                                                            fontWeight: "700",
                                                            fontSize: "13px",
                                                            cursor: quoteSubmitting ? "not-allowed" : "pointer"
                                                        }}
                                                    >
                                                        {quoteSubmitting ? "Submitting..." : "Send Proposal to Client"}
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                    )}

                    {/* ================================
                        FEATURE 1: SERVICE COVERAGE AREAS
                    ================================ */}
                    {activeTab === "service-areas" && (
                        <section className="provider-section" style={{ marginTop: "24px" }}>
                            <div className="provider-section-header">
                                <div>
                                    <span className="section-label">SERVICE COVERAGE TERRITORIES</span>
                                    <h2>Manage Service Coverage Areas</h2>
                                    <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--text-2)" }}>
                                        Define the exact cities and regions where you offer services. Customers outside these areas can only book you if you accept inter-city jobs below.
                                    </p>
                                </div>
                            </div>

                            <TravelPreferencesCard token={token} />

                            {/* BASE OPERATING CITY CARD */}
                            <div style={{
                                background: "var(--surface)",
                                border: "1px solid var(--border)",
                                borderRadius: "16px",
                                padding: "20px",
                                marginBottom: "20px"
                            }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                                        <div style={{
                                            width: "44px",
                                            height: "44px",
                                            borderRadius: "12px",
                                            background: "var(--surface-2)",
                                            border: "1px solid var(--border)",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            fontSize: "20px"
                                        }}>
                                            <Icon name="House" />
                                        </div>
                                        <div>
                                            <div style={{ fontSize: "11px", fontWeight: "700", color: "var(--text-3)", textTransform: "uppercase" }}>
                                                Primary Operating Base (Home City)
                                            </div>
                                            <div style={{ fontSize: "16px", fontWeight: "700", color: "var(--info)" }}>
                                                {user?.city ? `${user.city}${user?.state ? `, ${user.state}` : ''}${user?.pincode ? ` - ${user.pincode}` : ''}` : "Base City Not Configured Yet"}
                                            </div>
                                            <div style={{ fontSize: "12px", color: "var(--text-2)", marginTop: "2px" }}>
                                                {user?.city
                                                    ? "✓ Automatically active. You are always discoverable by customers in your base city."
                                                    : <><Icon name="TriangleAlert" /> Please set your city in your profile to enable discovery in your home town.</>}
                                            </div>
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => setShowProfileModal(true)}
                                        style={{
                                            padding: "8px 16px",
                                            background: "var(--surface)",
                                            border: "1px solid var(--border)",
                                            borderRadius: "8px",
                                            color: "var(--text-2)",
                                            fontSize: "12px",
                                            fontWeight: "700",
                                            cursor: "pointer"
                                        }}
                                    >
                                        Edit Base Location
                                    </button>
                                </div>
                            </div>

                            {/* ADD NEW SERVICE AREA FORM */}
                            <div style={{
                                background: "var(--surface)",
                                border: "1px solid var(--info-border)",
                                borderRadius: "16px",
                                padding: "20px",
                                marginBottom: "24px",
                                boxShadow: "0 4px 12px rgba(0, 0, 0, 0.03)"
                            }}>
                                <div style={{ fontSize: "14px", fontWeight: "700", color: "var(--info)", marginBottom: "4px" }}>
                                    + Add Additional Service City or Territory
                                </div>
                                <p style={{ fontSize: "12px", color: "var(--text-2)", margin: "0 0 14px 0" }}>
                                    Live in Kottayam but also serve Changanassery or Kumarakom? Add them below so local clients find you!
                                </p>

                                {areaActionError && (
                                    <div style={{ padding: "10px 14px", background: "var(--danger-bg)", border: "1px solid var(--danger-border)", borderRadius: "8px", color: "var(--danger)", fontSize: "13px", marginBottom: "12px" }}>
                                        {areaActionError}
                                    </div>
                                )}
                                {areaActionSuccess && (
                                    <div style={{ padding: "10px 14px", background: "var(--success-bg)", border: "1px solid var(--success-border)", borderRadius: "8px", color: "var(--success)", fontSize: "13px", marginBottom: "12px", fontWeight: "700" }}>
                                        {areaActionSuccess}
                                    </div>
                                )}

                                <form onSubmit={handleAddServiceArea}>
                                    <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr 1fr 1.5fr auto", gap: "10px", alignItems: "flex-end" }}>
                                        <div>
                                            <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "var(--text-2)", marginBottom: "4px" }}>
                                                City / Town *
                                            </label>
                                            <input
                                                type="text"
                                                required
                                                placeholder="e.g. Changanassery"
                                                value={newAreaCity}
                                                onChange={(e) => setNewAreaCity(e.target.value)}
                                                style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1px solid var(--info-border)", fontSize: "13px" }}
                                            />
                                        </div>
                                        <div>
                                            <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "var(--text-2)", marginBottom: "4px" }}>
                                                State
                                            </label>
                                            <input
                                                type="text"
                                                placeholder="e.g. Kerala"
                                                value={newAreaState}
                                                onChange={(e) => setNewAreaState(e.target.value)}
                                                style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1px solid var(--info-border)", fontSize: "13px" }}
                                            />
                                        </div>
                                        <div>
                                            <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "var(--text-2)", marginBottom: "4px" }}>
                                                PIN Code
                                            </label>
                                            <input
                                                type="text"
                                                placeholder="e.g. 686101"
                                                value={newAreaPincode}
                                                onChange={(e) => setNewAreaPincode(e.target.value)}
                                                style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1px solid var(--info-border)", fontSize: "13px" }}
                                            />
                                        </div>
                                        <div>
                                            <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "var(--text-2)", marginBottom: "4px" }}>
                                                Sub-Area / Locality
                                            </label>
                                            <input
                                                type="text"
                                                placeholder="e.g. North Zone / Bypass"
                                                value={newAreaLocality}
                                                onChange={(e) => setNewAreaLocality(e.target.value)}
                                                style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1px solid var(--info-border)", fontSize: "13px" }}
                                            />
                                        </div>
                                        <div>
                                            <button
                                                type="submit"
                                                disabled={areaActionLoading}
                                                style={{
                                                    padding: "10px 20px",
                                                    borderRadius: "8px",
                                                    border: "none",
                                                    background: "var(--primary)",
                                                    color: "var(--on-primary)",
                                                    fontWeight: "700",
                                                    fontSize: "13px",
                                                    cursor: areaActionLoading ? "not-allowed" : "pointer"
                                                }}
                                            >
                                                {areaActionLoading ? "Adding..." : "+ Add Area"}
                                            </button>
                                        </div>
                                    </div>
                                </form>
                            </div>

                            {/* ACTIVE COVERAGE LIST */}
                            <div>
                                <div style={{ fontSize: "14px", fontWeight: "700", color: "var(--info)", marginBottom: "12px" }}>
                                    Active Extended Service Coverage ({serviceAreas.length})
                                </div>

                                {serviceAreasLoading ? (
                                    <div style={{ textAlign: "center", padding: "24px", color: "var(--text-3)" }}>
                                        Loading your service areas...
                                    </div>
                                ) : serviceAreas.length === 0 ? (
                                    <div style={{
                                        textAlign: "center",
                                        padding: "36px 20px",
                                        background: "var(--info-bg)",
                                        borderRadius: "14px",
                                        border: "1px dashed var(--info-border)",
                                        color: "var(--text-2)"
                                    }}>
                                        <span style={{ fontSize: "28px" }}><Icon name="MapPin" /></span>
                                        <p style={{ margin: "8px 0 0", fontSize: "14px", fontWeight: "600" }}>
                                            No additional service areas configured.
                                        </p>
                                        <p style={{ margin: "4px 0 0", fontSize: "12px" }}>
                                            You currently only receive bookings from your home city ({user?.city || "not set"}). Add neighbouring cities above to expand your business!
                                        </p>
                                    </div>
                                ) : (
                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "14px" }}>
                                        {serviceAreas.map((area) => (
                                            <div
                                                key={area.id}
                                                style={{
                                                    background: "var(--surface)",
                                                    border: "1px solid var(--border)",
                                                    borderRadius: "12px",
                                                    padding: "16px",
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "flex-start",
                                                    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.02)"
                                                }}
                                            >
                                                <div>
                                                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                                        <span style={{ fontSize: "16px" }}><Icon name="MapPin" /></span>
                                                        <strong style={{ fontSize: "15px", color: "var(--info)" }}>{area.city}</strong>
                                                    </div>
                                                    <div style={{ fontSize: "12px", color: "var(--text-2)", marginTop: "4px" }}>
                                                        {area.state && <span>{area.state} </span>}
                                                        {area.pincode && <span>· PIN: {area.pincode}</span>}
                                                    </div>
                                                    {area.area && (
                                                        <div style={{ fontSize: "11px", color: "var(--text-3)", marginTop: "2px", fontWeight: "600" }}>
                                                            Territory: {area.area}
                                                        </div>
                                                    )}
                                                    <div style={{ fontSize: "10px", color: "var(--success)", fontWeight: "700", marginTop: "6px" }}>
                                                        ● Active for Discovery & Bookings
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => handleRemoveServiceArea(area.id)}
                                                    style={{
                                                        background: "var(--danger-bg)",
                                                        border: "1px solid var(--danger-border)",
                                                        color: "var(--danger)",
                                                        padding: "4px 10px",
                                                        borderRadius: "6px",
                                                        fontSize: "11px",
                                                        fontWeight: "700",
                                                        cursor: "pointer"
                                                    }}
                                                    title="Remove service area"
                                                >
                                                    ✕ Remove
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </section>
                    )}
                </main>
            </div>

            {/* ================================
                ADD SERVICE MODAL (MEMBER 2)
            ================================ */}
            {chatBooking && (
                <BookingChatModal
                    booking={chatBooking}
                    otherPartyName={chatBooking.customer?.full_name || "Customer"}
                    token={token}
                    onClose={() => setChatBooking(null)}
                    onMessagesRead={markChatRead}
                />
            )}

            {showAddServiceModal && (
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
                        maxWidth: "520px",
                        width: "100%",
                        maxHeight: "90vh",
                        overflowY: "auto",
                        boxShadow: "0 20px 40px rgba(0, 0, 0, 0.2)",
                        border: "1px solid var(--border)",
                        position: "relative"
                    }}>
                        <button
                            type="button"
                            onClick={() => setShowAddServiceModal(false)}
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
                            CREATE SERVICE LISTING
                        </span>
                        <h2 style={{ margin: "4px 0 16px 0", color: "var(--text)" }}>
                            Add New Service
                        </h2>

                        {serviceActionError && (
                            <div style={{
                                padding: "10px 14px",
                                background: "var(--danger-bg)",
                                border: "1px solid var(--danger-border)",
                                borderRadius: "8px",
                                color: "var(--danger)",
                                fontSize: "13px",
                                marginBottom: "16px"
                            }}>
                                {serviceActionError}
                            </div>
                        )}

                        {serviceActionSuccess && (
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
                                ✓ {serviceActionSuccess}
                            </div>
                        )}

                        <form onSubmit={handleAddService}>
                            <div style={{ marginBottom: "14px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Service Name / Title *
                                </label>
                                <input
                                    type="text"
                                    required
                                    placeholder="e.g. Master Chef Home Cooking"
                                    value={newServiceName}
                                    onChange={(e) => setNewServiceName(e.target.value)}
                                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                />
                            </div>

                            <div style={{ marginBottom: "14px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Category *
                                </label>
                                <select
                                    required
                                    value={newServiceCategory}
                                    onChange={(e) => setNewServiceCategory(e.target.value)}
                                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                >
                                    {categories.map((cat) => (
                                        <option key={cat.category_id} value={cat.category_id}>
                                            {cat.category_name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div style={{ display: "flex", gap: "12px", marginBottom: "14px" }}>
                                <div style={{ flex: 1 }}>
                                    <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                        Price (₹) *
                                    </label>
                                    <input
                                        type="number"
                                        required
                                        min="0"
                                        placeholder="500"
                                        value={newServicePrice}
                                        onChange={(e) => setNewServicePrice(e.target.value)}
                                        style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                    />
                                </div>
                                <div style={{ flex: 1 }}>
                                    <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                        Duration (Mins)
                                    </label>
                                    <input
                                        type="number"
                                        min="15"
                                        value={newServiceDuration}
                                        onChange={(e) => setNewServiceDuration(e.target.value)}
                                        style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                    />
                                </div>
                            </div>

                            <div style={{ marginBottom: "14px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Service Location / Area
                                </label>
                                <input
                                    type="text"
                                    placeholder="e.g. Indiranagar & Koramangala"
                                    value={newServiceLocation}
                                    onChange={(e) => setNewServiceLocation(e.target.value)}
                                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                />
                            </div>

                            <div style={{ marginBottom: "14px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Service Image (Upload Real Work Photo)
                                </label>
                                <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                                    <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,image/gif"
                                        onChange={async (e) => {
                                            const file = e.target.files?.[0];
                                            if (file) {
                                                setServiceImagePreview(URL.createObjectURL(file));
                                                setServiceImageUploading(true);
                                                try {
                                                    const url = await handleUploadImageFile(file);
                                                    if (url) setNewServiceImage(url);
                                                } catch (err) {
                                                    alert(err.message || "Failed to upload image.");
                                                } finally {
                                                    setServiceImageUploading(false);
                                                }
                                            }
                                        }}
                                        style={{ fontSize: "13px", flex: 1 }}
                                    />
                                    {serviceImageUploading && <span style={{ fontSize: "12px", color: "var(--accent-text)" }}>Uploading...</span>}
                                </div>
                                {newServiceImage && (
                                    <div style={{ marginTop: "10px", display: "flex", alignItems: "center", gap: "10px" }}>
                                        <img
                                            src={newServiceImage}
                                            alt="Selected preview"
                                            style={{ width: "80px", height: "55px", objectFit: "cover", borderRadius: "8px", border: "1px solid var(--border)" }}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setNewServiceImage("");
                                                setServiceImagePreview("");
                                            }}
                                            style={{
                                                padding: "4px 8px",
                                                borderRadius: "6px",
                                                border: "1px solid var(--danger-border)",
                                                background: "var(--danger-bg)",
                                                color: "var(--danger)",
                                                fontSize: "11px",
                                                cursor: "pointer"
                                            }}
                                        >
                                            Remove Image
                                        </button>
                                    </div>
                                )}
                            </div>

                            <div style={{ marginBottom: "20px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Description & Service Highlights *
                                </label>
                                <textarea
                                    rows="3"
                                    required
                                    placeholder="Describe your service scope, materials used, hygiene protocols..."
                                    value={newServiceDescription}
                                    onChange={(e) => setNewServiceDescription(e.target.value)}
                                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px", resize: "vertical" }}
                                />
                            </div>

                            <div style={{ display: "flex", gap: "12px" }}>
                                <button
                                    type="button"
                                    onClick={() => setShowAddServiceModal(false)}
                                    style={{ flex: 1, padding: "12px", borderRadius: "10px", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", fontWeight: "700", cursor: "pointer" }}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={serviceActionLoading}
                                    style={{ flex: 2, padding: "12px", borderRadius: "10px", border: "none", background: "var(--primary)", color: "var(--on-primary)", fontWeight: "700", cursor: serviceActionLoading ? "not-allowed" : "pointer" }}
                                >
                                    {serviceActionLoading ? "Publishing..." : "Publish Service"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ================================
                EDIT SERVICE MODAL (MEMBER 2)
            ================================ */}
            {editingService && (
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
                        maxWidth: "520px",
                        width: "100%",
                        maxHeight: "90vh",
                        overflowY: "auto",
                        boxShadow: "0 20px 40px rgba(0, 0, 0, 0.2)",
                        border: "1px solid var(--border)",
                        position: "relative"
                    }}>
                        <button
                            type="button"
                            onClick={() => setEditingService(null)}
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
                            MODIFY SERVICE LISTING
                        </span>
                        <h2 style={{ margin: "4px 0 16px 0", color: "var(--text)" }}>
                            Edit Service
                        </h2>

                        {serviceActionError && (
                            <div style={{
                                padding: "10px 14px",
                                background: "var(--danger-bg)",
                                border: "1px solid var(--danger-border)",
                                borderRadius: "8px",
                                color: "var(--danger)",
                                fontSize: "13px",
                                marginBottom: "16px"
                            }}>
                                {serviceActionError}
                            </div>
                        )}

                        {serviceActionSuccess && (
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
                                ✓ {serviceActionSuccess}
                            </div>
                        )}

                        <form onSubmit={handleUpdateService}>
                            <div style={{ marginBottom: "14px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Service Title
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={editingService.service_name}
                                    onChange={(e) => setEditingService({ ...editingService, service_name: e.target.value })}
                                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                />
                            </div>

                            <div style={{ display: "flex", gap: "12px", marginBottom: "14px" }}>
                                <div style={{ flex: 1 }}>
                                    <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                        Price (₹)
                                    </label>
                                    <input
                                        type="number"
                                        required
                                        min="0"
                                        value={editingService.price}
                                        onChange={(e) => setEditingService({ ...editingService, price: e.target.value })}
                                        style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                    />
                                </div>
                                <div style={{ flex: 1 }}>
                                    <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                        Availability
                                    </label>
                                    <select
                                        value={editingService.availability ? "true" : "false"}
                                        onChange={(e) => setEditingService({ ...editingService, availability: e.target.value === "true" })}
                                        style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                    >
                                        <option value="true">Active (Accepting Bookings)</option>
                                        <option value="false">Paused (Unavailable)</option>
                                    </select>
                                </div>
                            </div>

                            <div style={{ marginBottom: "14px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Location
                                </label>
                                <input
                                    type="text"
                                    value={editingService.location || ""}
                                    onChange={(e) => setEditingService({ ...editingService, location: e.target.value })}
                                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                />
                            </div>

                            <div style={{ marginBottom: "14px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Service Image (Upload Real Work Photo)
                                </label>
                                <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                                    <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,image/gif"
                                        onChange={async (e) => {
                                            const file = e.target.files?.[0];
                                            if (file) {
                                                setServiceImageUploading(true);
                                                try {
                                                    const url = await handleUploadImageFile(file);
                                                    if (url) setEditingService({ ...editingService, image_url: url });
                                                } catch (err) {
                                                    alert(err.message || "Failed to upload image.");
                                                } finally {
                                                    setServiceImageUploading(false);
                                                }
                                            }
                                        }}
                                        style={{ fontSize: "13px", flex: 1 }}
                                    />
                                    {serviceImageUploading && <span style={{ fontSize: "12px", color: "var(--accent-text)" }}>Uploading...</span>}
                                </div>
                                {editingService.image_url && (
                                    <div style={{ marginTop: "10px", display: "flex", alignItems: "center", gap: "10px" }}>
                                        <img
                                            src={editingService.image_url}
                                            alt="Current service preview"
                                            style={{ width: "80px", height: "55px", objectFit: "cover", borderRadius: "8px", border: "1px solid var(--border)" }}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setEditingService({ ...editingService, image_url: null })}
                                            style={{
                                                padding: "4px 8px",
                                                borderRadius: "6px",
                                                border: "1px solid var(--danger-border)",
                                                background: "var(--danger-bg)",
                                                color: "var(--danger)",
                                                fontSize: "11px",
                                                cursor: "pointer"
                                            }}
                                        >
                                            Remove Image
                                        </button>
                                    </div>
                                )}
                            </div>

                            <div style={{ marginBottom: "20px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Description
                                </label>
                                <textarea
                                    rows="3"
                                    value={editingService.description || ""}
                                    onChange={(e) => setEditingService({ ...editingService, description: e.target.value })}
                                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px", resize: "vertical" }}
                                />
                            </div>

                            <div style={{ display: "flex", gap: "12px" }}>
                                <button
                                    type="button"
                                    onClick={() => setEditingService(null)}
                                    style={{ flex: 1, padding: "12px", borderRadius: "10px", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", fontWeight: "700", cursor: "pointer" }}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={serviceActionLoading}
                                    style={{ flex: 2, padding: "12px", borderRadius: "10px", border: "none", background: "var(--primary)", color: "var(--on-primary)", fontWeight: "700", cursor: serviceActionLoading ? "not-allowed" : "pointer" }}
                                >
                                    {serviceActionLoading ? "Saving Changes..." : "Save Changes"}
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
                            ORDER SPECIFICATION & CUSTOMER INFO
                        </span>
                        <h2 style={{ margin: "4px 0 16px 0", color: "var(--text)" }}>
                            {selectedBookingDetails.services?.service_name}
                        </h2>

                        <div style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "14px" }}>
                            <div>
                                <span style={{ color: "var(--text-3)" }}>Customer Name:</span>
                                <div style={{ fontWeight: "700", color: "var(--text)" }}>
                                    {selectedBookingDetails.customer?.full_name || "Valued Client"}
                                </div>
                            </div>

                            <div>
                                <span style={{ color: "var(--text-3)" }}>Customer Contact:</span>
                                <div style={{ color: "var(--text)" }}>
                                    <Icon name="Phone" /> {selectedBookingDetails.customer?.phone || "Phone provided on dispatch"} · <Icon name="Mail" /> {selectedBookingDetails.customer?.email || "Email on file"}
                                </div>
                            </div>

                            <div>
                                <span style={{ color: "var(--text-3)" }}>Service Delivery Address:</span>
                                <div style={{ color: "var(--text)", fontWeight: "600" }}>
                                    <Icon name="MapPin" /> {selectedBookingDetails.address}
                                </div>
                            </div>

                            <div>
                                <span style={{ color: "var(--text-3)" }}>Scheduled Slot:</span>
                                <div style={{ fontWeight: "700", color: "var(--text)" }}>
                                    <Icon name="Calendar" /> {selectedBookingDetails.booking_date} at {selectedBookingDetails.booking_time}
                                </div>
                            </div>

                            <div style={{ borderTop: "1px solid var(--border)", paddingTop: "12px", display: "flex", justifyContent: "space-between" }}>
                                <span style={{ fontWeight: "700", color: "var(--text)" }}>Amount Due:</span>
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

            {/* ================================
                PROFILE MODAL
            ================================ */}
            {showProfileModal && (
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
                        maxWidth: "460px",
                        width: "100%",
                        boxShadow: "0 20px 40px rgba(0, 0, 0, 0.15)",
                        border: "1px solid var(--border)",
                        position: "relative"
                    }}>
                        <button
                            type="button"
                            onClick={() => setShowProfileModal(false)}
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

                        <div style={{ marginBottom: "20px" }}>
                            <span style={{ fontSize: "11px", fontWeight: "700", color: "var(--accent-text)", textTransform: "uppercase" }}>
                                Provider Profile
                            </span>
                            <h2 style={{ margin: "4px 0 0 0", color: "var(--text)" }}>
                                {user?.isProfileBuilt ? "Edit Provider Profile" : "Build Provider Profile"}
                            </h2>
                        </div>

                        {profileError && (
                            <div style={{
                                padding: "10px 14px",
                                background: "var(--danger-bg)",
                                border: "1px solid var(--danger-border)",
                                borderRadius: "8px",
                                color: "var(--danger)",
                                fontSize: "13px",
                                marginBottom: "16px"
                            }}>
                                {profileError}
                            </div>
                        )}

                        {profileSuccess && (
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
                                ✓ {profileSuccess}
                            </div>
                        )}

                        <form onSubmit={handleSaveProfile}>
                            <div style={{ marginBottom: "14px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Full Name / Business Name
                                </label>
                                <input
                                    type="text"
                                    value={profileName}
                                    onChange={(e) => setProfileName(e.target.value)}
                                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                />
                            </div>

                            <div style={{ marginBottom: "14px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Contact Phone
                                </label>
                                <input
                                    type="tel"
                                    value={profilePhone}
                                    onChange={(e) => setProfilePhone(e.target.value)}
                                    placeholder="+91 98765 43210"
                                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                />
                            </div>

                            <div style={{ padding: "14px", background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: "12px", marginBottom: "20px" }}>
                                <div style={{ fontSize: "12px", fontWeight: "700", color: "var(--text-2)", marginBottom: "10px", textTransform: "uppercase" }}>
                                    <Icon name="MapPin" /> Primary Service Base Location
                                </div>

                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                                    <div>
                                        <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                            Base City *
                                        </label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="e.g. Kottayam, Bengaluru"
                                            value={profileCity}
                                            onChange={(e) => setProfileCity(e.target.value)}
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
                                            value={profileState}
                                            onChange={(e) => setProfileState(e.target.value)}
                                            style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px", background: "var(--surface)" }}
                                        />
                                    </div>
                                </div>

                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                                    <div>
                                        <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                            PIN Code
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="e.g. 686001"
                                            value={profilePincode}
                                            onChange={(e) => setProfilePincode(e.target.value)}
                                            style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px", background: "var(--surface)" }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                            Country
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="India"
                                            value={profileCountry}
                                            onChange={(e) => setProfileCountry(e.target.value)}
                                            style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px", background: "var(--surface)" }}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "var(--text)", marginBottom: "4px" }}>
                                        Workshop / Office Base Address
                                    </label>
                                    <textarea
                                        rows="2"
                                        value={profileAddress}
                                        onChange={(e) => setProfileAddress(e.target.value)}
                                        placeholder="Enter your street/shop address..."
                                        style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "13px", background: "var(--surface)", resize: "vertical" }}
                                    />
                                </div>
                            </div>

                            <div style={{ display: "flex", gap: "12px" }}>
                                <button
                                    type="button"
                                    onClick={() => setShowProfileModal(false)}
                                    style={{ flex: 1, padding: "12px", borderRadius: "10px", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", fontWeight: "700", cursor: "pointer" }}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={profileLoading}
                                    style={{ flex: 2, padding: "12px", borderRadius: "10px", border: "none", background: "var(--primary)", color: "var(--on-primary)", fontWeight: "700", cursor: profileLoading ? "not-allowed" : "pointer" }}
                                >
                                    {profileLoading ? "Saving..." : "Save Profile"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ================================
                FEATURE 4: ADD PORTFOLIO MODAL
            ================================ */}
            {showAddPortfolioModal && (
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
                        maxWidth: "500px",
                        width: "100%",
                        boxShadow: "0 20px 40px rgba(0, 0, 0, 0.2)",
                        border: "1px solid var(--border)",
                        position: "relative"
                    }}>
                        <button
                            type="button"
                            onClick={() => setShowAddPortfolioModal(false)}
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
                            PORTFOLIO SHOWCASE
                        </span>
                        <h2 style={{ margin: "4px 0 16px 0", color: "var(--text)" }}>
                            Upload Work Photo
                        </h2>

                        <form onSubmit={handleAddPortfolioItem}>
                            <div style={{ marginBottom: "16px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Select Real Work Image *
                                </label>
                                <input
                                    type="file"
                                    required
                                    accept="image/jpeg,image/png,image/webp,image/gif"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) {
                                            setPortfolioFile(file);
                                            setPortfolioPreview(URL.createObjectURL(file));
                                        }
                                    }}
                                    style={{ width: "100%", fontSize: "13px" }}
                                />
                                {portfolioPreview && (
                                    <div style={{ marginTop: "12px", height: "160px", borderRadius: "10px", overflow: "hidden", border: "1px solid var(--border)" }}>
                                        <img src={portfolioPreview} alt="Preview" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                    </div>
                                )}
                            </div>

                            <div style={{ marginBottom: "16px" }}>
                                <label style={{ display: "block", fontSize: "13px", fontWeight: "700", color: "var(--text)", marginBottom: "6px" }}>
                                    Caption / Description of Work
                                </label>
                                <input
                                    type="text"
                                    placeholder="e.g. Bridal blouse with heavy zari thread embroidery..."
                                    value={portfolioCaption}
                                    onChange={(e) => setPortfolioCaption(e.target.value)}
                                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--border)", fontSize: "14px" }}
                                />
                            </div>

                            <div style={{ marginBottom: "20px", display: "flex", alignItems: "center", gap: "8px" }}>
                                <input
                                    type="checkbox"
                                    id="portfolioPrimaryCheck"
                                    checked={portfolioIsPrimary}
                                    onChange={(e) => setPortfolioIsPrimary(e.target.checked)}
                                    style={{ width: "16px", height: "16px", cursor: "pointer" }}
                                />
                                <label htmlFor="portfolioPrimaryCheck" style={{ fontSize: "13px", fontWeight: "600", color: "var(--text)", cursor: "pointer" }}>
                                    Set as primary portfolio cover image
                                </label>
                            </div>

                            <div style={{ display: "flex", gap: "12px" }}>
                                <button
                                    type="button"
                                    onClick={() => setShowAddPortfolioModal(false)}
                                    style={{ flex: 1, padding: "12px", borderRadius: "10px", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", fontWeight: "700", cursor: "pointer" }}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={portfolioActionLoading}
                                    style={{ flex: 2, padding: "12px", borderRadius: "10px", border: "none", background: "var(--primary)", color: "var(--on-primary)", fontWeight: "700", cursor: portfolioActionLoading ? "not-allowed" : "pointer" }}
                                >
                                    {portfolioActionLoading ? "Uploading..." : "Publish to Portfolio"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ================================
                FEATURE 2: IDENTITY VERIFICATION MODAL
            ================================ */}
            <VerificationModal
                isOpen={showVerificationModal}
                onClose={() => setShowVerificationModal(false)}
                onVerificationUpdated={(isVerified) => {
                    updateUser({ is_verified: isVerified });
                }}
            />
        </div>
    );
}

export default ProviderDashboard;