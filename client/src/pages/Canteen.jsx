import React, { useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import {
  Armchair,
  Award,
  Banknote,
  Building2,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Lock,
  Mail,
  MapPin,
  Phone,
  Plus,
  Popcorn,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  User,
  UtensilsCrossed,
} from "lucide-react";
import api, { API_BASE_URL } from "../services/api";
import { useAuth } from "../context/AuthContext";

const EMPTY_CANTEEN_ITEM = {
  name: "",
  category: "Snacks",
  price: 150,
  imageUrl: "",
  description: "",
  isPopcornBucketReward: false,
};

const ORDER_STATUS_META = {
  RECEIVED: {
    label: "Order Received",
    badge: "border-sky-600/30 bg-sky-100 text-sky-900",
  },
  PREPARING: {
    label: "Preparing",
    badge: "border-amber-600/30 bg-amber-100 text-amber-900",
  },
  READY: {
    label: "Ready for Delivery",
    badge: "border-violet-600/30 bg-violet-100 text-violet-900",
  },
  DELIVERED: {
    label: "Delivered to Seat",
    badge: "border-emerald-600/30 bg-emerald-100 text-emerald-900",
  },
  CANCELLED: {
    label: "Cancelled",
    badge: "border-rose-600/30 bg-rose-100 text-rose-900",
  },
};

const Canteen = () => {
  const { user, refreshProfile } = useAuth();
  const isManager = user?.role === "manager";
  const isPendingCanteenAdmin = user?.role === "canteen_admin" && !user?.isApproved;
  const isCanteenStaff =
    isManager ||
    ((user?.role === "admin" || user?.role === "canteen_admin") && Boolean(user?.isApproved));

  const [activeTab, setActiveTab] = useState(() => (isCanteenStaff ? "orders" : "menu"));

  const [theatres, setTheatres] = useState([]);
  const [allowedTheatres, setAllowedTheatres] = useState([]);
  const [selectedTheatreId, setSelectedTheatreId] = useState("");

  const [items, setItems] = useState([]);
  const [loyalty, setLoyalty] = useState(null);
  const [canOrderFood, setCanOrderFood] = useState(false);
  const [bookings, setBookings] = useState([]);
  const [selectedBooking, setSelectedBooking] = useState("");
  const [cart, setCart] = useState({});
  const [paymentMode, setPaymentMode] = useState("ONLINE");

  const [myOrders, setMyOrders] = useState([]);
  const [manageOrders, setManageOrders] = useState([]);
  const [ordersTheatreFilter, setOrdersTheatreFilter] = useState("ALL");
  const [ordersStatusFilter, setOrdersStatusFilter] = useState("ALL");
  const [orderSearch, setOrderSearch] = useState("");
  const [updatingOrderId, setUpdatingOrderId] = useState("");

  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [placingOrder, setPlacingOrder] = useState(false);

  const [newItem, setNewItem] = useState(EMPTY_CANTEEN_ITEM);

  const [requestTheatreId, setRequestTheatreId] = useState("");
  const [submittingRequest, setSubmittingRequest] = useState(false);

  useEffect(() => {
    if (isCanteenStaff && user?.role === "canteen_admin") {
      setActiveTab("orders");
    }
  }, [isCanteenStaff, user?.role]);

  const loadCanteen = async (theatreIdOverride = selectedTheatreId) => {
    try {
      setErrorMsg("");
      const params = {};
      if (theatreIdOverride) params.theatreId = theatreIdOverride;
      if (isCanteenStaff) params.includeUnavailable = "true";

      const [{ data }, myRes] = await Promise.all([
        api.get("/canteen/items", { params }),
        api.get("/canteen/orders/my").catch(() => ({ data: [] })),
      ]);

      const theatreList = Array.isArray(data.theatres) ? data.theatres : [];
      const staffTheatres = Array.isArray(data.allowedTheatres) ? data.allowedTheatres : [];
      const bookingList = Array.isArray(data.bookings) ? data.bookings : [];

      setTheatres(theatreList);
      setAllowedTheatres(staffTheatres);
      setItems(Array.isArray(data.items) ? data.items : []);
      setLoyalty(data.loyalty || null);
      setCanOrderFood(Boolean(data.canOrderFood));
      setBookings(bookingList);
      setMyOrders(Array.isArray(myRes.data) ? myRes.data : []);

      if (data.activeTheatreId && data.activeTheatreId !== selectedTheatreId) {
        setSelectedTheatreId(data.activeTheatreId);
      } else if (!selectedTheatreId && theatreList[0]?._id) {
        setSelectedTheatreId(String(theatreList[0]._id));
      }

      if (!requestTheatreId && theatreList[0]?._id) {
        setRequestTheatreId(String(theatreList[0]._id));
      }

      if (bookingList[0]?._id) {
        setSelectedBooking((prev) =>
          prev && bookingList.some((b) => String(b._id) === String(prev))
            ? prev
            : String(bookingList[0]._id)
        );
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to load canteen menu.");
    }
  };

  const loadManagedOrders = async () => {
    if (!isCanteenStaff) return;
    try {
      const params = {};
      if (ordersTheatreFilter && ordersTheatreFilter !== "ALL") {
        params.theatreId = ordersTheatreFilter;
      }
      if (ordersStatusFilter && ordersStatusFilter !== "ALL") {
        params.status = ordersStatusFilter;
      }
      const { data } = await api.get("/canteen/orders/manage", { params });
      setManageOrders(Array.isArray(data.orders) ? data.orders : []);
      if (Array.isArray(data.allowedTheatres)) {
        setAllowedTheatres(data.allowedTheatres);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to load incoming canteen orders.");
    }
  };

  useEffect(() => {
    loadCanteen(selectedTheatreId);
  }, [selectedTheatreId, isCanteenStaff]);

  useEffect(() => {
    if (isCanteenStaff) {
      loadManagedOrders();
    }
  }, [isCanteenStaff, ordersTheatreFilter, ordersStatusFilter]);

  useEffect(() => {
    if (!user) return;
    const socketBase = String(API_BASE_URL || "http://localhost:5000").replace(/\/api\/?$/, "");
    const token = localStorage.getItem("imovies_token");
    const socket = io(socketBase, {
      auth: token ? { token } : undefined,
    });

    if (isCanteenStaff) {
      const ids = allowedTheatres.map((t) => String(t._id));
      socket.emit("join_canteen", ids);
      socket.on("canteen:new_order", (incoming) => {
        if (!incoming?._id) return;
        setManageOrders((prev) => {
          if (prev.some((o) => String(o._id) === String(incoming._id))) return prev;
          return [incoming, ...prev];
        });
      });
      socket.on("canteen:order_updated", (updated) => {
        if (!updated?._id) return;
        setManageOrders((prev) =>
          prev.map((o) => (String(o._id) === String(updated._id) ? updated : o))
        );
      });
    }

    socket.on("canteen:order_updated", (updated) => {
      if (!updated?._id) return;
      setMyOrders((prev) =>
        prev.map((o) => (String(o._id) === String(updated._id) ? updated : o))
      );
    });

    return () => {
      socket.disconnect();
    };
  }, [user, isCanteenStaff, allowedTheatres]);

  const activeBookingObj = useMemo(
    () => bookings.find((b) => String(b._id) === String(selectedBooking)) || null,
    [bookings, selectedBooking]
  );

  const activeTheatreObj = useMemo(
    () => theatres.find((t) => String(t._id) === String(selectedTheatreId)) || null,
    [theatres, selectedTheatreId]
  );

  const staffManagedTheatreIds = useMemo(
    () => new Set(allowedTheatres.map((t) => String(t._id))),
    [allowedTheatres]
  );

  const canManageSelectedTheatre =
    isManager || (selectedTheatreId && staffManagedTheatreIds.has(String(selectedTheatreId)));

  const handleSelectBooking = (bookingId) => {
    setSelectedBooking(bookingId);
    const chosen = bookings.find((b) => String(b._id) === String(bookingId));
    if (chosen?.theatreId && String(chosen.theatreId) !== String(selectedTheatreId)) {
      setCart({});
      setSelectedTheatreId(String(chosen.theatreId));
    }
  };

  const handleSelectTheatre = (theatreId) => {
    if (String(theatreId) === String(selectedTheatreId)) return;
    setCart({});
    setSelectedTheatreId(theatreId);
    const matchingBooking = bookings.find((b) => String(b.theatreId) === String(theatreId));
    if (matchingBooking) {
      setSelectedBooking(String(matchingBooking._id));
    }
  };

  const updateQty = (itemId, delta) => {
    setCart((prev) => {
      const next = Math.max(0, (prev[itemId] || 0) + delta);
      const copy = { ...prev };
      if (next === 0) delete copy[itemId];
      else copy[itemId] = next;
      return copy;
    });
  };

  const visibleMenuItems = useMemo(
    () => (activeTab === "manage" ? items : items.filter((i) => i.available !== false)),
    [items, activeTab]
  );

  const subtotal = items.reduce((sum, item) => sum + item.price * (cart[item._id] || 0), 0);
  const discount36 = loyalty?.eligible ? Math.round(subtotal * 0.36) : 0;
  const cashFee = paymentMode === "CASH" && subtotal > 0 ? 13 : 0;
  const finalTotal = Math.max(0, subtotal - discount36 + cashFee);

  const bookingMatchesSelectedTheatre =
    !activeBookingObj?.theatreId ||
    !selectedTheatreId ||
    String(activeBookingObj.theatreId) === String(selectedTheatreId);

  const handlePlaceOrder = async () => {
    const orderItems = Object.entries(cart).map(([itemId, qty]) => ({ itemId, qty }));
    if (orderItems.length === 0 || placingOrder) return;
    setErrorMsg("");
    setStatusMsg("");
    setPlacingOrder(true);
    try {
      const { data } = await api.post("/canteen/orders", {
        bookingId: selectedBooking,
        items: orderItems,
        paymentMode,
      });
      setCart({});
      if (data.order) {
        setMyOrders((prev) => [data.order, ...prev]);
        if (isCanteenStaff) {
          setManageOrders((prev) =>
            prev.some((o) => String(o._id) === String(data.order._id))
              ? prev
              : [data.order, ...prev]
          );
        }
      }
      setStatusMsg(
        `Order ${data.order.orderCode || ""} placed (${data.order.paymentMode}) for ${
          data.order.theatreName
        } — Seats ${(data.order.seats || []).join(", ")}! Paid ₹${data.order.finalAmount}${
          data.order.popcornBucketIncluded ? ` + Free ${data.order.popcornBucketIncluded}!` : ""
        }`
      );
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to place canteen order.");
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    try {
      await api.post("/canteen/items", {
        ...newItem,
        theatreId: selectedTheatreId,
        name: newItem.name.trim(),
        imageUrl: newItem.imageUrl.trim(),
        description: newItem.description.trim(),
      });
      setNewItem(EMPTY_CANTEEN_ITEM);
      setStatusMsg(`Published item to ${activeTheatreObj?.theatreName || "theatre"} canteen.`);
      loadCanteen(selectedTheatreId);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to publish canteen item.");
    }
  };

  const handleToggleItemAvailability = async (item) => {
    setErrorMsg("");
    try {
      await api.patch(`/canteen/items/${item._id}`, { available: !item.available });
      loadCanteen(selectedTheatreId);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to update item availability.");
    }
  };

  const handleDeleteItem = async (itemId) => {
    setErrorMsg("");
    try {
      await api.delete(`/canteen/items/${itemId}`);
      loadCanteen(selectedTheatreId);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to remove canteen item.");
    }
  };

  const handleUpdateOrderStatus = async (orderId, nextStatus) => {
    setErrorMsg("");
    setUpdatingOrderId(orderId);
    try {
      const { data } = await api.patch(`/canteen/orders/${orderId}/status`, {
        status: nextStatus,
      });
      if (data?.order) {
        setManageOrders((prev) =>
          prev.map((o) => (String(o._id) === String(orderId) ? data.order : o))
        );
      }
      setStatusMsg(`Order ${data?.order?.orderCode || ""} updated to ${nextStatus}.`);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to update order status.");
    } finally {
      setUpdatingOrderId("");
    }
  };

  const handleRequestCanteenAdmin = async (e) => {
    e.preventDefault();
    if (!requestTheatreId || submittingRequest) return;
    setErrorMsg("");
    setStatusMsg("");
    setSubmittingRequest(true);
    try {
      const { data } = await api.post("/auth/request-canteen-admin", {
        theatreId: requestTheatreId,
      });
      await refreshProfile?.();
      setStatusMsg(data.message);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to submit Canteen Admin request.");
    } finally {
      setSubmittingRequest(false);
    }
  };

  const filteredManagedOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return manageOrders.filter((ord) => {
      if (!q) return true;
      const customerName = String(ord.customerName || ord.user?.username || "").toLowerCase();
      const customerEmail = String(ord.customerEmail || ord.user?.email || "").toLowerCase();
      const seats = (ord.seats || ord.booking?.seats || []).join(" ").toLowerCase();
      const orderCode = String(ord.orderCode || "").toLowerCase();
      const bookingCode = String(ord.booking?.bookingId || "").toLowerCase();
      const movieTitle = String(ord.movieTitle || ord.booking?.movieTitle || "").toLowerCase();
      const screen = String(ord.screenName || "").toLowerCase();
      const itemNames = (ord.items || []).map((i) => i.name).join(" ").toLowerCase();
      return (
        customerName.includes(q) ||
        customerEmail.includes(q) ||
        seats.includes(q) ||
        orderCode.includes(q) ||
        bookingCode.includes(q) ||
        movieTitle.includes(q) ||
        screen.includes(q) ||
        itemNames.includes(q)
      );
    });
  }, [manageOrders, orderSearch]);

  const activeQueueCount = useMemo(
    () =>
      manageOrders.filter((o) =>
        ["RECEIVED", "PREPARING", "READY"].includes(String(o.status || "").toUpperCase())
      ).length,
    [manageOrders]
  );

  return (
    <div className="min-h-screen bg-[#FFFDF9] text-[#2B1E16]">
      <div className="mx-auto max-w-6xl px-4 py-8">
        {/* Warm Butter-Gold & Sand Hero Banner */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#EADBC1] bg-gradient-to-r from-[#F6D365] via-[#F9E396] to-[#F7EEDB] p-6 shadow-sm">
          <div>
            <span className="inline-block rounded-full bg-[#A8641D]/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#8C5115]">
              Per-Theatre Canteen • Live Seat Delivery
            </span>
            <h1 className="mt-1.5 flex items-center gap-2 text-2xl font-black tracking-tight text-[#2B1E16] sm:text-3xl">
              <Popcorn className="h-7 w-7 text-[#A8641D]" />
              iMovies Pro <span className="text-[#A8641D]">Cinema Canteen</span>
            </h1>
            <p className="mt-1 text-xs font-medium text-[#5C4634]">
              Every theatre runs its own dedicated canteen menu &amp; live seat-delivery order counter.
            </p>
          </div>

          {loyalty && (
            <div className="rounded-2xl border border-[#E2C89D] bg-[#FFFDF9]/90 px-4 py-3 text-xs shadow-sm backdrop-blur-sm">
              <p className="flex items-center gap-1.5 font-extrabold text-[#A8641D]">
                <Award className="h-4 w-4 text-[#D9822B]" /> 7 Movies in 57 Days Reward:{" "}
                {loyalty.moviesWatchedIn57Days}/{loyalty.requiredMovies}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[#5C4634]">
                {loyalty.eligible
                  ? `ACTIVE: 36% Off + Free ${loyalty.popcornBucketReward}`
                  : `Watch ${loyalty.requiredMovies - loyalty.moviesWatchedIn57Days} more movie(s) within 57 days for 36% off + Popcorn Bucket!`}
              </p>
            </div>
          )}
        </div>

        {/* Pending Canteen Admin Approval Banner */}
        {isPendingCanteenAdmin && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/40 bg-[#F7EEDB] px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#A8641D]/15 text-[#A8641D]">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-[#2B1E16]">
                  Canteen Admin Request Pending Manager Approval
                </p>
                <p className="text-xs text-[#6B533E]">
                  Requested Theatre:{" "}
                  <strong>{user?.theatreRequestName || user?.theatreName || "Partner Cinema"}</strong>.
                  Once approved by the Head Manager, you can receive orders and manage this theatre&apos;s canteen.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await refreshProfile?.();
                loadCanteen(selectedTheatreId);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#A8641D] px-4 py-2 text-xs font-bold text-white hover:bg-[#8C5115]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Check Approval Status
            </button>
          </div>
        )}

        {/* Staff Console Navigation Tabs */}
        {isCanteenStaff && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EADBC1] bg-[#F7EEDB] p-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("orders")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  activeTab === "orders"
                    ? "bg-[#A8641D] text-white shadow-sm"
                    : "bg-[#FFFDF9] text-[#5C4634] hover:bg-[#EADBC1]/50"
                }`}
              >
                <ChefHat className="h-4 w-4" />
                Receive Orders ({activeQueueCount} Active)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("manage")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  activeTab === "manage"
                    ? "bg-[#A8641D] text-white shadow-sm"
                    : "bg-[#FFFDF9] text-[#5C4634] hover:bg-[#EADBC1]/50"
                }`}
              >
                <UtensilsCrossed className="h-4 w-4" />
                Manage Theatre Menu
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("menu")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  activeTab === "menu"
                    ? "bg-[#A8641D] text-white shadow-sm"
                    : "bg-[#FFFDF9] text-[#5C4634] hover:bg-[#EADBC1]/50"
                }`}
              >
                <ShoppingBag className="h-4 w-4" />
                Customer Order View
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs font-bold text-[#6B533E]">
              <ShieldCheck className="h-4 w-4 text-[#A8641D]" />
              <span>
                {isManager
                  ? "Head Manager (All Theatres)"
                  : `${user?.role === "canteen_admin" ? "Canteen Admin" : "Theatre Admin"}: ${
                      allowedTheatres.map((t) => t.theatreName).join(", ") ||
                      user?.theatreName ||
                      "Assigned Theatre"
                    }`}
              </span>
            </div>
          </div>
        )}

        {statusMsg && (
          <div className="mb-6 rounded-2xl border border-[#D4B483] bg-[#F7EEDB] px-4 py-3 text-xs font-bold text-[#7A4410]">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mb-6 rounded-2xl border border-red-400/50 bg-red-50 px-4 py-3 text-xs font-bold text-red-700">
            {errorMsg}
          </div>
        )}

        {/* TAB 1: LIVE CANTEEN ADMIN ORDER RECEIVING CONSOLE */}
        {isCanteenStaff && activeTab === "orders" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#EADBC1] bg-[#F7EEDB] p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative min-w-[230px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C735B]" />
                  <input
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search customer, seat (e.g. B3), order ID..."
                    className="w-full rounded-xl border border-[#E2C89D] bg-[#FFFDF9] py-2 pl-8 pr-3 text-xs text-[#2B1E16] placeholder-[#9C846C] outline-none focus:border-[#A8641D]"
                  />
                </div>

                <select
                  value={ordersTheatreFilter}
                  onChange={(e) => setOrdersTheatreFilter(e.target.value)}
                  aria-label="Filter orders by theatre"
                  className="rounded-xl border border-[#E2C89D] bg-[#FFFDF9] px-3 py-2 text-xs font-bold text-[#2B1E16] outline-none focus:border-[#A8641D]"
                >
                  <option value="ALL">
                    {isManager ? "All Theatres" : "All My Assigned Theatres"}
                  </option>
                  {allowedTheatres.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.theatreName} ({t.city})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {["ALL", "RECEIVED", "PREPARING", "READY", "DELIVERED", "CANCELLED"].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOrdersStatusFilter(st)}
                    className={`rounded-xl px-3 py-1.5 text-[11px] font-bold transition ${
                      ordersStatusFilter === st
                        ? "bg-[#A8641D] text-white"
                        : "border border-[#E2C89D] bg-[#FFFDF9] text-[#5C4634] hover:bg-[#EADBC1]/40"
                    }`}
                  >
                    {st}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={loadManagedOrders}
                  title="Refresh orders"
                  className="ml-1 inline-flex items-center gap-1 rounded-xl border border-[#E2C89D] bg-[#FFFDF9] px-3 py-1.5 text-[11px] font-bold text-[#5C4634] hover:border-[#A8641D]"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </button>
              </div>
            </div>

            {filteredManagedOrders.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#D4B483] bg-[#F7EEDB]/70 p-12 text-center">
                <ChefHat className="mx-auto mb-3 h-10 w-10 text-[#B8925A]" />
                <h2 className="text-base font-extrabold text-[#2B1E16]">
                  No Canteen Orders Match This View
                </h2>
                <p className="mt-1 text-xs text-[#6B533E]">
                  New orders from customers seated in your theatre appear here automatically in real time.
                </p>
              </div>
            ) : (
              <div className="grid gap-4">
                {filteredManagedOrders.map((ord) => {
                  const statusInfo =
                    ORDER_STATUS_META[String(ord.status || "RECEIVED").toUpperCase()] ||
                    ORDER_STATUS_META.RECEIVED;
                  const seats =
                    Array.isArray(ord.seats) && ord.seats.length > 0
                      ? ord.seats
                      : ord.booking?.seats || [];
                  const customerName = ord.customerName || ord.user?.username || "Customer";
                  const customerEmail = ord.customerEmail || ord.user?.email || "";
                  const customerPhone = ord.customerPhone || ord.user?.phone || "";
                  const movieTitle = ord.movieTitle || ord.booking?.movieTitle || "Movie Show";
                  const theatreName =
                    ord.theatreName || ord.booking?.theatreName || "Theatre Canteen";
                  const showdate = ord.showdate || ord.booking?.showdate || "";
                  const showtime = ord.showtime || ord.booking?.showtime || "";

                  return (
                    <div
                      key={ord._id}
                      className="rounded-3xl border border-[#EADBC1] bg-[#F7EEDB] p-5 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EADBC1] pb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-[#2B1E16] px-2.5 py-1 font-mono text-xs font-extrabold text-[#F9E396]">
                            {ord.orderCode || String(ord._id).slice(-6).toUpperCase()}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#D4B483] bg-[#FFFDF9] px-3 py-0.5 text-[11px] font-bold text-[#7A4410]">
                            <Building2 className="h-3.5 w-3.5" /> {theatreName}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${statusInfo.badge}`}
                          >
                            {statusInfo.label}
                          </span>
                        </div>

                        <span className="flex items-center gap-1 text-[11px] font-semibold text-[#6B533E]">
                          <Clock className="h-3.5 w-3.5" />
                          {ord.createdAt
                            ? new Date(ord.createdAt).toLocaleString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : ""}
                        </span>
                      </div>

                      <div className="mt-4 grid gap-4 md:grid-cols-3">
                        {/* 1. WHO ORDERED */}
                        <div className="rounded-2xl border border-[#EADBC1] bg-[#FFFDF9] p-3.5 text-xs">
                          <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#8C735B]">
                            Ordered By (Customer)
                          </p>
                          <p className="flex items-center gap-1.5 text-sm font-extrabold text-[#2B1E16]">
                            <User className="h-4 w-4 text-[#A8641D]" /> {customerName}
                          </p>
                          {customerPhone && (
                            <p className="mt-1 flex items-center gap-1.5 text-[#5C4634]">
                              <Phone className="h-3.5 w-3.5 text-[#A8641D]" /> {customerPhone}
                            </p>
                          )}
                          {customerEmail && (
                            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[#6B533E]">
                              <Mail className="h-3.5 w-3.5 text-[#A8641D]" /> {customerEmail}
                            </p>
                          )}
                          {ord.booking?.bookingId && (
                            <p className="mt-2 font-mono text-[11px] font-bold text-[#7A4410]">
                              Ticket: {ord.booking.bookingId}
                            </p>
                          )}
                        </div>

                        {/* 2. WHERE SEATED */}
                        <div className="rounded-2xl border border-[#EADBC1] bg-[#FFFDF9] p-3.5 text-xs">
                          <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#8C735B]">
                            Delivery Seat &amp; Screen Location
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Armchair className="h-4 w-4 text-[#A8641D]" />
                            {seats.length > 0 ? (
                              seats.map((s) => (
                                <span
                                  key={s}
                                  className="rounded-lg bg-[#A8641D] px-2.5 py-0.5 text-xs font-black text-white"
                                >
                                  Seat {s}
                                </span>
                              ))
                            ) : (
                              <span className="font-bold text-[#2B1E16]">General Seat</span>
                            )}
                          </div>
                          <p className="mt-2 font-bold text-[#2B1E16]">
                            {ord.screenName || "Main Screen"}
                          </p>
                          <p className="mt-0.5 text-[#5C4634]">
                            {movieTitle} {showdate || showtime ? `• ${showdate} ${showtime}` : ""}
                          </p>
                        </div>

                        {/* 3. WHICH ITEMS ORDERED */}
                        <div className="rounded-2xl border border-[#EADBC1] bg-[#FFFDF9] p-3.5 text-xs">
                          <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#8C735B]">
                            Items Ordered &amp; Payment
                          </p>
                          <ul className="space-y-1 text-[#2B1E16]">
                            {(ord.items || []).map((it, idx) => (
                              <li key={idx} className="flex justify-between font-semibold">
                                <span>
                                  {it.qty}× {it.name}
                                </span>
                                <span>₹{Number(it.price || 0) * Number(it.qty || 1)}</span>
                              </li>
                            ))}
                          </ul>
                          {ord.popcornBucketIncluded && (
                            <p className="mt-1.5 rounded-lg bg-[#F9E396]/60 px-2 py-1 text-[11px] font-bold text-[#7A4410]">
                              + Free {ord.popcornBucketIncluded} (7-in-57 Reward)
                            </p>
                          )}
                          <div className="mt-2 flex items-center justify-between border-t border-[#EADBC1] pt-2 font-black text-[#2B1E16]">
                            <span>
                              {ord.paymentMode === "CASH" ? "Collect Cash" : "Paid Online"}
                            </span>
                            <span className="text-sm">₹{ord.finalAmount}</span>
                          </div>
                        </div>
                      </div>

                      {/* STATUS CONTROLS */}
                      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                        {ord.status === "RECEIVED" && (
                          <button
                            type="button"
                            disabled={updatingOrderId === ord._id}
                            onClick={() => handleUpdateOrderStatus(ord._id, "PREPARING")}
                            className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                          >
                            Start Preparing
                          </button>
                        )}
                        {(ord.status === "RECEIVED" || ord.status === "PREPARING") && (
                          <button
                            type="button"
                            disabled={updatingOrderId === ord._id}
                            onClick={() => handleUpdateOrderStatus(ord._id, "READY")}
                            className="rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-50"
                          >
                            Mark Ready
                          </button>
                        )}
                        {ord.status !== "DELIVERED" && ord.status !== "CANCELLED" && (
                          <button
                            type="button"
                            disabled={updatingOrderId === ord._id}
                            onClick={() => handleUpdateOrderStatus(ord._id, "DELIVERED")}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Mark Delivered to Seat
                          </button>
                        )}
                        {ord.status !== "DELIVERED" && ord.status !== "CANCELLED" && (
                          <button
                            type="button"
                            disabled={updatingOrderId === ord._id}
                            onClick={() => handleUpdateOrderStatus(ord._id, "CANCELLED")}
                            className="rounded-xl border border-rose-500/40 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* THEATRE SELECTOR BAR (For Menu Management & Customer Menu View) */}
        {(!isCanteenStaff || activeTab !== "orders") && (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EADBC1] bg-[#F7EEDB] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <MapPin className="h-4 w-4 text-[#A8641D]" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#5C4634]">
                  Theatre Canteen:
                </span>
                <select
                  value={selectedTheatreId}
                  onChange={(e) => handleSelectTheatre(e.target.value)}
                  className="rounded-xl border border-[#E2C89D] bg-[#FFFDF9] px-3 py-1.5 text-xs font-bold text-[#2B1E16] outline-none focus:border-[#A8641D]"
                >
                  {(activeTab === "manage" && !isManager && allowedTheatres.length > 0
                    ? allowedTheatres
                    : theatres
                  ).map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.theatreName} ({t.city})
                    </option>
                  ))}
                </select>
              </div>
              {activeTheatreObj && (
                <span className="text-xs font-semibold text-[#6B533E]">
                  Viewing separate menu for <strong>{activeTheatreObj.theatreName}</strong>
                </span>
              )}
            </div>

            {/* Admin / Canteen Admin Add Menu Item Form (in Manage Tab or Customer View if authorized) */}
            {isCanteenStaff && activeTab === "manage" && canManageSelectedTheatre && (
              <form
                onSubmit={handleAddItem}
                className="mb-8 space-y-3 rounded-3xl border border-[#EADBC1] bg-[#F7EEDB] p-6 shadow-sm"
              >
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#8C5115]">
                  Add Menu Item to {activeTheatreObj?.theatreName || "Selected Theatre"}
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <input
                    required
                    value={newItem.name}
                    onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
                    placeholder="Snack / Popcorn Name *"
                    className="rounded-xl border border-[#E2C89D] bg-[#FFFDF9] px-3.5 py-2.5 text-xs text-[#2B1E16] placeholder-[#9C846C] outline-none focus:border-[#A8641D]"
                  />
                  <input
                    value={newItem.category}
                    onChange={(e) => setNewItem({ ...newItem, category: e.target.value })}
                    placeholder="Category (Snacks, Drinks)"
                    className="rounded-xl border border-[#E2C89D] bg-[#FFFDF9] px-3.5 py-2.5 text-xs text-[#2B1E16] placeholder-[#9C846C] outline-none focus:border-[#A8641D]"
                  />
                  <input
                    type="number"
                    min="1"
                    required
                    value={newItem.price}
                    onChange={(e) => setNewItem({ ...newItem, price: Number(e.target.value) })}
                    placeholder="Price ₹ *"
                    className="rounded-xl border border-[#E2C89D] bg-[#FFFDF9] px-3.5 py-2.5 text-xs text-[#2B1E16] placeholder-[#9C846C] outline-none focus:border-[#A8641D]"
                  />
                  <input
                    type="url"
                    value={newItem.imageUrl}
                    onChange={(e) => setNewItem({ ...newItem, imageUrl: e.target.value })}
                    placeholder="Food Photo URL (https://...)"
                    className="rounded-xl border border-[#E2C89D] bg-[#FFFDF9] px-3.5 py-2.5 text-xs text-[#2B1E16] placeholder-[#9C846C] outline-none focus:border-[#A8641D]"
                  />
                </div>

                <textarea
                  rows={2}
                  value={newItem.description}
                  onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
                  placeholder="Food description (ingredients, size, flavor, or combo details...)"
                  className="w-full rounded-xl border border-[#E2C89D] bg-[#FFFDF9] px-3.5 py-2.5 text-xs text-[#2B1E16] placeholder-[#9C846C] outline-none focus:border-[#A8641D]"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#5C4634]">
                    <input
                      type="checkbox"
                      checked={newItem.isPopcornBucketReward}
                      onChange={(e) =>
                        setNewItem({ ...newItem, isPopcornBucketReward: e.target.checked })
                      }
                      className="accent-[#A8641D]"
                    />
                    Set as 7-in-57 Free Popcorn Bucket for this theatre
                  </label>
                  <button
                    type="submit"
                    className="flex items-center gap-1.5 rounded-full bg-[#A8641D] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#8C5115]"
                  >
                    <Plus className="h-3.5 w-3.5" /> Publish to Theatre Menu
                  </button>
                </div>
              </form>
            )}

            <div className={`grid gap-8 ${activeTab === "manage" ? "" : "lg:grid-cols-[1fr,350px]"}`}>
              {/* Warm Sand-Cream Food Menu Grid */}
              <div className="grid gap-5 sm:grid-cols-2">
                {visibleMenuItems.length === 0 ? (
                  <div className="col-span-2 rounded-3xl border border-[#EADBC1] bg-[#F7EEDB] p-10 text-center text-xs font-medium text-[#7A624D]">
                    No canteen items added yet for {activeTheatreObj?.theatreName || "this theatre"}.
                  </div>
                ) : (
                  visibleMenuItems.map((item) => (
                    <div
                      key={item._id}
                      className={`flex flex-col justify-between overflow-hidden rounded-3xl border border-[#EADBC1] bg-[#F7EEDB] shadow-sm transition hover:-translate-y-0.5 hover:border-[#D4B483] hover:shadow-md ${
                        item.available === false ? "opacity-65" : ""
                      }`}
                    >
                      <div>
                        <div className="p-3 pb-0">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="h-40 w-full rounded-2xl bg-[#FFFDF9] object-cover"
                            />
                          ) : (
                            <div className="flex h-36 w-full items-center justify-center rounded-2xl bg-[#FFFDF9] text-[#D4B483]">
                              <Popcorn className="h-10 w-10" />
                            </div>
                          )}
                        </div>

                        <div className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-base font-extrabold text-[#2B1E16]">{item.name}</h3>
                            <span className="rounded-full bg-[#F2C94C] px-3 py-0.5 text-xs font-black text-[#2B1E16]">
                              ₹{item.price}
                            </span>
                          </div>

                          {item.description && (
                            <p className="mt-1.5 text-xs leading-relaxed text-[#6B533E]">
                              {item.description}
                            </p>
                          )}

                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {item.isPopcornBucketReward && (
                              <span className="inline-block rounded-full bg-[#A8641D]/15 px-2.5 py-0.5 text-[10px] font-extrabold text-[#8C5115]">
                                7-in-57 Loyalty Popcorn Bucket
                              </span>
                            )}
                            {item.available === false && (
                              <span className="inline-block rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-700">
                                Sold Out / Hidden
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-[#EADBC1] bg-[#FFFDF9]/60 px-4 py-3">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-[#8C735B]">
                          {item.category || "Snacks"}
                        </span>

                        <div className="flex items-center gap-2">
                          {activeTab !== "manage" && (
                            <>
                              <button
                                type="button"
                                onClick={() => updateQty(item._id, -1)}
                                className="h-7 w-7 rounded-full border border-[#D4B483] bg-[#FFFDF9] text-xs font-extrabold text-[#2B1E16] transition hover:bg-[#EADBC1]/50"
                              >
                                -
                              </button>
                              <span className="w-5 text-center text-xs font-black text-[#2B1E16]">
                                {cart[item._id] || 0}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQty(item._id, 1)}
                                className="h-7 w-7 rounded-full bg-[#A8641D] text-xs font-extrabold text-white transition hover:bg-[#8C5115]"
                              >
                                +
                              </button>
                            </>
                          )}
                          {isCanteenStaff && canManageSelectedTheatre && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleItemAvailability(item)}
                                className="rounded-lg border border-[#D4B483] bg-[#FFFDF9] px-2.5 py-1 text-[11px] font-bold text-[#5C4634] hover:border-[#A8641D]"
                              >
                                {item.available === false ? "Mark Available" : "Sold Out"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item._id)}
                                className="ml-1 text-[#B83A2D] hover:text-[#8F281E]"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Premium Cream & Caramel Checkout Box */}
              {activeTab !== "manage" && (
                <div className="h-fit space-y-4 rounded-3xl border border-[#EADBC1] bg-[#F7EEDB] p-6 text-xs shadow-sm">
                  <h2 className="flex items-center gap-2 text-base font-black text-[#2B1E16]">
                    <ShoppingBag className="h-4 w-4 text-[#A8641D]" /> Canteen Checkout
                  </h2>

                  {!canOrderFood ? (
                    <p className="rounded-2xl border border-[#E2C89D] bg-[#FFFDF9] p-3.5 font-medium text-[#6B533E]">
                      Book a movie ticket first to unlock Canteen ordering to your seat.
                    </p>
                  ) : (
                    <>
                      <div>
                        <label className="mb-1.5 block font-bold text-[#5C4634]">
                          Select Confirmed Ticket (Auto-selects Theatre &amp; Seat)
                        </label>
                        <select
                          value={selectedBooking}
                          onChange={(e) => handleSelectBooking(e.target.value)}
                          className="w-full rounded-xl border border-[#E2C89D] bg-[#FFFDF9] px-3 py-2.5 font-medium text-[#2B1E16] outline-none focus:border-[#A8641D]"
                        >
                          {bookings.map((b) => (
                            <option key={b._id} value={b._id}>
                              {b.theatreName} • {b.movieTitle} ({b.bookingId}) — Seats{" "}
                              {b.seats.join(", ")}
                            </option>
                          ))}
                        </select>
                      </div>

                      {!bookingMatchesSelectedTheatre && (
                        <div className="rounded-xl border border-amber-500/40 bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-900">
                          Your selected ticket is for{" "}
                          <strong>{activeBookingObj?.theatreName}</strong>. Switch to that theatre
                          to place an order for this ticket.
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentMode("ONLINE")}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 font-bold transition ${
                            paymentMode === "ONLINE"
                              ? "border-[#A8641D] bg-[#A8641D] text-white"
                              : "border-[#E2C89D] bg-[#FFFDF9] text-[#5C4634]"
                          }`}
                        >
                          <CreditCard className="h-3.5 w-3.5" /> Online (₹0 fee)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMode("CASH")}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 font-bold transition ${
                            paymentMode === "CASH"
                              ? "border-[#A8641D] bg-[#A8641D] text-white"
                              : "border-[#E2C89D] bg-[#FFFDF9] text-[#5C4634]"
                          }`}
                        >
                          <Banknote className="h-3.5 w-3.5" /> Cash (+₹13 fee)
                        </button>
                      </div>

                      <div className="space-y-2 rounded-2xl border border-[#EADBC1] bg-[#FFFDF9] p-4">
                        <div className="flex justify-between font-medium text-[#6B533E]">
                          <span>Items Subtotal</span>
                          <span>₹{subtotal}</span>
                        </div>
                        {discount36 > 0 && (
                          <div className="flex justify-between font-bold text-[#2E7D32]">
                            <span>7-in-57 Loyalty (36% Off)</span>
                            <span>-₹{discount36}</span>
                          </div>
                        )}
                        {cashFee > 0 && (
                          <div className="flex justify-between font-bold text-[#A8641D]">
                            <span>Cash Handling Fee</span>
                            <span>+₹13</span>
                          </div>
                        )}
                        <div className="flex justify-between border-t border-[#EADBC1] pt-2.5 text-sm font-black text-[#2B1E16]">
                          <span>Total Payable</span>
                          <span>₹{finalTotal}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={subtotal === 0 || placingOrder || !bookingMatchesSelectedTheatre}
                        onClick={handlePlaceOrder}
                        className="w-full rounded-full bg-[#A8641D] py-3 font-extrabold text-white shadow-sm transition hover:bg-[#8C5115] disabled:opacity-40"
                      >
                        {placingOrder ? "Placing Order..." : "Place Canteen Order"}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Customer Live Canteen Order History */}
            {activeTab !== "manage" && myOrders.length > 0 && (
              <div className="mt-10 rounded-3xl border border-[#EADBC1] bg-[#F7EEDB] p-6 shadow-sm">
                <h2 className="mb-4 flex items-center gap-2 text-base font-black text-[#2B1E16]">
                  <Clock className="h-4 w-4 text-[#A8641D]" /> Your Canteen Orders &amp; Live Status
                </h2>
                <div className="grid gap-4 md:grid-cols-2">
                  {myOrders.map((ord) => {
                    const meta =
                      ORDER_STATUS_META[String(ord.status || "RECEIVED").toUpperCase()] ||
                      ORDER_STATUS_META.RECEIVED;
                    return (
                      <div
                        key={ord._id}
                        className="rounded-2xl border border-[#EADBC1] bg-[#FFFDF9] p-4 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-extrabold text-[#7A4410]">
                            {ord.orderCode || String(ord._id).slice(-6).toUpperCase()} •{" "}
                            {ord.theatreName}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${meta.badge}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="mt-1 text-[#5C4634]">
                          {ord.movieTitle} • {ord.screenName ? `${ord.screenName} • ` : ""}
                          <strong>Seats {(ord.seats || []).join(", ")}</strong>
                        </p>
                        <p className="mt-1.5 font-semibold text-[#2B1E16]">
                          {(ord.items || []).map((i) => `${i.qty}× ${i.name}`).join(", ")}
                        </p>
                        <p className="mt-1 font-black text-[#A8641D]">
                          Total: ₹{ord.finalAmount} ({ord.paymentMode})
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Regular User Option to Request Canteen Admin Role */}
            {user?.role === "user" && theatres.length > 0 && (
              <form
                onSubmit={handleRequestCanteenAdmin}
                className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#EADBC1] bg-[#F7EEDB] px-5 py-4 text-xs"
              >
                <div>
                  <p className="font-extrabold text-[#2B1E16]">
                    Manage a Theatre&apos;s Canteen Counter?
                  </p>
                  <p className="text-[#6B533E]">
                    Request Canteen Admin access for your theatre (requires Head Manager approval).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={requestTheatreId}
                    onChange={(e) => setRequestTheatreId(e.target.value)}
                    className="rounded-xl border border-[#E2C89D] bg-[#FFFDF9] px-3 py-2 font-bold text-[#2B1E16]"
                  >
                    {theatres.map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.theatreName} ({t.city})
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={submittingRequest}
                    className="rounded-xl bg-[#A8641D] px-4 py-2 font-bold text-white hover:bg-[#8C5115] disabled:opacity-50"
                  >
                    {submittingRequest ? "Submitting..." : "Request Canteen Admin"}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Canteen;
