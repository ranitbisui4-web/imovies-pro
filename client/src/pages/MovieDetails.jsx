import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Star, Clock, Calendar, Heart, Ticket, ExternalLink, MessageSquare } from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

const MovieDetails = () => {
  const { id } = useParams();
  const { user } = useAuth();
  const [movie, setMovie] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [favorited, setFavorited] = useState(false);
  const [togglingFavorite, setTogglingFavorite] = useState(false);
  const [rating, setRating] = useState(9);
  const [comment, setComment] = useState("");
  const [loadError, setLoadError] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    setLoadError("");
    api
      .get(`/movies/${id}`)
      .then((res) => setMovie(res.data))
      .catch((err) => setLoadError(err.response?.data?.message || "Failed to load movie details."));
    api
      .get(`/reviews/${id}`)
      .then((res) => setReviews(Array.isArray(res.data) ? res.data : []))
      .catch(() => setReviews([]));
  }, [id]);

  useEffect(() => {
    if (!user) {
      setFavorited(false);
      return;
    }
    api
      .get("/favorites")
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        setFavorited(list.some((m) => String(m._id) === String(id)));
      })
      .catch((err) => console.error("Failed to load watchlist status:", err));
  }, [id, user]);

  const handleToggleFavorite = async () => {
    if (!user) return alert("Please sign in to save favorites.");
    if (togglingFavorite) return;
    setTogglingFavorite(true);
    try {
      const targetMovieId = movie?._id || id;
      const { data } = await api.post("/favorites/toggle", { movieId: targetMovieId });
      setFavorited(Boolean(data.favorited));
    } catch (err) {
      alert(err.response?.data?.message || "Could not update watchlist. Please try again.");
    } finally {
      setTogglingFavorite(false);
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!user) return alert("Please sign in to post a review.");
    if (!comment.trim() || submittingReview) return;
    setSubmittingReview(true);
    try {
      const { data } = await api.post("/reviews", { movieId: id, rating, comment });
      setReviews((prev) => [data, ...prev]);
      setComment("");
    } catch (err) {
      alert(err.response?.data?.message || "Failed to post review.");
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-base font-bold text-red-400">{loadError}</p>
        <Link
          to="/"
          className="mt-4 inline-block rounded-xl bg-red-600 px-5 py-2 text-xs font-bold text-white hover:bg-red-700"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  if (!movie) return <div className="p-12 text-center text-slate-400">Loading movie...</div>;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="grid gap-8 md:grid-cols-[280px,1fr]">
        <motion.img
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.28 }}
          src={movie.posterUrl}
          alt={movie.movieName}
          className="w-full rounded-2xl border border-teal-500/25 object-cover shadow-2xl shadow-teal-950/40"
        />

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.05 }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-teal-500 px-2.5 py-0.5 text-xs font-extrabold text-slate-950">
              {movie.certification}
            </span>
            <span className="rounded bg-slate-800 px-2.5 py-0.5 text-xs text-slate-300">
              {movie.language}
            </span>
            <span className="flex items-center gap-1 rounded bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-400">
              <Star className="h-3.5 w-3.5 fill-amber-400" /> {movie.rating} / 10
            </span>
          </div>

          <h1 className="mt-3 text-3xl font-black text-white sm:text-4xl">{movie.movieName}</h1>

          <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-400">
            <span className="flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-teal-400" /> {movie.runtime} mins
            </span>
            <span className="flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-teal-400" />{" "}
              {new Date(movie.releaseDate).toDateString()}
            </span>
          </div>

          <p className="mt-5 leading-relaxed text-slate-300">{movie.description}</p>

          {movie.cast?.length > 0 && (
            <div className="mt-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Cast</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {movie.cast.map((actor) => (
                  <span
                    key={actor}
                    className="rounded-full border border-slate-700 bg-slate-800/70 px-3 py-1 text-xs text-slate-200"
                  >
                    {actor}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              to={`/shows/${movie._id}`}
              className="flex items-center gap-2 rounded-xl bg-teal-500 px-6 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-teal-500/25 transition hover:bg-teal-400"
            >
              <Ticket className="h-4 w-4" /> Select Showtime & Seats
            </Link>
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={handleToggleFavorite}
              disabled={togglingFavorite}
              className={`flex items-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold transition disabled:opacity-60 ${
                favorited
                  ? "border-amber-400 bg-amber-400/20 text-amber-300"
                  : "border-slate-700 bg-slate-800/80 text-slate-200 hover:border-amber-400"
              }`}
            >
              <Heart className={`h-4 w-4 ${favorited ? "fill-amber-400 text-amber-400" : ""}`} />
              {togglingFavorite
                ? "Updating..."
                : favorited
                ? "Saved in Watchlist"
                : "Add to Watchlist"}
            </motion.button>
            {movie.trailerUrl && (
              <a
                href={movie.trailerUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-xl border border-slate-700 px-5 py-3 text-sm font-semibold text-slate-200 transition hover:border-teal-400"
              >
                <ExternalLink className="h-4 w-4" /> Watch Trailer
              </a>
            )}
          </div>
        </motion.div>
      </div>

      {/* Reviews */}
      <div className="mt-12 border-t border-slate-800 pt-8">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <MessageSquare className="h-5 w-5 text-teal-400" /> Audience Reviews ({reviews.length})
        </h2>

        <form onSubmit={handleReviewSubmit} className="mt-4 rounded-2xl border border-teal-500/20 bg-[#0c151d] p-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm text-slate-300">Your Rating (1-10):</label>
            <input
              type="number"
              min="1"
              max="10"
              value={rating}
              onChange={(e) => setRating(e.target.value)}
              className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-sm text-white outline-none focus:border-teal-400"
            />
          </div>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            placeholder="Share your thoughts on this movie..."
            className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-sm text-white outline-none focus:border-teal-400"
          />
          <motion.button
            type="submit"
            whileTap={{ scale: 0.96 }}
            disabled={submittingReview}
            className="mt-2 rounded-lg bg-teal-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
          >
            {submittingReview ? "Posting..." : "Post Review"}
          </motion.button>
        </form>

        <div className="mt-5 space-y-3">
          {reviews.map((r) => (
            <div key={r._id} className="rounded-xl border border-slate-800 bg-[#0c151d] p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">{r.username}</span>
                <span className="rounded bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-400">
                  ★ {r.rating}/10
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-300">{r.comment}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default MovieDetails;