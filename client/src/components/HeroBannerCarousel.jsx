import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Sparkles,
  Ticket,
  Volume2,
  VolumeX,
} from "lucide-react";

const MAX_BANNER_DURATION_SEC = 1800; // 30 minutes max

const normalizeDurationSec = (value, fallback = 5) => {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.max(2, Math.min(MAX_BANNER_DURATION_SEC, num));
};

const getBannerMedia = (url) => {
  if (!url) return { type: "none", src: "" };
  const trimmed = String(url).trim();

  if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(trimmed)) {
    return { type: "video", src: trimmed };
  }

  const ytMatch = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (ytMatch && ytMatch[1]) {
    const id = ytMatch[1];
    const originParam =
      typeof window !== "undefined" && window.location?.origin
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : "";
    return {
      type: "youtube",
      videoId: id,
      // Keep URL static (enablejsapi=1) so toggling mute never reloads the iframe from 0:00
      src: `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&loop=1&playlist=${id}&controls=0&showinfo=0&rel=0&modestbranding=1&playsinline=1&enablejsapi=1${originParam}`,
    };
  }

  return { type: "image", src: trimmed };
};

export default function HeroBannerCarousel({ banners = [], onSelectMovie }) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const iframeRef = useRef(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [userEnabledSound, setUserEnabledSound] = useState(false);
  const [isInView, setIsInView] = useState(true);

  const safeBanners = Array.isArray(banners) && banners.length > 0 ? banners : [];
  const safeIndex = safeBanners.length > 0 ? Math.min(activeIndex, safeBanners.length - 1) : 0;
  const currentBanner = safeBanners[safeIndex] || null;
  const media = useMemo(
    () => getBannerMedia(currentBanner?.imageUrl),
    [currentBanner?.imageUrl]
  );

  const syncYouTubeMute = (muted) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const post = (func, args = []) =>
      win.postMessage(JSON.stringify({ event: "command", func, args }), "*");

    if (muted) {
      post("mute");
    } else {
      post("unMute");
      post("setVolume", [100]);
      post("playVideo");
    }
  };

  useEffect(() => {
    if (safeBanners.length > 0 && activeIndex >= safeBanners.length) {
      setActiveIndex(0);
    }
  }, [safeBanners.length, activeIndex]);

  // Auto-advance slideshow up to 30 minutes (1800s) per slide
  useEffect(() => {
    if (safeBanners.length <= 1) return;
    const durationSec = normalizeDurationSec(currentBanner?.slideIntervalSec, 5);
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % safeBanners.length);
    }, durationSec * 1000);
    return () => window.clearTimeout(timer);
  }, [safeBanners.length, currentBanner?.slideIntervalSec, safeIndex]);

  // Mute automatically when scrolled out of view; restore sound when scrolled back into view if user enabled it
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        const visible = Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.55);
        setIsInView(visible);

        if (!visible) {
          if (videoRef.current) videoRef.current.muted = true;
          syncYouTubeMute(true);
          setIsMuted(true);
        } else if (userEnabledSound) {
          if (videoRef.current) {
            videoRef.current.muted = false;
            videoRef.current.play().catch(() => {});
          }
          syncYouTubeMute(false);
          setIsMuted(false);
        }
      },
      { threshold: [0, 0.55, 1] }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [userEnabledSound, safeIndex]);

  // Sync video/YouTube mute state without reloading media
  useEffect(() => {
    const shouldUnmute = isInView && userEnabledSound && !isMuted;

    if (media.type === "youtube") {
      syncYouTubeMute(!shouldUnmute);
      return;
    }

    const vid = videoRef.current;
    if (!vid || media.type !== "video") return;

    vid.muted = !shouldUnmute;
    vid.play().catch(() => {
      vid.muted = true;
      setIsMuted(true);
    });
  }, [safeIndex, media.type, isInView, userEnabledSound, isMuted]);

  const handleToggleSound = async (e) => {
    e.stopPropagation();
    const vid = videoRef.current;

    if (isMuted) {
      setUserEnabledSound(true);
      setIsMuted(false);
      if (media.type === "youtube") {
        syncYouTubeMute(false);
      } else if (vid) {
        try {
          vid.muted = false;
          await vid.play();
        } catch {
          vid.muted = true;
          setIsMuted(true);
          setUserEnabledSound(false);
        }
      }
    } else {
      setUserEnabledSound(false);
      setIsMuted(true);
      if (media.type === "youtube") {
        syncYouTubeMute(true);
      } else if (vid) {
        vid.muted = true;
      }
    }
  };

  if (!currentBanner) return null;

  const isVideoSlide = media.type === "video" || media.type === "youtube";

  return (
    <section
      ref={containerRef}
      className="relative aspect-[16/7] min-h-[240px] max-h-[430px] w-full overflow-hidden rounded-3xl border border-teal-500/25 bg-[#071017] shadow-2xl shadow-teal-950/30"
    >
      {/* Background Media Layer (exact 100% bounds without CSS transforms so OOPIF iframes never bleed) */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        {media.type === "video" ? (
          <video
            ref={videoRef}
            key={media.src}
            src={media.src}
            autoPlay
            muted={isMuted}
            loop={safeBanners.length <= 1}
            onEnded={() => {
              if (safeBanners.length > 1) {
                setActiveIndex((prev) => (prev + 1) % safeBanners.length);
              }
            }}
            playsInline
            className="h-full w-full object-cover"
          />
        ) : media.type === "youtube" ? (
          <iframe
            ref={iframeRef}
            key={media.videoId || media.src}
            src={media.src}
            onLoad={() => {
              syncYouTubeMute(!(isInView && userEnabledSound && !isMuted));
            }}
            title={currentBanner.title || "Hero Trailer"}
            allow="autoplay; encrypted-media"
            className="pointer-events-none block h-full w-full border-0"
          />
        ) : (
          <AnimatePresence mode="wait">
            <motion.img
              key={media.src || safeIndex}
              src={media.src}
              alt={currentBanner.title || "Featured Movie"}
              initial={{ opacity: 0.35, scale: 1.03 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0.35 }}
              transition={{ duration: 0.38, ease: "easeOut" }}
              className="h-full w-full object-cover"
            />
          </AnimatePresence>
        )}
      </div>

      {/* Gradient Overlay */}
      <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-[#050a0e] via-[#050a0e]/55 to-transparent" />

      {/* Top-Right Sound On/Off Button (Visible on Video/YouTube Slides) */}
      {isVideoSlide && (
        <motion.button
          type="button"
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.94 }}
          onClick={handleToggleSound}
          aria-label={isMuted ? "Turn sound on" : "Turn sound off"}
          className="absolute right-3 top-3 z-20 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-teal-400/25 bg-[#050a0e]/85 px-3 py-1.5 text-xs font-bold text-white backdrop-blur transition hover:border-teal-400/60 hover:bg-[#0b1720] sm:right-4 sm:top-4"
        >
          {isMuted ? (
            <>
              <VolumeX className="h-3.5 w-3.5 text-amber-400" />
              <span>Sound Off</span>
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5 text-teal-400" />
              <span>Sound On</span>
            </>
          )}
        </motion.button>
      )}

      {/* Bottom Content & CTA */}
      <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-end sm:p-7">
        <div className="max-w-2xl space-y-1.5">
          {currentBanner.subtitle && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-0.5 text-[11px] font-bold text-slate-950">
              <Sparkles className="h-3 w-3" />
              {currentBanner.subtitle}
            </span>
          )}
          <h2 className="text-xl font-black tracking-tight text-white sm:text-3xl">
            {currentBanner.title}
          </h2>
          {currentBanner.movie?.movieName && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Film className="h-3.5 w-3.5 text-teal-400" />
              Now Showing: <strong className="text-white">{currentBanner.movie.movieName}</strong>
            </p>
          )}
        </div>

        {currentBanner.movie && (
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => onSelectMovie?.(currentBanner.movie)}
            className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-teal-500 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-teal-500/30 transition hover:bg-teal-400"
          >
            <Ticket className="h-4 w-4" />
            <span>Book Tickets</span>
          </motion.button>
        )}
      </div>

      {/* Previous / Next Arrows & Slide Dots */}
      {safeBanners.length > 1 && (
        <>
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() =>
              setActiveIndex((prev) => (prev - 1 + safeBanners.length) % safeBanners.length)
            }
            aria-label="Previous slide"
            className="absolute left-3 top-1/2 z-20 -translate-y-1/2 rounded-full border border-white/15 bg-[#050a0e]/75 p-2 text-white backdrop-blur transition hover:border-teal-400/50 hover:bg-[#0b1720]"
          >
            <ChevronLeft className="h-4 w-4" />
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => setActiveIndex((prev) => (prev + 1) % safeBanners.length)}
            aria-label="Next slide"
            className="absolute right-3 top-1/2 z-20 -translate-y-1/2 rounded-full border border-white/15 bg-[#050a0e]/75 p-2 text-white backdrop-blur transition hover:border-teal-400/50 hover:bg-[#0b1720]"
          >
            <ChevronRight className="h-4 w-4" />
          </motion.button>

          <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 gap-1.5">
            {safeBanners.map((b, idx) => (
              <button
                key={b._id || idx}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all ${
                  idx === safeIndex ? "w-6 bg-teal-400" : "w-1.5 bg-white/40"
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
