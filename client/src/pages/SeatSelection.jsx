import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { io } from "socket.io-client";
import { Clock, Info, ShieldCheck, Sparkles, Tag } from "lucide-react";
import api, { API_BASE_URL } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useAIControl } from "../context/AIControlContext";
import PaymentGatewayModal from "../components/PaymentGatewayModal";
import {
  buildTierRows,
  getSeatPrice,
  getTheatreSeatTiers,
  normalizeSeatOrientation,
} from "../utils/seatLayout";

const CONVENIENCE_FEE_PER_SEAT = 25;
const GST_RATE = 0.18;
const HOLD_SECONDS = 300; // 5-minute TTL lock

const loadRazorpayScript = () =>
  new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.getElementById("razorpay-checkout-js");
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.id = "razorpay-checkout-js";
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

const isShowExpired = (show, nowMs = Date.now()) => {
  const dateStr = show?.showdate || "";
  const timeStr = show?.effectiveStartTime || show?.showtime || "";
  if (!dateStr || !timeStr) return false;
  const delayMins = show?.effectiveStartTime ? 0 : (Number(show?.delayMinutes) || 0);
  const base = new Date(`${dateStr}T${timeStr}:00`);
  if (Number.isNaN(base.getTime())) return false;
  const effectiveStart = new Date(base.getTime() + delayMins * 60 * 1000);
  return nowMs > effectiveStart.getTime();
};

