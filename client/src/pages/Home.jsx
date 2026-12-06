import HeroBannerCarousel from "../components/HeroBannerCarousel";
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Building2,
  Clock,
  Coffee,
  MapPin,
  Radio,
  Search,
} from "lucide-react";
import api from "../services/api";
import MovieCard from "../components/MovieCard";
import { useAIControl } from "../context/AIControlContext";

const GENRES = ["All", "Action", "Thriller", "Drama", "Sci-Fi", "Comedy", "Horror", "Fantasy"];
const TABS = ["Now Showing", "Top Rated", "Coming Soon"];

const readCache = (key, fallback) => {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const Home = () => {
  const navigate = useNavigate();
  const [movies, setMovies] = useState(() => readCache("imovies_movies_cache", []));
  const [banners, setBanners] = useState(() => readCache("imovies_banners_cache", []));
  const [shows, setShows] = useState(() => readCache("imovies_shows_cache", []));
  const [cities, setCities] = useState([]);
  const [selectedCity, setSelectedCity] = useState(() => localStorage.getItem("imovies_city") || "All");
  const [activeTab, setActiveTab] = useState("Now Showing");
  const [loading, setLoading] = useState(() => readCache("imovies_movies_cache", []).length === 0);
  const { movieFilters, setMovieFilters } = useAIControl();

  useEffect(() => {
    localStorage.setItem("imovies_city", selectedCity);
  }, [selectedCity]);

  useEffect(() => {
    api
      .get("/manager/cities")
      .then((res) => setCities(Array.isArray(res.data) ? res.data : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      if (movies.length === 0) setLoading(true);
      try {
        const params = {};
        if (movieFilters.search) params.search = movieFilters.search;
        if (movieFilters.genre && movieFilters.genre !== "All") params.genre = movieFilters.genre;

        const [moviesRes, bannersRes, showsRes] = await Promise.all([
          api.get("/movies", { params }),
          api.get("/banners").catch(() => ({ data: [] })),
          api.get("/shows").catch(() => ({ data: [] })),
        ]);

        if (!active) return;
        setMovies(moviesRes.data || []);
        setBanners(bannersRes.data || []);
        setShows(showsRes.data || []);

        if (!params.search && !params.genre) {
          sessionStorage.setItem("imovies_movies_cache", JSON.stringify(moviesRes.data || []));
          sessionStorage.setItem("imovies_banners_cache", JSON.stringify(bannersRes.data || []));
          sessionStorage.setItem("imovies_shows_cache", JSON.stringify(showsRes.data || []));
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadData();
    return () => {
      active = false;
    };
  }, [movieFilters]);

  const filteredShows = useMemo(() => {
    if (selectedCity === "All") return shows;
    return shows.filter(
      (s) => String(s.theatre?.city || "").toLowerCase() === selectedCity.toLowerCase()
    );
  }, [shows, selectedCity]);

  const isCityEmpty = !loading && selectedCity !== "All" && filteredShows.length === 0;

  const displayedMovies = useMemo(() => {
    if (selectedCity !== "All" && filteredShows.length === 0) {
      return [];
    }

    let list = [...movies];
    if (selectedCity !== "All") {
      const cityMovieIds = new Set(
        filteredShows.map((s) => String(s.movie?._id || s.movie || "")).filter(Boolean)
      );
      list = list.filter((m) => cityMovieIds.has(String(m._id)));
    }

    if (activeTab === "Top Rated") {
      list.sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));
    } else if (activeTab === "Coming Soon") {
      list.reverse();
    }
    return list;
  }, [movies, selectedCity, filteredShows, activeTab]);

  const slides = useMemo(() => {
    if (banners.length > 0) {
      return banners.map((b) => ({
        id: b._id,
        title: b.title,
        subtitle: b.subtitle,
        imageUrl: b.imageUrl,
        movieId: b.movie?._id || b.movie,
        intervalMs: (Number(b.slideIntervalSec) || 5) * 1000,
      }));
    }
    return movies.slice(0, 4).map((m) => ({
      id: m._id,
      title: m.movieName,
      subtitle: m.description,
      imageUrl: m.bannerUrl || m.posterUrl,
      movieId: m._id,
      intervalMs: 5000,
    }));
  }, [banners, movies]);

  return (
    <div className="mx-auto max-w-7xl px-3 py-5 pb-24 sm:px-4 sm:py-6 md:pb-8">
      {/* City & Discovery Strip (Midnight Teal & Gold Theme) */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-500/20 bg-[#0b141c]/95 px-4 py-3"
      >
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-teal-400" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">City:</span>
          <select
            value={selectedCity}
            onChange={(e) => setSelectedCity(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white outline-none focus:border-teal-400"
          >
            <option value="All">All Cities</option>
            {cities.map((c) => (
              <option key={c._id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <motion.button
              key={t}
              whileTap={{ scale: 0.95 }}
              onClick={() => setActiveTab(t)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                activeTab === t
                  ? "bg-teal-500 text-slate-950 shadow-md shadow-teal-500/25"
                  : "bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              {t}
            </motion.button>
          ))}
        </div>
      </motion.div>

      {/* Admin-Controlled Hero Banner Slideshow (Image, MP4 & YouTube + Scroll Sound) */}
      {slides.length > 0 && (
        <div className="mb-7">
          <HeroBannerCarousel
            banners={slides.map((s) => ({
              _id: s.id,
              title: s.title,
              subtitle: s.subtitle,
              imageUrl: s.imageUrl,
              slideIntervalSec: Math.round((s.intervalMs || 5000) / 1000),
              movie: s.movieId ? { _id: s.movieId, movieName: s.title } : null,
            }))}
            onSelectMovie={(movie) => {
              const id = typeof movie === "string" ? movie : movie?._id;
              if (id) navigate(`/shows/${id}`);
            }}
          />
        </div>
      )}

      {/* Search & Genre Bar */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.26, delay: 0.04 }}
        className="mb-7 flex flex-col gap-3 rounded-2xl border border-teal-500/20 bg-[#0b141c]/95 p-4 md:flex-row md:items-center md:justify-between"
      >
        <div className="relative w-full md:max-w-md">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-400/70" />
          <input
            type="text"
            value={movieFilters.search}
            onChange={(e) => setMovieFilters((prev) => ({ ...prev, search: e.target.value }))}
            placeholder="Search movies, genres, languages..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950/90 py-2.5 pl-10 pr-4 text-sm text-white outline-none focus:border-teal-400"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {GENRES.map((g) => (
            <motion.button
              key={g}
              whileTap={{ scale: 0.94 }}
              onClick={() => setMovieFilters((prev) => ({ ...prev, genre: g }))}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                movieFilters.genre === g
                  ? "bg-teal-500 text-slate-950 shadow-md shadow-teal-500/25"
                  : "border border-slate-800 bg-slate-950 text-slate-300 hover:border-teal-500/50"
              }`}
            >
              {g}
            </motion.button>
          ))}
        </div>
      </motion.div>

      {/* Movie Grid */}
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-xl font-extrabold text-white">
          {activeTab} on <span className="text-teal-400">iMovies Pro</span>
          {selectedCity !== "All" && (
            <span className="ml-2 text-sm font-semibold text-amber-300">• {selectedCity}</span>
          )}
        </h2>
        <span className="text-xs text-slate-400">{displayedMovies.length} titles available</span>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="anim-shimmer h-72 rounded-2xl border border-slate-800"
            />
          ))}
        </div>
      ) : isCityEmpty ? (
        <div className="my-6 rounded-2xl border border-teal-500/20 bg-[#0c151d] px-6 py-10 text-center">
          <Building2 className="mx-auto mb-3 h-9 w-9 text-slate-600" />
          <p className="text-base font-bold text-white">
            No theatres currently operating in this city
          </p>
          <p className="mt-1 text-xs text-slate-400">
            No active cinemas or scheduled shows are available in {selectedCity} right now. Switch cities or check back later.
          </p>
        </div>
      ) : displayedMovies.length === 0 ? (
        <div className="rounded-2xl border border-teal-500/20 bg-[#0c151d] p-12 text-center text-slate-400">
          No movies found matching your filters.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {displayedMovies.map((m, idx) => (
            <MovieCard key={m._id} movie={m} index={idx} />
          ))}
        </div>
      )}

      {/* Live Show Schedule, Break/Interval & Delay Status Board */}
      {filteredShows.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.08 }}
          className="mt-10 rounded-3xl border border-teal-500/20 bg-[#0b141c] p-5 sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-white">
                <Radio className="h-4 w-4 text-teal-400" />
                Live Screen Timeline, Interval & Delay Board
              </h2>
              <p className="text-xs text-slate-400">
                Real-time start time, intermission break window, resume time, and estimated end time across screens.
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {filteredShows
              .filter((s) => s.movie?.movieName || s.movieTitle)
              .slice(0, 9)
              .map((s) => (
                <div
                  key={s._id}
                  className={`rounded-2xl border p-4 text-xs transition hover:border-teal-500/40 ${
                    s.delayMinutes > 0
                      ? "border-amber-500/40 bg-amber-500/5"
                      : "border-slate-800 bg-slate-950/80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-white">
                        {s.movie?.movieName || s.movieTitle || "Scheduled Screening"}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {s.theatre?.theatreName} • {s.screenName} •{" "}
                        <span className="whitespace-nowrap">{s.showdate}</span>
                      </p>
                    </div>
                    {s.delayMinutes > 0 ? (
                      <span className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        <AlertTriangle className="h-3 w-3" /> +{s.delayMinutes}m Shifted
                      </span>
                    ) : (
                      <span className="shrink-0 whitespace-nowrap rounded-md bg-teal-500/15 px-2 py-0.5 text-[10px] font-bold text-teal-300">
                        On Time
                      </span>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-slate-800/80 bg-slate-900/70 p-2.5 text-center">
                    <div>
                      <p className="text-[10px] text-slate-400">Starts</p>
                      <p className="font-bold text-white">{s.effectiveStartTime || s.showtime}</p>
                    </div>
                    <div>
                      <p className="flex items-center justify-center gap-1 text-[10px] text-amber-300">
                        <Coffee className="h-3 w-3" /> Break ({s.breakDurationMinutes ?? 20}m)
                      </p>
                      <p className="font-bold text-amber-200">
                        {s.breakStartTime}–{s.breakEndTime}
                      </p>
                    </div>
                    <div>
                      <p className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                        <Clock className="h-3 w-3" /> Ends
                      </p>
                      <p className="font-bold text-teal-300">{s.estimatedEndTime}</p>
                    </div>
                  </div>

                  {s.delayMinutes > 0 && s.delayReason && (
                    <p className="mt-2 text-[11px] text-amber-300/90">{s.delayReason}</p>
                  )}
                </div>
              ))}
          </div>
        </motion.div>
      )}
    </div>
  );
};

export default Home;