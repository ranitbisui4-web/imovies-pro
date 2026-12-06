import React from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Star, Clock, Calendar } from "lucide-react";

const MovieCard = ({ movie, index = 0 }) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: Math.min(index * 0.04, 0.25), ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -5 }}
      whileTap={{ scale: 0.985 }}
    >
      <Link
        to={`/movie/${movie._id}`}
        className="group block overflow-hidden rounded-2xl border border-teal-500/20 bg-[#0c151d] transition-colors hover:border-teal-400/60 hover:shadow-xl hover:shadow-teal-950/40"
      >
        <div className="relative aspect-[2/3] overflow-hidden bg-slate-900">
          <img
            src={movie.posterUrl}
            alt={movie.movieName}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
          <div className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full bg-black/80 px-2.5 py-1 text-xs font-bold text-amber-400 backdrop-blur">
            <Star className="h-3.5 w-3.5 fill-amber-400" />
            {movie.rating}
          </div>
          <div className="absolute bottom-2.5 left-2.5 rounded bg-teal-500/95 px-2 py-0.5 text-[11px] font-extrabold uppercase text-slate-950">
            {movie.certification}
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          <h3 className="truncate text-sm font-bold text-white transition-colors group-hover:text-teal-300 sm:text-base">
            {movie.movieName}
          </h3>
          <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-400">
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-teal-400/80" /> {movie.runtime}m
            </span>
            <span className="flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-teal-400/80" />
              {new Date(movie.releaseDate).getFullYear()}
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {(movie.genres || []).slice(0, 3).map((g) => (
              <span
                key={g}
                className="rounded-md border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 text-[11px] text-slate-300"
              >
                {g}
              </span>
            ))}
          </div>
        </div>
      </Link>
    </motion.div>
  );
};

export default MovieCard;