const SeatSelection = () => {
  const { showId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { aiSeatCommand, clearAiSeatCommand } = useAIControl();

  const [show, setShow] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [promoCode, setPromoCode] = useState("");
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [holdRemaining, setHoldRemaining] = useState(0);
  const [nowTick, setNowTick] = useState(Date.now());

  const socketRef = useRef(null);
  const selectedSeatsRef = useRef([]);
  const lockTokenRef = useRef(`lock_${Math.random().toString(36).slice(2, 10)}`);

  useEffect(() => {
    selectedSeatsRef.current = selectedSeats;
  }, [selectedSeats]);

  const clientUserId = useMemo(
    () => user?.id || user?._id || `guest-${Math.random().toString(36).slice(2, 8)}`,
    [user]
  );

  const syncLockWithBackend = async (seatsToLock) => {
    if (!showId || !user || seatsToLock.length === 0) return;
    const { data } = await api.post("/payments/lock-seats", {
      showId,
      seats: seatsToLock,
      lockToken: lockTokenRef.current,
    });
    if (data?.lockedSeats) {
      setShow((prev) => (prev ? { ...prev, lockedSeats: data.lockedSeats } : prev));
    }
    if (typeof data?.ttlSeconds === "number" && data.ttlSeconds > 0) {
      setHoldRemaining(Math.floor(data.ttlSeconds));
    }
  };

  const releaseSeatsOnBackend = async (seatsToRelease, reason = "") => {
    if (!showId || !seatsToRelease || seatsToRelease.length === 0) return;
    try {
      const { data } = await api.post("/payments/release-seats", {
        showId,
        seats: seatsToRelease,
        lockToken: lockTokenRef.current,
      });
      if (data?.lockedSeats) {
        setShow((prev) => (prev ? { ...prev, lockedSeats: data.lockedSeats } : prev));
      }
      if (reason) setError(reason);
    } catch {
      // Ignore cleanup errors if locks already expired or seats were booked
    }
  };

  useEffect(() => {
    const ticker = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(ticker);
  }, []);

  useEffect(() => {
    setLoadError("");
    api
      .get(`/shows/${showId}`)
      .then((res) => setShow(res.data))
      .catch((err) => {
        setLoadError(err.response?.data?.message || "Failed to load showtime details.");
      });

    const socketBase = String(API_BASE_URL || "http://localhost:5000").replace(/\/api\/?$/, "");
    const token = localStorage.getItem("imovies_token");
    const socket = io(socketBase, {
      auth: token ? { token } : undefined,
    });
    socketRef.current = socket;

    socket.emit("join_show", showId);
    socket.on("seats_updated", (payload) => {
      if (String(payload.showId) === String(showId)) {
        setShow((prev) =>
          prev
            ? {
                ...prev,
                bookedSeats: payload.bookedSeats,
                lockedSeats: payload.lockedSeats,
                releasedSeats: payload.releasedSeats ?? prev.releasedSeats,
              }
            : prev
        );
      }
    });

    return () => {
      const held = selectedSeatsRef.current;
      if (held.length > 0 && user) {
        api
          .post("/payments/release-seats", {
            showId,
            seats: held,
            lockToken: lockTokenRef.current,
          })
          .catch(() => {});
      }
      socket.emit("leave_show", showId);
      socket.disconnect();
    };
  }, [showId, user]);

  // 5-Minute Live Seat Hold Countdown
  useEffect(() => {
    if (selectedSeats.length === 0) {
      setHoldRemaining(0);
      return;
    }
    setHoldRemaining((prev) => (prev > 0 ? prev : HOLD_SECONDS));
    const interval = setInterval(() => {
      setHoldRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          const expiredSeats = [...selectedSeatsRef.current];
          setSelectedSeats([]);
          releaseSeatsOnBackend(
            expiredSeats,
            "Your 5-minute seat hold expired. Please re-select your seats."
          );
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [selectedSeats.length, showId]);

  useEffect(() => {
    if (aiSeatCommand && aiSeatCommand.showId === showId && show) {
      if (isShowExpired(show)) {
        setError("This showtime has already passed and booking is closed.");
        clearAiSeatCommand();
        return;
      }
      const validSeats = (aiSeatCommand.seats || []).filter(
        (s) => !(show.bookedSeats || []).includes(s)
      );
      setSelectedSeats(validSeats);
      if (validSeats.length > 0 && user) {
        syncLockWithBackend(validSeats).catch(() => {});
      }
      clearAiSeatCommand();
    }
  }, [aiSeatCommand, showId, show, user, clearAiSeatCommand]);

  const toggleSeat = async (seatId) => {
    if (show && isShowExpired(show)) {
      setError("This showtime has already passed and booking is closed.");
      return;
    }
    setError("");
    const exists = selectedSeats.includes(seatId);
    const next = exists
      ? selectedSeats.filter((s) => s !== seatId)
      : [...selectedSeats, seatId];

    setSelectedSeats(next);

    try {
      if (exists) {
        await releaseSeatsOnBackend([seatId]);
      } else if (user) {
        await syncLockWithBackend(next);
      }
    } catch (err) {
      setSelectedSeats(selectedSeats);
      setError(err.response?.data?.message || "Could not lock selected seat.");
    }
  };

  if (loadError) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-red-500/30 bg-[#111827] p-8">
          <p className="text-base font-bold text-red-400">{loadError}</p>
          <button
            type="button"
            onClick={() => navigate("/")}
            className="mt-4 rounded-xl bg-red-600 px-5 py-2 text-xs font-bold text-white hover:bg-red-700"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  if (!show) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <div className="anim-shimmer mb-6 h-14 w-72 rounded-2xl" />
        <div className="grid gap-8 lg:grid-cols-[1fr,360px]">
          <div className="anim-shimmer h-96 rounded-3xl border border-slate-800" />
          <div className="anim-shimmer h-80 rounded-3xl border border-slate-800" />
        </div>
      </div>
    );
  }

  const theatre = show.theatre || {};
  const movie = show.movie || { movieName: "Movie" };
  const showExpired = isShowExpired(show, nowTick);
  const expired = showExpired;
  const bookedSet = new Set(show.bookedSeats || []);
  const lockedByOthers = new Set(
    (show.lockedSeats || [])
      .filter(
        (l) =>
          String(l.userId) !== String(clientUserId) &&
          l.lockToken !== lockTokenRef.current &&
          new Date(l.expiresAt).getTime() > nowTick
      )
      .map((l) => l.seatId)
  );

  const orientation = normalizeSeatOrientation(theatre.seatOrientation);
  const sections = getTheatreSeatTiers(theatre);

  const subtotal = selectedSeats.reduce((sum, s) => sum + getSeatPrice(s, theatre), 0);

  const convenienceFee = selectedSeats.length * CONVENIENCE_FEE_PER_SEAT;
  const gst = Math.round(convenienceFee * GST_RATE);
  const code = promoCode.trim().toUpperCase();
  const discount =
    code === "IMOVIES20"
      ? Math.round(subtotal * 0.2)
      : code === "IMOVIES10"
      ? Math.round(subtotal * 0.1)
      : code === "FIRST50"
      ? Math.min(50, subtotal)
      : 0;
  const total = Math.max(0, subtotal + convenienceFee + gst - discount);

  const formatTimer = (sec) => {
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  };

  const openRazorpayCheckout = async (orderData) => {
    const scriptLoaded = await loadRazorpayScript();
    if (!scriptLoaded || !window.Razorpay) {
      setPaymentOrder(orderData);
      return;
    }

    const rzpOptions = {
      key: orderData.razorpayKeyId,
      amount: orderData.amountPaise || orderData.totalAmount * 100,
      currency: orderData.currency || "INR",
      name: "iMovies Pro",
      description: `${orderData.movieTitle} • ${orderData.seats.join(", ")}`,
      order_id: orderData.razorpayOrderId,
      prefill: {
        name: user?.username || "",
        email: user?.email || "",
        contact: user?.phone || "",
      },
      theme: {
        color: "#dc2626",
      },
      handler: async (response) => {
        try {
          const { data: verified } = await api.post("/payments/verify", {
            orderId: orderData.localOrderId || orderData.orderId,
            showId,
            seats: orderData.seats,
            totalAmount: orderData.totalAmount,
            promoCode: orderData.promoCode,
            paymentMethod: "RAZORPAY",
            lockToken: lockTokenRef.current,
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
          setSelectedSeats([]);
          navigate("/bookings", { state: { newBooking: verified.booking } });
        } catch (verifyErr) {
          const seatsHeld = [...orderData.seats];
          setSelectedSeats([]);
          await releaseSeatsOnBackend(
            seatsHeld,
            verifyErr.response?.data?.message ||
              "Payment verification failed. Held seats have been released."
          );
        }
      },
      modal: {
        ondismiss: async () => {
          const seatsHeld = [...orderData.seats];
          setSelectedSeats([]);
          await releaseSeatsOnBackend(
            seatsHeld,
            "Razorpay payment cancelled — held seats released."
          );
        },
      },
    };

    const rzp = new window.Razorpay(rzpOptions);
    rzp.on("payment.failed", async (paymentFailure) => {
      const seatsHeld = [...orderData.seats];
      setSelectedSeats([]);
      await releaseSeatsOnBackend(
        seatsHeld,
        paymentFailure?.error?.description ||
          "Payment failed — held seats released automatically."
      );
    });
    rzp.open();
  };

  const handleProceedToPayment = async () => {
    if (expired) {
      setError("This showtime has already passed and booking is closed.");
      return;
    }
    if (!user) {
      navigate("/login");
      return;
    }
    if (selectedSeats.length === 0) return;

    setError("");
    setCreatingOrder(true);
    try {
      await syncLockWithBackend(selectedSeats);

      const { data } = await api.post("/payments/create-order", {
        showId,
        seats: selectedSeats,
        promoCode: code,
        lockToken: lockTokenRef.current,
      });
      const orderData = data.order || data;
      if (orderData.razorpayOrderId && orderData.razorpayKeyId) {
        await openRazorpayCheckout(orderData);
      } else {
        setPaymentOrder({ ...orderData, lockToken: lockTokenRef.current });
      }
    } catch (err) {
      setError(err.response?.data?.message || "Could not initialize payment order");
    } finally {
      setCreatingOrder(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 pb-28 lg:pb-8">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="mb-6 flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl font-black text-white">{movie.movieName}</h1>
          <p className="text-sm text-slate-400">
            {theatre.theatreName} • {show.screenName} • {show.showdate} at{" "}
            {show.effectiveStartTime || show.showtime}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
          <AnimatePresence>
            {holdRemaining > 0 && (
              <motion.span
                key="seat-hold-badge"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.2 }}
                className="flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 font-bold text-amber-300"
              >
                <Clock className="h-3.5 w-3.5" /> Seat Hold: {formatTimer(holdRemaining)}
              </motion.span>
            )}
          </AnimatePresence>
          <span className="flex items-center gap-1.5">
            <span className="h-4 w-4 rounded border border-slate-600 bg-slate-800" /> Available
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-4 w-4 rounded bg-emerald-500" /> Selected
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-4 w-4 rounded bg-amber-500/60" /> Held Live
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-4 w-4 rounded bg-slate-700 opacity-40" /> Booked
          </span>
        </div>
      </motion.div>

      {expired && (
        <div className="mb-5 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs font-semibold text-red-300">
          This showtime has already passed. Seat selection and booking are closed.
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr,360px]">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-3xl border border-slate-800 bg-[#111827] p-6"
        >
          {(() => {
            const screenPos = orientation.screenPosition;
            const horizontalScreen = (
              <div className={`mx-auto max-w-md ${screenPos === "BOTTOM" ? "mt-8" : "mb-8"}`}>
                <motion.div
                  initial={{ scaleX: 0.6, opacity: 0.4 }}
                  animate={{ scaleX: 1, opacity: 1 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="h-2 rounded-full bg-gradient-to-r from-transparent via-red-500 to-transparent shadow-[0_0_25px_rgba(239,68,68,0.8)]"
                />
                <p className="mt-2 text-center text-[11px] font-semibold uppercase tracking-[0.3em] text-slate-500">
                  Cinema Screen This Way
                </p>
              </div>
            );

            const verticalScreen = (
              <div className="flex flex-row items-center justify-center gap-2 md:flex-col md:py-4">
                <div className="h-2 w-32 rounded-full bg-gradient-to-r from-transparent via-red-500 to-transparent shadow-[0_0_25px_rgba(239,68,68,0.8)] md:h-64 md:w-2 md:bg-gradient-to-b" />
                <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-slate-500 md:[writing-mode:vertical-rl]">
                  Screen
                </span>
              </div>
            );

            const tiersContent = (
              <div className="flex-1 space-y-7 overflow-x-auto">
                {sections
                  .filter((sec) => sec.count > 0)
                  .map((sec, secIdx) => {
                    const rows = buildTierRows(sec, orientation);
                    return (
                      <motion.div
                        key={sec.key}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.24, delay: 0.08 + secIdx * 0.05 }}
                      >
                        <div className="mb-2.5 flex items-center justify-between text-xs">
                          <span
                            className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 font-bold uppercase tracking-wider ${sec.pill}`}
                          >
                            {sec.label}
                          </span>
                          <span className="font-semibold text-red-400">₹{sec.price} / seat</span>
                        </div>

                        <div className="space-y-2">
                          {rows.map((rowSeats, rIdx) => (
                            <div
                              key={`${sec.key}-r-${rIdx}`}
                              className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2"
                            >
                              {rowSeats.map((seatId, idxInRow) => {
                                const seatNum = seatId.slice(sec.prefix.length);
                                const legacySeatId = sec.legacyPrefix
                                  ? `${sec.legacyPrefix}${seatNum}`
                                  : null;
                                const isBooked =
                                  bookedSet.has(seatId) ||
                                  (legacySeatId ? bookedSet.has(legacySeatId) : false);
                                const isLocked =
                                  lockedByOthers.has(seatId) ||
                                  (legacySeatId ? lockedByOthers.has(legacySeatId) : false);
                                const isSelected = selectedSeats.includes(seatId);
                                const addAisleGap =
                                  orientation.aisleGapAfter > 0 &&
                                  idxInRow + 1 === orientation.aisleGapAfter &&
                                  idxInRow + 1 < rowSeats.length;

                                return (
                                  <React.Fragment key={seatId}>
                                    <motion.button
                                      type="button"
                                      disabled={expired || isBooked || isLocked}
                                      onClick={() => toggleSeat(seatId)}
                                      whileHover={
                                        !expired && !isBooked && !isLocked
                                          ? { scale: 1.07 }
                                          : undefined
                                      }
                                      whileTap={
                                        !expired && !isBooked && !isLocked
                                          ? { scale: 0.93 }
                                          : undefined
                                      }
                                      animate={isSelected ? { scale: 1.04 } : { scale: 1 }}
                                      transition={{ type: "spring", stiffness: 450, damping: 26 }}
                                      className={`min-w-[44px] rounded-lg px-2 py-2 text-xs font-bold transition-colors ${
                                        isBooked
                                          ? "cursor-not-allowed bg-slate-800/40 text-slate-600 line-through"
                                          : isLocked
                                          ? "anim-seat-hold cursor-not-allowed bg-amber-500/30 text-amber-300"
                                          : isSelected
                                          ? "bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30"
                                          : "border border-slate-700 bg-slate-800/80 text-slate-200 hover:border-red-500"
                                      }`}
                                    >
                                      {seatId}
                                    </motion.button>
                                    {addAisleGap && <div className="w-3 sm:w-5" aria-hidden="true" />}
                                  </React.Fragment>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    );
                  })}
              </div>
            );

            if (screenPos === "BOTTOM") {
              return (
                <>
                  {tiersContent}
                  {horizontalScreen}
                </>
              );
            }
            if (screenPos === "LEFT") {
              return (
                <div className="flex flex-col gap-6 md:flex-row md:items-center">
                  {verticalScreen}
                  {tiersContent}
                </div>
              );
            }
            if (screenPos === "RIGHT") {
              return (
                <div className="flex flex-col gap-6 md:flex-row md:items-center">
                  {tiersContent}
                  {verticalScreen}
                </div>
              );
            }
            return (
              <>
                {horizontalScreen}
                {tiersContent}
              </>
            );
          })()}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="h-fit rounded-3xl border border-slate-800 bg-[#111827] p-6"
        >
          <h2 className="text-lg font-bold text-white">Booking Summary</h2>

          <div className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-400">Selected Seats</span>
              <span className="font-bold text-emerald-400">
                {selectedSeats.length > 0 ? selectedSeats.join(", ") : "None"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Ticket Subtotal</span>
              <span className="text-white">₹{subtotal}</span>
            </div>
            <AnimatePresence initial={false}>
              {selectedSeats.length > 0 && (
                <motion.div
                  key="fee-breakdown"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden space-y-2.5"
                >
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Convenience Fee (₹25 × {selectedSeats.length})</span>
                    <span>₹{convenienceFee}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>GST (18% on fee)</span>
                    <span>₹{gst}</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <AnimatePresence initial={false}>
              {discount > 0 && (
                <motion.div
                  key="promo-discount"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="flex justify-between text-emerald-400"
                >
                  <span>Promo Discount ({code})</span>
                  <span>-₹{discount}</span>
                </motion.div>
              )}
            </AnimatePresence>
            <div className="flex justify-between border-t border-slate-800 pt-3 text-base font-extrabold text-white">
              <span>Amount Payable</span>
              <motion.span
                key={total}
                initial={{ opacity: 0.6, y: -3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
              >
                ₹{total}
              </motion.span>
            </div>
          </div>

          <div className="mt-5">
            <label className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-slate-400">
              <Tag className="h-3.5 w-3.5" /> Promo Code (IMOVIES20 / FIRST50)
            </label>
            <div className="flex gap-2">
              <input
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                placeholder="Enter promo code"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm uppercase text-white outline-none focus:border-red-500"
              />
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => setPromoCode("IMOVIES20")}
                className="shrink-0 rounded-xl border border-red-500/40 bg-red-500/10 px-2.5 text-[11px] font-bold text-red-300 hover:bg-red-500/20"
              >
                20% Off
              </motion.button>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-[11px] text-slate-300">
            <p className="flex items-center gap-1.5 font-bold text-emerald-400">
              <Info className="h-3.5 w-3.5" /> Smart Refund & Loyalty Perks
            </p>
            <p className="mt-1 text-slate-400">
              Cancel up to 1h before show for <strong className="text-slate-200">75% refund</strong> — auto-upgrades to{" "}
              <strong className="text-emerald-300">90%</strong> if rebooked. Counts toward your{" "}
              <strong className="text-amber-300">7-in-57</strong> Canteen reward!
            </p>
          </div>

          <AnimatePresence>
            {error && (
              <motion.p
                key="seat-error"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="mt-3 text-xs font-medium text-red-400"
              >
                {error}
              </motion.p>
            )}
          </AnimatePresence>

          <motion.button
            type="button"
            whileHover={!expired && selectedSeats.length > 0 && !creatingOrder ? { scale: 1.01 } : undefined}
            whileTap={!expired && selectedSeats.length > 0 && !creatingOrder ? { scale: 0.98 } : undefined}
            onClick={handleProceedToPayment}
            disabled={expired || selectedSeats.length === 0 || creatingOrder}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 py-3.5 text-sm font-bold text-white shadow-lg shadow-red-600/25 transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            {expired
              ? "Showtime Passed"
              : creatingOrder
              ? "Opening Razorpay Checkout..."
              : user
              ? `Pay with Razorpay ₹${total}`
              : "Sign In to Book"}
          </motion.button>

          <p className="mt-2.5 text-center text-[11px] text-slate-500">
            Powered by Razorpay Checkout (UPI, Cards, Net Banking, Wallets)
          </p>
        </motion.div>
      </div>

      {/* Mobile Sticky Bottom Checkout Bar */}
      <AnimatePresence>
        {selectedSeats.length > 0 && (
          <motion.div
            key="mobile-checkout-bar"
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className="fixed bottom-14 left-0 right-0 z-30 flex items-center justify-between border-t border-slate-800 bg-[#0b101d]/95 px-4 py-3 backdrop-blur-md lg:hidden"
          >
            <div>
              <p className="text-xs text-slate-400">
                {selectedSeats.length} Seat(s):{" "}
                <strong className="text-emerald-400">{selectedSeats.join(", ")}</strong>
              </p>
              <p className="text-base font-black text-white">₹{total}</p>
            </div>
            <motion.button
              type="button"
              whileTap={!expired ? { scale: 0.95 } : undefined}
              onClick={handleProceedToPayment}
              disabled={expired || creatingOrder}
              className="flex items-center gap-1.5 rounded-xl bg-red-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-red-600/30 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {expired ? "Passed" : creatingOrder ? "Opening..." : `Pay ₹${total}`}
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      <PaymentGatewayModal
        order={paymentOrder}
        onClose={async () => {
          const seatsHeld = paymentOrder?.seats || [...selectedSeats];
          setPaymentOrder(null);
          setSelectedSeats([]);
          await releaseSeatsOnBackend(
            seatsHeld,
            "Payment cancelled — held seats released."
          );
        }}
        onSuccess={(confirmedBooking) => {
          setPaymentOrder(null);
          setSelectedSeats([]);
          navigate("/bookings", { state: { newBooking: confirmedBooking } });
        }}
      />
    </div>
  );
};

export default SeatSelection;