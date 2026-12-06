import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { MapPin, Calendar, Clock, Popcorn, ShieldCheck } from "lucide-react";
import api from "../services/api";
import { getTheatreSeatTiers } from "../utils/seatLayout";

const isShowExpired = (show) => {
  const dateStr = show?.showdate || "";
  const timeStr = show?.effectiveStartTime || show?.showtime || "";
  if (!dateStr || !timeStr) return false;
  const delayMins = show?.effectiveStartTime ? 0 : (Number(show?.delayMinutes) || 0);
  const base = new Date(`${dateStr}T${timeStr}:00`);
  if (Number.isNaN(base.getTime())) return false;
  const effectiveStart = new Date(base.getTime() + delayMins * 60 * 1000);
  return Date.now() > effectiveStart.getTime();
};

const MovieShows = () => {
  const { movieId } = useParams();
  const [shows, setShows] = useState([]);
  const [movie, setMovie] = useState(null);
  const [selectedDate, setSelectedDate] = useState("All");
  const [showPastShows, setShowPastShows] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    setLoading(true);
    setLoadError("");
    Promise.all([api.get(`/movies/${movieId}`), api.get(`/shows/movie/${movieId}`)])
      .then(([mRes, sRes]) => {
        setMovie(mRes.data);
        setShows(Array.isArray(sRes.data) ? sRes.data : []);
      })
      .catch((err) => {
        setLoadError(err.response?.data?.message || "Failed to load movie showtimes.");
      })
      .finally(() => setLoading(false));
  }, [movieId]);

  const upcomingCount = useMemo(
    () => (shows || []).filter((s) => !isShowExpired(s)).length,
    [shows]
  );
  const pastCount = Math.max(0, (shows || []).length - upcomingCount);

  const activeShowPool = useMemo(() => {
    if (showPastShows || upcomingCount === 0) return shows;
    return shows.filter((s) => !isShowExpired(s));
  }, [shows, showPastShows, upcomingCount]);

  const dates = useMemo(() => {
    const unique = Array.from(
      new Set((activeShowPool || []).map((s) => s.showdate).filter(Boolean))
    );
    return ["All", ...unique];
  }, [activeShowPool]);

  const visibleShows = useMemo(() => {
    if (selectedDate === "All") return activeShowPool;
    return activeShowPool.filter((s) => s.showdate === selectedDate);
  }, [activeShowPool, selectedDate]);

  if (loading) return <div className="p-12 text-center text-slate-400">Loading showtimes...</div>;
  if (loadError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-base font-bold text-red-400">{loadError}</p>
        <Link
          to="/"
          className="mt-4 inline-block rounded-xl bg-teal-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-teal-400"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  const grouped = visibleShows.reduce((acc, s) => {
    const key = s.theatre?._id || "unknown";
    if (!acc[key]) acc[key] = { theatre: s.theatre, items: [] };
    acc[key].items.push(s);
    return acc;
  }, {});

  return (
    <div className="mx-auto max-w-5xl px-4 py-7 pb-24 md:pb-10">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl font-black text-white sm:text-3xl">
            Showtimes for <span className="text-teal-400">{movie?.movieName}</span>
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Select a cinema and showtime to open the live seat map.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
          <span className="flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-amber-300">
            <Popcorn className="h-3.5 w-3.5" /> Seat Canteen Available
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-teal-300">
            <ShieldCheck className="h-3.5 w-3.5" /> 75%–90% Refund Eligible
          </span>
        </div>
      </motion.div>

      {(dates.length > 1 || pastCount > 0) && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {dates.map((d) => (
              <motion.button
                key={d}
                whileTap={{ scale: 0.95 }}
                onClick={() => setSelectedDate(d)}
                className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  selectedDate === d
                    ? "bg-teal-500 text-slate-950 shadow-md shadow-teal-500/25"
                    : "border border-slate-800 bg-[#0c151d] text-slate-300 hover:border-teal-400"
                }`}
              >
                {d === "All" ? "All Dates" : d}
              </motion.button>
            ))}
          </div>

          {pastCount > 0 && upcomingCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowPastShows((prev) => !prev);
                setSelectedDate("All");
              }}
              className="whitespace-nowrap rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-teal-400"
            >
              {showPastShows ? "Hide Past Shows" : `Show Past Shows (${pastCount})`}
            </button>
          )}
        </div>
      )}

      {Object.keys(grouped).length === 0 ? (
        <div className="mt-8 rounded-2xl border border-teal-500/20 bg-[#0c151d] p-10 text-center text-slate-400">
          No shows scheduled for this movie yet. Admins can add shows from the Admin Panel.
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {Object.values(grouped).map(({ theatre, items }, idx) => (
            <motion.div
              key={theatre?._id || idx}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: Math.min(idx * 0.05, 0.25) }}
              className="rounded-2xl border border-teal-500/20 bg-[#0c151d] p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-white">{theatre?.theatreName}</h2>
                  <p className="flex items-center gap-1 text-xs text-slate-400">
                    <MapPin className="h-3.5 w-3.5 text-teal-400" /> {theatre?.location}
                    {theatre?.city ? ` • ${theatre.city}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-300">
                  {getTheatreSeatTiers(theatre).map((tier) => (
                    <span key={tier.key} className="whitespace-nowrap rounded bg-slate-800/90 px-2.5 py-1">
                      {tier.label} ₹{tier.price}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {items.map((show) => {
                  const totalSeats = getTheatreSeatTiers(theatre).reduce(
                    (sum, t) => sum + t.count,
                    0
                  );
                  const available = Math.max(0, totalSeats - (show.bookedSeats?.length || 0));
                  const expired = isShowExpired(show);

                  return (
                    <Link
                      key={show._id}
                      to={`/seats/${show._id}`}
                      aria-disabled={expired}
                      onClick={(e) => {
                        if (expired) e.preventDefault();
                      }}
                      className={`flex flex-col rounded-xl border px-3.5 py-2.5 transition ${
                        expired
                          ? "cursor-not-allowed border-slate-800 bg-slate-900/40 opacity-55"
                          : "border-slate-700 bg-slate-900/90 hover:-translate-y-0.5 hover:border-teal-400 hover:bg-teal-500/10"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-sm font-bold text-white">
                        <Clock className={`h-3.5 w-3.5 ${expired ? "text-slate-500" : "text-teal-400"}`} />
                        {show.effectiveStartTime || show.showtime}
                        {show.delayMinutes > 0 && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                            +{show.delayMinutes}m
                          </span>
                        )}
                      </span>
                      <span className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                        <Calendar className="h-3 w-3 shrink-0" />{" "}
                        <span className="truncate">{show.showdate} • {show.screenName}</span>
                      </span>
                      <span
                        className={`mt-1 text-[11px] font-semibold ${
                          expired ? "text-slate-500" : "text-emerald-400"
                        }`}
                      >
                        {expired ? "Showtime Passed" : `${available} seats left`}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

export default MovieShows;