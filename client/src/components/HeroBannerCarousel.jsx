import React, { useEffect, useMemo, useRef, useState } from "react";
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

const getBannerMedia = (url, isMuted) => {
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
    return {
      type: "youtube",
      src: `https://www.youtube.com/embed/${id}?autoplay=1&mute=${
        isMuted ? 1 : 0
      }&loop=1&playlist=${id}&controls=0&showinfo=0&rel=0&modestbranding=1&playsinline=1`,
    };
  }

  return { type: "image", src: trimmed };
};

export default function HeroBannerCarousel({ banners = [], onSelectMovie }) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [userEnabledSound, setUserEnabledSound] = useState(false);
  const [isInView, setIsInView] = useState(true);

  const safeBanners = Array.isArray(banners) && banners.length > 0 ? banners : [];
  const safeIndex = safeBanners.length > 0 ? Math.min(activeIndex, safeBanners.length - 1) : 0;
  const currentBanner = safeBanners[safeIndex] || null;
  const media = useMemo(
    () => getBannerMedia(currentBanner?.imageUrl, isMuted),
    [currentBanner?.imageUrl, isMuted]
  );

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
          setIsMuted(true);
        } else if (userEnabledSound) {
          if (videoRef.current) {
            videoRef.current.muted = false;
            videoRef.current.play().catch(() => {});
          }
          setIsMuted(false);
        }
      },
      { threshold: [0, 0.55, 1] }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [userEnabledSound, safeIndex]);

  // Sync video element mute state when active slide changes
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || media.type !== "video") return;

    const shouldUnmute = isInView && userEnabledSound && !isMuted;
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
      if (vid) {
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
      if (vid) {
        vid.muted = true;
      }
    }
  };

  if (!currentBanner) return null;

  const isVideoSlide = media.type === "video" || media.type === "youtube";

  return (
    <section
      ref={containerRef}
      className="relative aspect-[16/8] min-h-[320px] w-full overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 shadow-2xl"
    >
      {/* Background Media Layer */}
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
          key={media.src}
          src={media.src}
          title={currentBanner.title || "Hero Trailer"}
          allow="autoplay; encrypted-media"
          className="pointer-events-none h-full w-full scale-[1.35] object-cover"
        />
      ) : (
        <img
          src={media.src}
          alt={currentBanner.title || "Featured Movie"}
          className="h-full w-full object-cover"
        />
      )}

      {/* Gradient Overlay */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent" />

      {/* Top-Right Sound On/Off Button (Visible on Video/YouTube Slides) */}
      {isVideoSlide && (
        <button
          type="button"
          onClick={handleToggleSound}
          aria-label={isMuted ? "Turn sound on" : "Turn sound off"}
          className="absolute right-4 top-4 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/80 px-3.5 py-2 text-xs font-bold text-white backdrop-blur transition hover:bg-slate-900"
        >
          {isMuted ? (
            <>
              <VolumeX className="h-4 w-4 text-rose-400" />
              <span>Sound Off</span>
            </>
          ) : (
            <>
              <Volume2 className="h-4 w-4 text-emerald-400" />
              <span>Sound On</span>
            </>
          )}
        </button>
      )}

      {/* Bottom Content & CTA */}
      <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-end sm:p-8">
        <div className="max-w-2xl space-y-2">
          {currentBanner.subtitle && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-3 py-1 text-xs font-bold text-slate-950">
              <Sparkles className="h-3.5 w-3.5" />
              {currentBanner.subtitle}
            </span>
          )}
          <h2 className="text-2xl font-black tracking-tight text-white sm:text-4xl">
            {currentBanner.title}
          </h2>
          {currentBanner.movie?.movieName && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Film className="h-3.5 w-3.5 text-orange-400" />
              Now Showing: <strong className="text-white">{currentBanner.movie.movieName}</strong>
            </p>
          )}
        </div>

        {currentBanner.movie && (
          <button
            type="button"
            onClick={() => onSelectMovie?.(currentBanner.movie)}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-rose-600 px-6 py-3 text-xs font-bold text-white shadow-lg shadow-rose-600/30 transition hover:bg-rose-500"
          >
            <Ticket className="h-4 w-4" />
            <span>Book Tickets</span>
          </button>
        )}
      </div>

      {/* Previous / Next Arrows & Slide Dots */}
      {safeBanners.length > 1 && (
        <>
          <button
            type="button"
            onClick={() =>
              setActiveIndex((prev) => (prev - 1 + safeBanners.length) % safeBanners.length)
            }
            aria-label="Previous slide"
            className="absolute left-3 top-1/2 z-20 -translate-y-1/2 rounded-full border border-white/15 bg-slate-950/70 p-2 text-white backdrop-blur transition hover:bg-slate-900"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setActiveIndex((prev) => (prev + 1) % safeBanners.length)}
            aria-label="Next slide"
            className="absolute right-3 top-1/2 z-20 -translate-y-1/2 rounded-full border border-white/15 bg-slate-950/70 p-2 text-white backdrop-blur transition hover:bg-slate-900"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 gap-1.5">
            {safeBanners.map((b, idx) => (
              <button
                key={b._id || idx}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all ${
                  idx === safeIndex ? "w-6 bg-orange-500" : "w-1.5 bg-white/40"
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
