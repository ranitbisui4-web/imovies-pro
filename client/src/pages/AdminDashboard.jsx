import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  Eye,
  Film,
  Home,
  Image as ImageIcon,
  Layers,
  List,
  Lock,
  MailPlus,
  MapPin,
  Pencil,
  Plus,
  Popcorn,
  Printer,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  Trash2,
  Tv,
  Upload,
  UserCheck,
  UserMinus,
  Users,
  Video,
  X,
  XCircle,
} from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import {
  TIER_META,
  buildTierRows,
  getTheatreSeatTiers,
  normalizeSeatOrientation,
} from "../utils/seatLayout";

const GENRE_OPTIONS = [
  "Action",
  "Thriller",
  "Drama",
  "Sci-Fi",
  "Comedy",
  "Romance",
  "Horror",
  "Adventure",
  "Crime",
  "Fantasy",
];

const LANGUAGE_OPTIONS = [
  "Hindi",
  "English",
  "Bengali",
  "Telugu",
  "Tamil",
  "Malayalam",
  "Kannada",
];

const CERTIFICATION_OPTIONS = ["U", "U/A", "A", "S"];

const PRESET_SHOW_TIMES = [
  { label: "10:30 AM", value: "10:30" },
  { label: "01:45 PM", value: "13:45" },
  { label: "06:15 PM", value: "18:15" },
  { label: "09:30 PM", value: "21:30" },
];

const DELAY_REASONS = [
  "Projector check",
  "Audio / Dolby Atmos calibration",
  "Housekeeping & seat sanitation",
  "Previous show overrun",
  "Power / HVAC stabilization",
];

const EMPTY_MOVIE = {
  movieName: "",
  description: "",
  genres: ["Action", "Thriller"],
  languages: ["Hindi", "English"],
  runtime: 150,
  certification: "U/A",
  rating: 8.5,
  releaseDate: new Date().toISOString().split("T")[0],
  posterUrl: "",
  bannerUrl: "",
  trailerUrl: "",
  cast: "",
  assignedTheatres: [],
};

const EMPTY_THEATRE = {
  theatreName: "",
  city: "",
  location: "",
  screens: 3,
  blackDiamondSeatPrice: 450,
  platinumSeatPrice: 320,
  goldenSeatPrice: 220,
  silverSeatPrice: 140,
  blackDiamondSeatCount: 12,
  platinumSeatCount: 20,
  goldenSeatCount: 30,
  silverSeatCount: 20,
  balconySeatPrice: 320,
  middleSeatPrice: 220,
  lowerSeatPrice: 140,
  balconySeatCount: 20,
  middleSeatCount: 30,
  lowerSeatCount: 20,
  seatOrientation: normalizeSeatOrientation({}),
  isActive: true,
};

const formatTime12h = (time24) => {
  if (!time24 || !time24.includes(":")) return time24 || "";
  const [hStr, mStr] = time24.split(":");
  let h = Number(hStr);
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${String(h).padStart(2, "0")}:${mStr} ${ampm}`;
};

const formatDateLabel = (dateStr) => {
  if (!dateStr) return "Unscheduled Date";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatEndTime12h = (endTimeStr) => {
  if (!endTimeStr || endTimeStr === "TBD") return "TBD";
  const trimmed = String(endTimeStr).trim();
  if (/\b(AM|PM)\b/i.test(trimmed)) return trimmed;
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return trimmed;
  let h = Number(match[1]);
  const m = match[2];
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${String(h).padStart(2, "0")}:${m} ${ampm}`;
};

const parseTimeToMinutes = (time24) => {
  if (!time24 || !time24.includes(":")) return 19 * 60 + 30;
  const [h, m] = time24.split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

const formatMinutesTo12h = (totalMinutes) => {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 || 12;
  return `${String(hours12).padStart(2, "0")}:${String(mins).padStart(2, "0")} ${period}`;
};

const getBannerMediaType = (url) => {
  if (!url) return { type: "none", src: "" };
  const trimmed = String(url).trim();

  if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(trimmed)) {
    return { type: "video", src: trimmed };
  }

  const ytMatch = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (ytMatch && ytMatch[1]) {
    const videoId = ytMatch[1];
    return {
      type: "youtube",
      src: `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&loop=1&playlist=${videoId}&controls=0&showinfo=0&rel=0&modestbranding=1`,
    };
  }

  return { type: "image", src: trimmed };
};

const getDateRangeList = (startStr, endStr) => {
  if (!startStr) return [];
  const start = new Date(`${startStr}T00:00:00`);
  const end = endStr ? new Date(`${endStr}T00:00:00`) : start;
  if (Number.isNaN(start.getTime())) return [startStr];
  if (Number.isNaN(end.getTime()) || end < start) return [startStr];

  const dates = [];
  const cursor = new Date(start);
  let safety = 0;
  while (cursor <= end && safety < 31) {
    dates.push(cursor.toISOString().split("T")[0]);
    cursor.setDate(cursor.getDate() + 1);
    safety += 1;
  }
  return dates;
};

const AdminDashboard = () => {
  const { user, refreshProfile } = useAuth();
  const isManager = user?.role === "manager";
  const isApprovedAdmin = isManager || (user?.role === "admin" && Boolean(user?.isApproved));

  const [tab, setTab] = useState(isManager ? "approvals" : "movies");
  const [movies, setMovies] = useState([]);
  const [theatres, setTheatres] = useState([]);
  const [shows, setShows] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [banners, setBanners] = useState([]);
  const [requests, setRequests] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [adminTheatreSelection, setAdminTheatreSelection] = useState({});
  const [adminTheatreNameDraft, setAdminTheatreNameDraft] = useState({});
  const [cities, setCities] = useState([]);
  const [statusMsg, setStatusMsg] = useState("");
  const [loading, setLoading] = useState(true);

  // Staff profile + Gmail Role Assignment state
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [staffPhoto, setStaffPhoto] = useState("");
  const [staffGovtId, setStaffGovtId] = useState("");
  const [staffRole, setStaffRole] = useState("admin");
  const [staffTheatre, setStaffTheatre] = useState("");
  const [staffTheatreIds, setStaffTheatreIds] = useState([]);
  const [assigningRole, setAssigningRole] = useState(false);

  // Bookings filter & modal state
  const [bookingSearch, setBookingSearch] = useState("");
  const [bookingStatusFilter, setBookingStatusFilter] = useState("ALL");
  const [selectedBookingDetail, setSelectedBookingDetail] = useState(null);
  const [cancellingBookingId, setCancellingBookingId] = useState(null);

  // Movie Drawer & Form state
  const [isMovieDrawerOpen, setIsMovieDrawerOpen] = useState(false);
  const [movieForm, setMovieForm] = useState(EMPTY_MOVIE);
  const [editingMovieId, setEditingMovieId] = useState(null);
  const [customGenre, setCustomGenre] = useState("");
  const [customLanguage, setCustomLanguage] = useState("");
  const [scheduleAfterPublish, setScheduleAfterPublish] = useState(true);
  const [savingMovie, setSavingMovie] = useState(false);
  const [movieSearch, setMovieSearch] = useState("");

  // Quick-Schedule Modal state (supports multi-theatre selection)
  const [quickScheduleModalOpen, setQuickScheduleModalOpen] = useState(false);
  const [quickScheduleForm, setQuickScheduleForm] = useState({
    movie: "",
    theatres: [],
    screenName: "Screen 1 • Dolby Atmos",
    startDate: new Date().toISOString().split("T")[0],
    endDate: new Date().toISOString().split("T")[0],
    timings: ["18:15", "21:30"],
  });
  const [customQuickTime, setCustomQuickTime] = useState("15:00");
  const [schedulingBatch, setSchedulingBatch] = useState(false);

  // Theatres Toolbar, Modal & Status state
  const [theatreSearch, setTheatreSearch] = useState("");
  const [theatreCityFilter, setTheatreCityFilter] = useState("ALL");
  const [isTheatreModalOpen, setIsTheatreModalOpen] = useState(false);
  const [theatreForm, setTheatreForm] = useState(EMPTY_THEATRE);
  const [editingTheatreId, setEditingTheatreId] = useState(null);
  const [theatreFormError, setTheatreFormError] = useState("");
  const [savingTheatre, setSavingTheatre] = useState(false);
  const [theatreActiveOverrides, setTheatreActiveOverrides] = useState({});

  // Per-Theatre Seat Orientation & Tiers Modal state
  const [orientationTheatre, setOrientationTheatre] = useState(null);
  const [orientationDraft, setOrientationDraft] = useState(null);
  const [savingOrientation, setSavingOrientation] = useState(false);

  // Per-Theatre Canteen Staff management (Manager + Approved Theatre Admin)
  const [canteenStaff, setCanteenStaff] = useState([]);
  const [canteenForm, setCanteenForm] = useState({
    username: "",
    email: "",
    phone: "",
    theatreId: "",
  });
  const [savingCanteenStaff, setSavingCanteenStaff] = useState(false);

  // Cities state
  const [newCityName, setNewCityName] = useState("");
  const [newCityState, setNewCityState] = useState("");

  // Hero Banners state & live preview fallback
  const [globalSlideIntervalSec, setGlobalSlideIntervalSec] = useState(5);
  const [previewImgError, setPreviewImgError] = useState(false);
  const [bannerForm, setBannerForm] = useState({
    title: "",
    subtitle: "",
    imageUrl: "",
    movie: "",
    slideIntervalSec: 5,
  });
  const [editingBannerId, setEditingBannerId] = useState(null);

  // Shows & Delay Control state
  const [showViewMode, setShowViewMode] = useState("list");
  const [showTheatreFilter, setShowTheatreFilter] = useState("ALL");
  const [showScreenFilter, setShowScreenFilter] = useState("ALL");
  const [showDateFilter, setShowDateFilter] = useState("ALL");
  const [showSearch, setShowSearch] = useState("");
  const [showsOnlyDelayed, setShowsOnlyDelayed] = useState(false);
  const [expandedDelayId, setExpandedDelayId] = useState(null);
  const [delayDrafts, setDelayDrafts] = useState({});

  const [showForm, setShowForm] = useState({
    movie: "",
    theatre: "",
    screenName: "Screen 1 • Dolby Atmos",
    showdate: new Date().toISOString().split("T")[0],
    showtime: "19:30",
  });

  const fetchBookingsList = async () => {
    try {
      const res = await api.get("/bookings");
      return res.data;
    } catch {
      const fallbackRes = await api.get("/bookings/all").catch(() => ({ data: [] }));
      return fallbackRes.data;
    }
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const citiesRes = await api.get("/manager/cities").catch(() => ({ data: [] }));
      const cityList = Array.isArray(citiesRes.data) ? citiesRes.data : [];
      setCities(cityList);

      if (!isApprovedAdmin) {
        await refreshProfile?.();
        setLoading(false);
        return;
      }

      const [m, t, s, bData, ban] = await Promise.all([
        api.get("/movies").catch(() => ({ data: [] })),
        api.get("/theatres").catch(() => ({ data: [] })),
        api.get("/shows").catch(() => ({ data: [] })),
        fetchBookingsList(),
        api.get("/banners?all=true").catch(() => ({ data: [] })),
      ]);

      const movieList = Array.isArray(m.data) ? m.data : m.data?.movies || [];
      const theatreList = Array.isArray(t.data) ? t.data : t.data?.theatres || [];
      const validMovieIds = new Set(movieList.map((mv) => String(mv._id)));
      const rawShows = Array.isArray(s.data) ? s.data : s.data?.shows || [];
      const showList = rawShows.filter((sh) => {
        const mvId = String(sh?.movie?._id || sh?.movie || "");
        return Boolean(sh?.movie?.movieName) && validMovieIds.has(mvId);
      });
      const bookingList = Array.isArray(bData) ? bData : bData?.bookings || [];
      const bannerList = Array.isArray(ban.data) ? ban.data : ban.data?.banners || [];

      setMovies(movieList);
      setTheatres(theatreList);
      setShows(showList);
      setBookings(bookingList);
      setBanners(bannerList);
      if (bannerList[0]?.slideIntervalSec) {
        setGlobalSlideIntervalSec(Number(bannerList[0].slideIntervalSec) || 5);
      }

      setShowForm((prev) => ({
        ...prev,
        movie: prev.movie || movieList[0]?._id || "",
        theatre: prev.theatre || theatreList[0]?._id || "",
      }));

      setBannerForm((prev) => ({
        ...prev,
        movie: prev.movie || movieList[0]?._id || "",
      }));

      setTheatreForm((prev) => ({
        ...prev,
        city: prev.city || cityList[0]?.name || "",
      }));

      if (isApprovedAdmin) {
        const canteenRes = await api
          .get("/manager/canteen-admins")
          .catch(() => ({ data: [] }));
        setCanteenStaff(Array.isArray(canteenRes.data) ? canteenRes.data : []);
      }

      if (isManager) {
        const [reqRes, usersRes] = await Promise.all([
          api.get("/manager/requests").catch(() => ({ data: [] })),
          api.get("/manager/users").catch(() => ({ data: [] })),
        ]);
        setRequests(Array.isArray(reqRes.data) ? reqRes.data : []);
        setAllUsers(Array.isArray(usersRes.data) ? usersRes.data : []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [isApprovedAdmin, isManager]);

  useEffect(() => {
    setShowForm((prev) => ({
      ...prev,
      movie: prev.movie || movies[0]?._id || "",
      theatre: prev.theatre || theatres[0]?._id || "",
    }));
  }, [movies, theatres]);

  useEffect(() => {
    setBannerForm((prev) => ({
      ...prev,
      movie: prev.movie || movies[0]?._id || "",
    }));
  }, [movies]);

  useEffect(() => {
    setPreviewImgError(false);
  }, [bannerForm.imageUrl]);

  const notify = (msg) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(""), 4500);
  };

  const openNewMovieDrawer = () => {
    setEditingMovieId(null);
    setMovieForm(EMPTY_MOVIE);
    setScheduleAfterPublish(true);
    setIsMovieDrawerOpen(true);
  };

  const openQuickScheduleModal = (movieId = "") => {
    const today = new Date().toISOString().split("T")[0];
    setQuickScheduleForm({
      movie: movieId || movies[0]?._id || "",
      theatres: theatres[0]?._id ? [String(theatres[0]._id)] : [],
      screenName: "Screen 1 • Dolby Atmos",
      startDate: today,
      endDate: today,
      timings: ["18:15", "21:30"],
    });
    setQuickScheduleModalOpen(true);
  };

  const openNewTheatreModal = () => {
    setEditingTheatreId(null);
    setTheatreFormError("");
    setTheatreForm({
      ...EMPTY_THEATRE,
      city: cities[0]?.name || "",
    });
    setIsTheatreModalOpen(true);
  };

  const toggleArrayTag = (field, value) => {
    setMovieForm((prev) => {
      const current = prev[field] || [];
      const exists = current.includes(value);
      return {
        ...prev,
        [field]: exists ? current.filter((item) => item !== value) : [...current, value],
      };
    });
  };

  const handleImageFileUpload = (e, field) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      notify("Please choose an image under 2.5 MB or paste an image URL.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setMovieForm((prev) => ({ ...prev, [field]: reader.result }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAssignRoleByGmail = async (e) => {
    e.preventDefault();
    if (!staffEmail.trim()) return;
    setAssigningRole(true);
    try {
      const isTheatreRole = staffRole === "admin" || staffRole === "canteen_admin";
      const { data } = await api.post("/auth/assign-role", {
        username: staffName.trim(),
        email: staffEmail.trim(),
        phone: staffPhone.trim(),
        photoUrl: staffPhoto.trim(),
        govtId: staffGovtId.trim(),
        role: staffRole,
        theatreName: isTheatreRole ? staffTheatre.trim() : "",
        assignedTheatres: isTheatreRole ? staffTheatreIds : [],
      });
      notify(data.message);
      setStaffName("");
      setStaffEmail("");
      setStaffPhone("");
      setStaffPhoto("");
      setStaffGovtId("");
      setStaffTheatre("");
      setStaffTheatreIds([]);
      loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to assign role by Gmail.");
    } finally {
      setAssigningRole(false);
    }
  };

  const handleSaveMovie = async (e) => {
    e.preventDefault();
    setSavingMovie(true);
    const payload = {
      ...movieForm,
      releaseDate: movieForm.releaseDate || new Date().toISOString().split("T")[0],
      genres: movieForm.genres.join(", "),
      language: movieForm.languages.join(" / "),
    };

    try {
      if (editingMovieId) {
        await api.put(`/movies/${editingMovieId}`, payload);
        notify(`Updated "${movieForm.movieName}" successfully.`);
        setEditingMovieId(null);
        setMovieForm(EMPTY_MOVIE);
        setIsMovieDrawerOpen(false);
        await loadAll();
      } else {
        const { data } = await api.post("/movies", payload);
        const createdMovieId = data?._id || data?.movie?._id || "";
        notify(`Added "${movieForm.movieName}" and notified customers.`);
        setMovieForm(EMPTY_MOVIE);
        setIsMovieDrawerOpen(false);
        await loadAll();

        if (scheduleAfterPublish) {
          openQuickScheduleModal(createdMovieId);
        }
      }
    } catch (err) {
      notify(err.response?.data?.message || "Failed to save movie.");
    } finally {
      setSavingMovie(false);
    }
  };

  const startEditMovie = (m) => {
    const parsedGenres = Array.isArray(m.genres)
      ? m.genres
      : String(m.genres || "")
          .split(",")
          .map((g) => g.trim())
          .filter(Boolean);

    const parsedLanguages = Array.isArray(m.language)
      ? m.language
      : String(m.language || "")
          .split(/[/,]/)
          .map((l) => l.trim())
          .filter(Boolean);

    setEditingMovieId(m._id);
    setMovieForm({
      movieName: m.movieName || "",
      description: m.description || "",
      genres: parsedGenres.length ? parsedGenres : ["Action"],
      languages: parsedLanguages.length ? parsedLanguages : ["Hindi"],
      runtime: m.runtime || 150,
      certification: m.certification || "U/A",
      rating: m.rating || 8.5,
      releaseDate: m.releaseDate
        ? new Date(m.releaseDate).toISOString().split("T")[0]
        : new Date().toISOString().split("T")[0],
      posterUrl: m.posterUrl || "",
      bannerUrl: m.bannerUrl || "",
      trailerUrl: m.trailerUrl || "",
      cast: Array.isArray(m.cast) ? m.cast.join(", ") : m.cast || "",
      assignedTheatres: Array.isArray(m.assignedTheatres)
        ? m.assignedTheatres.map((t) => String(t?._id || t))
        : [],
    });
    setIsMovieDrawerOpen(true);
  };

  const handleDeleteMovie = async (movie) => {
    const confirmed = window.confirm(
      `Delete "${movie.movieName}" from the catalog? Its showtimes will also be removed.`
    );
    if (!confirmed) return;
    try {
      await api.delete(`/movies/${movie._id}`);
      const deletedId = String(movie._id);
      setMovies((prev) => prev.filter((item) => String(item._id) !== deletedId));
      setShows((prev) =>
        prev.filter((s) => String(s.movie?._id || s.movie || "") !== deletedId)
      );
      sessionStorage.removeItem("imovies_movies_cache");
      sessionStorage.removeItem("imovies_shows_cache");
      notify(`Deleted "${movie.movieName}" and its showtimes.`);
      loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to delete movie.");
    }
  };

  const toggleQuickTheatre = (theatreId) => {
    const idStr = String(theatreId);
    setQuickScheduleForm((prev) => {
      const exists = prev.theatres.includes(idStr);
      return {
        ...prev,
        theatres: exists
          ? prev.theatres.filter((t) => t !== idStr)
          : [...prev.theatres, idStr],
      };
    });
  };

  const toggleQuickTiming = (time24) => {
    setQuickScheduleForm((prev) => {
      const exists = prev.timings.includes(time24);
      return {
        ...prev,
        timings: exists
          ? prev.timings.filter((t) => t !== time24)
          : [...prev.timings, time24].sort(),
      };
    });
  };

  const handleBatchScheduleShows = async (e) => {
    e.preventDefault();
    if (!quickScheduleForm.movie || quickScheduleForm.theatres.length === 0) {
      notify("Select a movie and at least one theatre first.");
      return;
    }
    if (quickScheduleForm.timings.length === 0) {
      notify("Select at least one show timing.");
      return;
    }

    const dates = getDateRangeList(quickScheduleForm.startDate, quickScheduleForm.endDate);
    if (dates.length === 0) {
      notify("Select a valid start date.");
      return;
    }

    setSchedulingBatch(true);
    try {
      const requestsToRun = [];
      for (const theatreId of quickScheduleForm.theatres) {
        for (const showdate of dates) {
          for (const showtime of quickScheduleForm.timings) {
            requestsToRun.push(
              api.post("/shows", {
                movie: quickScheduleForm.movie,
                theatre: theatreId,
                screenName: quickScheduleForm.screenName,
                showdate,
                showtime,
              })
            );
          }
        }
      }

      await Promise.all(requestsToRun);
      notify(
        `Scheduled ${requestsToRun.length} showtime(s) across ${quickScheduleForm.theatres.length} theatre(s) and ${dates.length} day(s)!`
      );
      setQuickScheduleModalOpen(false);
      loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to schedule showtimes.");
    } finally {
      setSchedulingBatch(false);
    }
  };

  const handleSaveTheatre = async (e) => {
    e.preventDefault();
    setTheatreFormError("");

    if (!theatreForm.theatreName.trim()) {
      setTheatreFormError("Theatre name is required.");
      return;
    }
    if (!theatreForm.city) {
      setTheatreFormError("Please select a city from the official city list.");
      return;
    }
    if (!theatreForm.location.trim()) {
      setTheatreFormError("Street or mall address is required.");
      return;
    }

    const blackDiamond = Number(theatreForm.blackDiamondSeatPrice);
    const platinum = Number(theatreForm.platinumSeatPrice);
    const golden = Number(theatreForm.goldenSeatPrice);
    const silver = Number(theatreForm.silverSeatPrice);

    if (
      !Number.isFinite(blackDiamond) ||
      !Number.isFinite(platinum) ||
      !Number.isFinite(golden) ||
      !Number.isFinite(silver) ||
      blackDiamond <= 0 ||
      platinum <= 0 ||
      golden <= 0 ||
      silver <= 0
    ) {
      setTheatreFormError(
        "All tier ticket prices (Black Diamond, Platinum, Golden, Silver) must be greater than ₹0."
      );
      return;
    }

    const payload = {
      ...theatreForm,
      blackDiamondSeatPrice: blackDiamond,
      platinumSeatPrice: platinum,
      goldenSeatPrice: golden,
      silverSeatPrice: silver,
      blackDiamondSeatCount: Math.max(0, Number(theatreForm.blackDiamondSeatCount) || 0),
      platinumSeatCount: Math.max(0, Number(theatreForm.platinumSeatCount) || 0),
      goldenSeatCount: Math.max(0, Number(theatreForm.goldenSeatCount) || 0),
      silverSeatCount: Math.max(0, Number(theatreForm.silverSeatCount) || 0),
      balconySeatPrice: platinum,
      middleSeatPrice: golden,
      lowerSeatPrice: silver,
      balconySeatCount: Math.max(0, Number(theatreForm.platinumSeatCount) || 0),
      middleSeatCount: Math.max(0, Number(theatreForm.goldenSeatCount) || 0),
      lowerSeatCount: Math.max(0, Number(theatreForm.silverSeatCount) || 0),
    };

    setSavingTheatre(true);
    try {
      if (editingTheatreId) {
        await api.put(`/theatres/${editingTheatreId}`, payload);
        notify(`Updated theatre "${theatreForm.theatreName}".`);
        setEditingTheatreId(null);
      } else {
        await api.post("/theatres", payload);
        notify(`Added theatre "${theatreForm.theatreName}".`);
      }
      setTheatreForm({ ...EMPTY_THEATRE, city: cities[0]?.name || "" });
      setIsTheatreModalOpen(false);
      loadAll();
    } catch (err) {
      setTheatreFormError(err.response?.data?.message || "Failed to save theatre.");
    } finally {
      setSavingTheatre(false);
    }
  };

  const buildTheatreDraft = (t, overrides = {}) => ({
    theatreName: t.theatreName || "",
    city: t.city || cities[0]?.name || "",
    location: t.location || "",
    screens: t.screens || 3,
    blackDiamondSeatPrice: t.blackDiamondSeatPrice ?? 450,
    platinumSeatPrice: t.platinumSeatPrice ?? t.balconySeatPrice ?? 320,
    goldenSeatPrice: t.goldenSeatPrice ?? t.middleSeatPrice ?? 220,
    silverSeatPrice: t.silverSeatPrice ?? t.lowerSeatPrice ?? 140,
    blackDiamondSeatCount: t.blackDiamondSeatCount ?? 12,
    platinumSeatCount: t.platinumSeatCount ?? t.balconySeatCount ?? 20,
    goldenSeatCount: t.goldenSeatCount ?? t.middleSeatCount ?? 30,
    silverSeatCount: t.silverSeatCount ?? t.lowerSeatCount ?? 20,
    balconySeatPrice: t.platinumSeatPrice ?? t.balconySeatPrice ?? 320,
    middleSeatPrice: t.goldenSeatPrice ?? t.middleSeatPrice ?? 220,
    lowerSeatPrice: t.silverSeatPrice ?? t.lowerSeatPrice ?? 140,
    balconySeatCount: t.platinumSeatCount ?? t.balconySeatCount ?? 20,
    middleSeatCount: t.goldenSeatCount ?? t.middleSeatCount ?? 30,
    lowerSeatCount: t.silverSeatCount ?? t.lowerSeatCount ?? 20,
    seatOrientation: normalizeSeatOrientation(t.seatOrientation),
    isActive: theatreActiveOverrides[t._id] ?? t.isActive ?? true,
    ...overrides,
  });

  const startEditTheatre = (t) => {
    setEditingTheatreId(t._id);
    setTheatreFormError("");
    setTheatreForm(buildTheatreDraft(t));
    setIsTheatreModalOpen(true);
  };

  const handleDuplicateTheatre = (t) => {
    setEditingTheatreId(null);
    setTheatreFormError("");
    setTheatreForm(buildTheatreDraft(t, { theatreName: `${t.theatreName} (Copy)`, isActive: true }));
    setIsTheatreModalOpen(true);
  };

  const openOrientationModal = (t) => {
    setOrientationTheatre(t);
    const orientation = normalizeSeatOrientation(t.seatOrientation);
    setOrientationDraft({
      seatOrientation: orientation,
      blackDiamondSeatPrice: t.blackDiamondSeatPrice ?? 450,
      platinumSeatPrice: t.platinumSeatPrice ?? t.balconySeatPrice ?? 320,
      goldenSeatPrice: t.goldenSeatPrice ?? t.middleSeatPrice ?? 220,
      silverSeatPrice: t.silverSeatPrice ?? t.lowerSeatPrice ?? 140,
      blackDiamondSeatCount: t.blackDiamondSeatCount ?? 12,
      platinumSeatCount: t.platinumSeatCount ?? t.balconySeatCount ?? 20,
      goldenSeatCount: t.goldenSeatCount ?? t.middleSeatCount ?? 30,
      silverSeatCount: t.silverSeatCount ?? t.lowerSeatCount ?? 20,
    });
  };

  const moveTierOrder = (tierKey, delta) => {
    if (!orientationDraft) return;
    const order = [...orientationDraft.seatOrientation.tierOrder];
    const idx = order.indexOf(tierKey);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= order.length) return;
    [order[idx], order[targetIdx]] = [order[targetIdx], order[idx]];
    setOrientationDraft((prev) => ({
      ...prev,
      seatOrientation: { ...prev.seatOrientation, tierOrder: order },
    }));
  };

  const handleSaveOrientation = async (e) => {
    e.preventDefault();
    if (!orientationTheatre || !orientationDraft) return;
    setSavingOrientation(true);
    try {
      const payload = {
        ...orientationDraft,
        seatOrientation: normalizeSeatOrientation(orientationDraft.seatOrientation),
      };
      const { data } = await api.patch(
        `/theatres/${orientationTheatre._id}/seat-orientation`,
        payload
      );
      setTheatres((prev) =>
        prev.map((item) => (item._id === orientationTheatre._id ? data : item))
      );
      notify(`Updated seat orientation for "${orientationTheatre.theatreName}".`);
      setOrientationTheatre(null);
      setOrientationDraft(null);
    } catch (err) {
      notify(err.response?.data?.message || "Failed to save seat orientation.");
    } finally {
      setSavingOrientation(false);
    }
  };

  const handleAddCanteenStaff = async (e) => {
    e.preventDefault();
    const targetTheatreId = canteenForm.theatreId || allowedTheatres[0]?._id || "";
    if (!canteenForm.email.trim() || !targetTheatreId) {
      notify("Please enter staff email and choose a theatre.");
      return;
    }
    setSavingCanteenStaff(true);
    try {
      const { data } = await api.post("/manager/canteen-admins", {
        username: canteenForm.username,
        email: canteenForm.email,
        phone: canteenForm.phone,
        theatreId: targetTheatreId,
      });
      notify(data.message || "Canteen Admin added.");
      setCanteenForm({ username: "", email: "", phone: "", theatreId: targetTheatreId });
      await loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to add Canteen Admin.");
    } finally {
      setSavingCanteenStaff(false);
    }
  };

  const handleRemoveCanteenStaff = async (staffMember) => {
    if (!window.confirm(`Remove ${staffMember.username || staffMember.email} from Canteen Admin?`)) {
      return;
    }
    try {
      const { data } = await api.delete(`/manager/canteen-admins/${staffMember._id}`);
      notify(data.message || "Canteen Admin removed.");
      await loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to remove Canteen Admin.");
    }
  };

  const handleToggleTheatreStatus = async (t) => {
    const currentStatus = theatreActiveOverrides[t._id] ?? t.isActive ?? true;
    const nextStatus = !currentStatus;
    setTheatreActiveOverrides((prev) => ({ ...prev, [t._id]: nextStatus }));
    try {
      await api.put(`/theatres/${t._id}`, { isActive: nextStatus });
      setTheatres((prev) =>
        prev.map((item) => (item._id === t._id ? { ...item, isActive: nextStatus } : item))
      );
      notify(`${t.theatreName} marked ${nextStatus ? "Active" : "Inactive"}.`);
    } catch (err) {
      setTheatreActiveOverrides((prev) => ({ ...prev, [t._id]: currentStatus }));
      notify(err.response?.data?.message || `Failed to update ${t.theatreName} status.`);
    }
  };

  const handleDeleteTheatre = async (t) => {
    const confirmed = window.confirm(
      `Delete theatre "${t.theatreName}"? Scheduled shows linked to this cinema may be affected.`
    );
    if (!confirmed) return;
    try {
      await api.delete(`/theatres/${t._id}`);
      notify(`Deleted theatre "${t.theatreName}".`);
      loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to delete theatre.");
    }
  };

  const handleAddCity = async (e) => {
    e.preventDefault();
    if (!newCityName.trim()) return;
    try {
      await api.post("/manager/cities", { name: newCityName, state: newCityState });
      setNewCityName("");
      setNewCityState("");
      notify("City added to official list.");
      loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to add city");
    }
  };

  const handleDeleteCity = async (cityId) => {
    try {
      await api.delete(`/manager/cities/${cityId}`);
      notify("City removed.");
      loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to remove city.");
    }
  };

  const handleAddShow = async (e) => {
    e.preventDefault();
    if (!showForm.movie || !showForm.theatre) {
      notify("Please add and select both a movie and a theatre first.");
      return;
    }
    try {
      await api.post("/shows", showForm);
      notify("Showtime scheduled.");
      sessionStorage.removeItem("imovies_shows_cache");
      loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to schedule showtime.");
    }
  };

  const toggleShowDelayDrawer = (show) => {
    if (expandedDelayId === show._id) {
      setExpandedDelayId(null);
      return;
    }
    setExpandedDelayId(show._id);
    setDelayDrafts((prev) => ({
      ...prev,
      [show._id]: prev[show._id] || {
        minutes: show.delayMinutes || 20,
        reason: show.delayReason || "Projector check",
      },
    }));
  };

  const handleApplyDelay = async (showId) => {
    try {
      const draft = delayDrafts[showId] || {};
      const delayMinutes = Number(draft.minutes) || 15;
      const reason = (draft.reason || "Technical/cleaning delay").trim();
      const { data } = await api.post(`/shows/${showId}/delay`, { delayMinutes, reason });
      notify(data.message || `Applied +${delayMinutes}m delay & auto-adjusted breaks.`);
      sessionStorage.removeItem("imovies_shows_cache");
      await loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to apply show delay.");
    }
  };

  const allowedTheatres = useMemo(() => {
    if (isManager) return theatres;
    const idSet = new Set(
      Array.isArray(user?.assignedTheatres)
        ? user.assignedTheatres.map((t) => String(t?._id || t))
        : []
    );
    const nameNorm = String(user?.theatreName || "").trim().toLowerCase();
    const matched = theatres.filter(
      (t) =>
        idSet.has(String(t._id)) ||
        (nameNorm && String(t.theatreName || "").trim().toLowerCase() === nameNorm)
    );
    return matched.length > 0 ? matched : theatres;
  }, [isManager, theatres, user]);
  const getMoviesForTheatre = (theatreId) => {
    if (isManager || !theatreId) return movies;
    return movies.filter((m) => {
      const assigned = Array.isArray(m.assignedTheatres) ? m.assignedTheatres : [];
      if (assigned.length === 0) return true;
      return assigned.some((t) => String(t?._id || t) === String(theatreId));
    });
  };
  const toggleAdminTheatreSelection = (targetId, theatreId, defaultTheatreName = "") => {
    const tKey = String(targetId);
    const idStr = String(theatreId);
    setAdminTheatreSelection((prev) => {
      const current = Array.isArray(prev[tKey]) ? prev[tKey] : [];
      const exists = current.includes(idStr);
      const nextIds = exists ? current.filter((x) => x !== idStr) : [...current, idStr];
      const names = nextIds
        .map((id) => theatres.find((t) => String(t._id) === id)?.theatreName)
        .filter(Boolean);
      setAdminTheatreNameDraft((namePrev) => ({
        ...namePrev,
        [tKey]: names.length > 0 ? names.join(", ") : (namePrev[tKey] ?? defaultTheatreName),
      }));
      return { ...prev, [tKey]: nextIds };
    });
  };
  const startEditBanner = (banner) => {
    setEditingBannerId(banner._id);
    setBannerForm({
      title: banner.title || "",
      subtitle: banner.subtitle || "",
      imageUrl: banner.imageUrl || "",
      movie: banner.movie?._id || banner.movie || "",
      slideIntervalSec: Number(banner.slideIntervalSec) || Number(globalSlideIntervalSec) || 5,
    });
  };
  const cancelEditBanner = () => {
    setEditingBannerId(null);
    setBannerForm({
      title: "",
      subtitle: "",
      imageUrl: "",
      movie: movies[0]?._id || "",
      slideIntervalSec: Number(globalSlideIntervalSec) || 5,
    });
  };
  const handleAddBanner = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...bannerForm,
        movie: bannerForm.movie || null,
        slideIntervalSec: Number(globalSlideIntervalSec) || 5,
      };
      if (editingBannerId) {
        await api.put(`/banners/${editingBannerId}`, payload);
        notify("Hero banner updated.");
        setEditingBannerId(null);
      } else {
        await api.post("/banners", payload);
        notify("Hero banner published to Home slideshow.");
      }
      sessionStorage.removeItem("imovies_banners_cache");
      setBannerForm({
        title: "",
        subtitle: "",
        imageUrl: "",
        movie: movies[0]?._id || "",
        slideIntervalSec: Number(globalSlideIntervalSec) || 5,
      });
      await loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to publish banner.");
    }
  };

  const handleReorderBanner = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= banners.length) return;
    const reordered = [...banners];
    const temp = reordered[index];
    reordered[index] = reordered[targetIndex];
    reordered[targetIndex] = temp;
    const withOrder = reordered.map((b, i) => ({ ...b, order: i }));
    setBanners(withOrder);
    sessionStorage.removeItem("imovies_banners_cache");
    try {
      await Promise.all(
        withOrder.map((b, i) => api.put(`/banners/${b._id}`, { order: i }))
      );
      notify(`Moved banner ${direction < 0 ? "up" : "down"} in slideshow order.`);
    } catch (err) {
      notify(err.response?.data?.message || "Failed to save banner order.");
      loadAll();
    }
  };

  const handleDeleteBanner = async (bannerId) => {
    try {
      await api.delete(`/banners/${bannerId}`);
      sessionStorage.removeItem("imovies_banners_cache");
      notify("Banner removed.");
      await loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to remove banner.");
    }
  };

  const handleApproveAdmin = async (id) => {
    try {
      const selectedIds = adminTheatreSelection[String(id)] || [];
      const customName = String(adminTheatreNameDraft[String(id)] ?? "").trim();
      const { data } = await api.patch(`/manager/requests/${id}/approve`, {
        assignedTheatres: selectedIds,
        theatreName: customName,
      });
      notify(data.message);
      loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to approve request.");
    }
  };

  const handleRejectAdmin = async (id) => {
    try {
      const { data } = await api.patch(`/manager/requests/${id}/reject`);
      notify(data.message);
      loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to reject request.");
    }
  };

  const handleChangeUserRole = async (id, newRole) => {
    try {
      const selectedIds = adminTheatreSelection[String(id)] || [];
      const customName = String(adminTheatreNameDraft[String(id)] ?? "").trim();
      const { data } = await api.patch(`/manager/users/${id}/role`, {
        role: newRole,
        ...(newRole === "admin" || newRole === "canteen_admin"
          ? { assignedTheatres: selectedIds, theatreName: customName }
          : {}),
      });
      notify(data.message);
      loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to update user role.");
    }
  };

  const handleCancelBooking = async (booking) => {
    if (!booking?._id || booking.status === "CANCELLED") return;
    const confirmed = window.confirm(
      `Cancel booking ${booking.bookingId || booking._id} for "${booking.movieTitle}" and process refund?`
    );
    if (!confirmed) return;

    setCancellingBookingId(booking._id);
    try {
      const { data } = await api.patch(`/bookings/${booking._id}/cancel`);
      notify(data?.message || `Booking ${booking.bookingId || ""} cancelled.`);
      if (selectedBookingDetail?._id === booking._id) {
        setSelectedBookingDetail(null);
      }
      await loadAll();
    } catch (err) {
      notify(err.response?.data?.message || "Failed to cancel booking.");
    } finally {
      setCancellingBookingId(null);
    }
  };

  const activeMoviesById = useMemo(
    () => new Set(movies.map((m) => String(m._id))),
    [movies]
  );

  const activeShows = useMemo(
    () =>
      shows.filter((s) => {
        const mvId = String(s?.movie?._id || s?.movie || "");
        return Boolean(s?.movie?.movieName) && activeMoviesById.has(mvId);
      }),
    [shows, activeMoviesById]
  );

  const filteredMovies = useMemo(() => {
    const q = movieSearch.trim().toLowerCase();
    if (!q) return movies;
    return movies.filter(
      (m) =>
        String(m.movieName || "").toLowerCase().includes(q) ||
        String(m.language || "").toLowerCase().includes(q) ||
        String(Array.isArray(m.genres) ? m.genres.join(" ") : m.genres || "")
          .toLowerCase()
          .includes(q)
    );
  }, [movies, movieSearch]);

  const showCountByMovie = useMemo(() => {
    const counts = {};
    for (const s of activeShows) {
      const id = String(s.movie?._id || s.movie || "");
      if (id) counts[id] = (counts[id] || 0) + 1;
    }
    return counts;
  }, [activeShows]);

  const availableFilterCities = useMemo(() => {
    const set = new Set(["Hyderabad", "Bengaluru", "Durgapur"]);
    cities.forEach((c) => c?.name && set.add(c.name));
    theatres.forEach((t) => t?.city && set.add(t.city));
    return Array.from(set);
  }, [cities, theatres]);

  const filteredTheatres = useMemo(() => {
    const q = theatreSearch.trim().toLowerCase();
    return theatres.filter((t) => {
      if (
        theatreCityFilter !== "ALL" &&
        String(t.city || "").toLowerCase() !== theatreCityFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(t.theatreName || "").toLowerCase().includes(q) ||
        String(t.location || "").toLowerCase().includes(q) ||
        String(t.city || "").toLowerCase().includes(q)
      );
    });
  }, [theatres, theatreSearch, theatreCityFilter]);

  const theatreLiveMetrics = useMemo(() => {
    const todayStr = new Date().toISOString().split("T")[0];
    const map = {};

    for (const t of theatres) {
      const id = String(t._id);
      const tName = String(t.theatreName || "").toLowerCase();
      const seatCapPerShow =
        (Number(t.balconySeatCount) || 20) +
        (Number(t.middleSeatCount) || 30) +
        (Number(t.lowerSeatCount) || 20);

      const tShows = activeShows.filter(
        (s) => String(s.theatre?._id || s.theatre || "") === id
      );
      const todayShows = tShows.filter((s) => s.showdate === todayStr);
      const activeShowsForCalc = todayShows.length > 0 ? todayShows : tShows;

      const tBookings = bookings.filter(
        (b) =>
          b.status === "CONFIRMED" &&
          String(b.theatreName || "").toLowerCase() === tName
      );
      const todayBookings = tBookings.filter((b) => b.showdate === todayStr);
      const bookingsForCalc = todayBookings.length > 0 ? todayBookings : tBookings;

      const revenue = bookingsForCalc.reduce((sum, b) => sum + (b.totalPrice || 0), 0);
      const bookedSeats = bookingsForCalc.reduce(
        (sum, b) => sum + (Array.isArray(b.seats) ? b.seats.length : 0),
        0
      );
      const totalCapacity = activeShowsForCalc.length * seatCapPerShow;
      const occupancyPct =
        totalCapacity > 0 ? Math.min(100, Math.round((bookedSeats / totalCapacity) * 100)) : 0;

      map[id] = {
        totalSeats: seatCapPerShow,
        occupancyPct,
        revenue,
      };
    }
    return map;
  }, [theatres, activeShows, bookings]);

  const selectedQuickTheatres = useMemo(
    () =>
      theatres.filter((t) => quickScheduleForm.theatres.includes(String(t._id))),
    [theatres, quickScheduleForm.theatres]
  );

  const selectedShowMovie = useMemo(
    () => movies.find((m) => String(m._id) === String(showForm.movie)),
    [movies, showForm.movie]
  );

  const selectedBannerMovie = useMemo(
    () => movies.find((m) => String(m._id) === String(bannerForm.movie)),
    [movies, bannerForm.movie]
  );

  const previewMedia = useMemo(
    () => getBannerMediaType(bannerForm.imageUrl),
    [bannerForm.imageUrl]
  );

  const showPreviewCalc = useMemo(() => {
    const startMins = parseTimeToMinutes(showForm.showtime);
    const runtime = Number(selectedShowMovie?.runtime) || 150;
    const breakMins = 20;
    const breakStart = startMins + Math.floor(runtime / 2);
    const breakEnd = breakStart + breakMins;
    const endMins = startMins + runtime + breakMins;
    const hasConflict = activeShows.some(
      (s) =>
        String(s.theatre?._id || s.theatre || "") === String(showForm.theatre) &&
        s.showdate === showForm.showdate &&
        (s.effectiveStartTime || s.showtime) === showForm.showtime
    );

    return {
      breakLabel: `${formatMinutesTo12h(breakStart)} – ${formatMinutesTo12h(breakEnd)} (${breakMins}m)`,
      endLabel: formatMinutesTo12h(endMins),
      hasConflict,
    };
  }, [showForm, selectedShowMovie, activeShows]);

  const showDateOptions = useMemo(() => {
    const set = new Set();
    activeShows.forEach((s) => s?.showdate && set.add(s.showdate));
    return Array.from(set).sort();
  }, [activeShows]);

  const showScreenOptions = useMemo(() => {
    const set = new Set(["Screen 1", "Screen 2", "Screen 3"]);
    activeShows.forEach((s) => s?.screenName && set.add(s.screenName));
    return Array.from(set);
  }, [activeShows]);

  const filteredShows = useMemo(() => {
    const q = showSearch.trim().toLowerCase();
    return activeShows.filter((s) => {
      if (showsOnlyDelayed && !(Number(s.delayMinutes) > 0)) return false;
      const tId = String(s.theatre?._id || s.theatre || "");
      if (showTheatreFilter !== "ALL" && tId !== showTheatreFilter) return false;
      if (
        showScreenFilter !== "ALL" &&
        !String(s.screenName || "").toLowerCase().includes(showScreenFilter.toLowerCase())
      ) {
        return false;
      }
      if (showDateFilter !== "ALL" && s.showdate !== showDateFilter) return false;
      if (!q) return true;
      return (
        String(s.movie?.movieName || "").toLowerCase().includes(q) ||
        String(s.theatre?.theatreName || "").toLowerCase().includes(q) ||
        String(s.screenName || "").toLowerCase().includes(q)
      );
    });
  }, [activeShows, showsOnlyDelayed, showTheatreFilter, showScreenFilter, showDateFilter, showSearch]);

  const showsGroupedByDate = useMemo(() => {
    const map = new Map();
    for (const s of filteredShows) {
      const dateKey = s.showdate || "No Date";
      if (!map.has(dateKey)) map.set(dateKey, []);
      map.get(dateKey).push(s);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, items]) => ({
        dateKey,
        label: formatDateLabel(dateKey),
        items: [...items].sort((a, b) =>
          (a.effectiveStartTime || a.showtime || "").localeCompare(
            b.effectiveStartTime || b.showtime || ""
          )
        ),
      }));
  }, [filteredShows]);
const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      if (bookingStatusFilter !== "ALL" && b.status !== bookingStatusFilter) return false;
      if (!q) return true;
      return (
        String(b.movieTitle || "").toLowerCase().includes(q) ||
        String(b.bookingId || "").toLowerCase().includes(q) ||
        String(b.theatreName || "").toLowerCase().includes(q) ||
        String(b.user?.username || "").toLowerCase().includes(q) ||
        String(b.user?.email || "").toLowerCase().includes(q)
      );
    });
  }, [bookings, bookingSearch, bookingStatusFilter]);

  const handleExportBookingsCsv = () => {
    const headers = [
      "Booking ID",
      "Created At",
      "Customer Name",
      "Customer Email",
      "Movie",
      "Theatre",
      "Showdate",
      "Showtime",
      "Seats",
      "Tickets",
      "Total Price (INR)",
      "Status",
    ];
    const rows = filteredBookings.map((b) => [
      b.bookingId || b._id || "",
      b.createdAt ? new Date(b.createdAt).toLocaleString("en-IN") : "",
      b.user?.username || b.customerName || "Guest",
      b.user?.email || b.customerEmail || "",
      b.movieTitle || "",
      b.theatreName || "",
      b.showdate || "",
      b.showtime || "",
      `"${(b.seats || []).join(", ")}"`,
      Array.isArray(b.seats) ? b.seats.length : 0,
      b.totalPrice ?? 0,
      b.status || "",
    ]);

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `imovies-bookings-${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notify(`Exported ${filteredBookings.length} booking row(s) to CSV.`);
  };

  const handlePrintBookings = () => {
    window.print();
  };

  if (!isApprovedAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-amber-500/30 bg-[#111827] p-8 shadow-2xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-black text-white">Admin Access Pending Approval</h1>
          <p className="mt-2 text-sm text-slate-400">
            Your Theatre Admin registration is awaiting verification from the Head Manager.
          </p>
          <button
            onClick={loadAll}
            className="mt-6 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            Check Approval Status
          </button>
        </div>
      </div>
    );
  }

  const confirmedBookings = bookings.filter((b) => b.status === "CONFIRMED");
  const cancelledBookings = bookings.filter((b) => b.status === "CANCELLED");
  const upgraded90Count = cancelledBookings.filter(
    (b) => b.refundUpgradedTo90 || b.refundRate === 90
  ).length;
  const delayedShowsCount = activeShows.filter((s) => Number(s.delayMinutes) > 0).length;

  const totalRevenue = confirmedBookings.reduce((sum, b) => sum + (b.totalPrice || 0), 0);

  const activeManagers = allUsers.filter((u) => u.role === "manager");
  const activeAdmins = allUsers.filter((u) => u.role === "admin" && u.isApproved);
  const activeCanteenAdmins = allUsers.filter((u) => u.role === "canteen_admin" && u.isApproved);

  const batchDaysCount = getDateRangeList(
    quickScheduleForm.startDate,
    quickScheduleForm.endDate
  ).length;
  const selectedTheatresCount = quickScheduleForm.theatres.length;
  const totalBatchShows =
    selectedTheatresCount * batchDaysCount * quickScheduleForm.timings.length;

  const navItems = [
    ...(isManager
      ? [{ id: "approvals", label: `Approvals, Team & Cities (${requests.length})`, icon: Crown }]
      : []),
    { id: "canteen_staff", label: `Canteen Staff (${canteenStaff.length})`, icon: Popcorn },
    { id: "movies", label: "Movies & Trailers", icon: Film },
    { id: "theatres", label: "Theatres & Seat Layout", icon: Building2 },
    { id: "shows", label: "Shows & Delay Control", icon: CalendarClock },
    { id: "banners", label: "Hero Banners", icon: ImageIcon },
    { id: "bookings", label: "All Bookings", icon: Ticket },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      {/* Compact Breadcrumb & Title Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.history.back()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
          <Link
            to="/"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-400 transition hover:bg-slate-800/70 hover:text-white"
          >
            <Home className="h-3.5 w-3.5" />
            <span>Home</span>
          </Link>
          <span className="text-xs text-slate-600">/</span>
          <span className="text-xs font-semibold text-orange-400">
            {isManager ? "Manager Governance" : "Admin Studio"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/customers"
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <Users className="h-3.5 w-3.5" />
            <span>Registered Customers &amp; Export</span>
          </Link>
          <h1 className="flex items-center gap-2 text-lg font-black tracking-tight text-white sm:text-xl">
            {isManager ? (
              <>
                <Crown className="h-5 w-5 text-amber-400" />
                Manager <span className="text-rose-500">Governance & Control</span>
              </>
            ) : (
              <>
                <ShieldCheck className="h-5 w-5 text-rose-500" />
                Cinema <span className="text-rose-500">Admin Studio</span>
              </>
            )}
          </h1>
        </div>
      </div>

      {/* Compact Interactive KPI Strip */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setTab("bookings");
            setBookingStatusFilter("CONFIRMED");
          }}
          className={`group cursor-pointer rounded-2xl border bg-[#111827] px-4 py-3 text-left transition ${
            tab === "bookings" && bookingStatusFilter === "CONFIRMED"
              ? "border-emerald-500/60 ring-1 ring-emerald-500/20"
              : "border-slate-800 hover:border-slate-700"
          }`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 group-hover:text-slate-300">
            Confirmed Tickets
          </p>
          <p className="mt-0.5 text-2xl font-black leading-tight text-emerald-400">
            {confirmedBookings.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Across {activeShows.length} scheduled show(s)
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab("theatres");
            setTheatreCityFilter("ALL");
          }}
          className={`group cursor-pointer rounded-2xl border bg-[#111827] px-4 py-3 text-left transition ${
            tab === "theatres"
              ? "border-indigo-500/60 ring-1 ring-indigo-500/20"
              : "border-slate-800 hover:border-slate-700"
          }`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 group-hover:text-slate-300">
            Gross Ticket Revenue
          </p>
          <p className="mt-0.5 text-2xl font-black leading-tight text-white">
            ₹{totalRevenue.toLocaleString("en-IN")}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {theatres.length} active cinema(s)
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab("bookings");
            setBookingStatusFilter("CANCELLED");
          }}
          className={`group cursor-pointer rounded-2xl border bg-[#111827] px-4 py-3 text-left transition ${
            tab === "bookings" && bookingStatusFilter === "CANCELLED"
              ? "border-amber-500/60 ring-1 ring-amber-500/20"
              : "border-slate-800 hover:border-slate-700"
          }`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 group-hover:text-slate-300">
            Refunds & 90% Upgrades
          </p>
          <p className="mt-0.5 text-2xl font-black leading-tight text-amber-400">
            {cancelledBookings.length}{" "}
            <span className="text-xs font-bold text-emerald-400">
              ({upgraded90Count} @ 90%)
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            75% base • 90% on seat rebook
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab("shows");
            setShowsOnlyDelayed((prev) => (tab === "shows" ? !prev : true));
          }}
          className={`group cursor-pointer rounded-2xl border bg-[#111827] px-4 py-3 text-left transition ${
            tab === "shows" && showsOnlyDelayed
              ? "border-rose-500/60 ring-1 ring-rose-500/20"
              : "border-slate-800 hover:border-slate-700"
          }`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 group-hover:text-slate-300">
            Schedule Adjustments
          </p>
          <p className="mt-0.5 text-2xl font-black leading-tight text-rose-400">
            {delayedShowsCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Break-buffer auto-recovery active
          </p>
        </button>
      </div>

      {statusMsg && (
        <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300">
          {statusMsg}
        </div>
      )}

      {/* Single-Row Non-Wrapping Admin Navigation Tabs */}
      <div className="mb-6 flex flex-nowrap items-center gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = tab === item.id;
          const isBannerActive = isActive && item.id === "banners";
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                if (item.id === "shows") setShowsOnlyDelayed(false);
              }}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs transition ${
                isBannerActive
                  ? "bg-orange-500 font-semibold text-slate-950 shadow-sm"
                  : isActive
                  ? "bg-rose-600 font-bold text-white shadow-sm"
                  : "border border-slate-800 bg-slate-900 font-semibold text-slate-300 hover:border-slate-700 hover:text-white"
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 ${
                  isBannerActive ? "text-slate-950" : isActive ? "text-white" : "text-slate-400"
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="p-12 text-center text-sm text-slate-400">Loading workspace...</div>
      ) : (
        <>
          {tab === "approvals" && isManager && (
            <div className="space-y-8">
              <div className="rounded-3xl border border-amber-500/30 bg-[#111827] p-6">
                <h2 className="mb-1 flex items-center gap-2 text-base font-bold text-amber-300">
                  <MailPlus className="h-4 w-4 text-amber-400" />
                  Add Head Manager / Theatre Admin / Canteen Admin by Gmail
                </h2>
                <p className="mb-4 text-xs text-slate-400">
                  Enter staff details and Gmail address. When they sign in with Google, they
                  automatically enter with their assigned role.
                </p>

                <form
                  onSubmit={handleAssignRoleByGmail}
                  className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
                >
                  <input
                    type="text"
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="Full Name *"
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs text-white outline-none focus:border-amber-400"
                  />

                  <input
                    type="email"
                    required
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="Gmail Address (user@gmail.com) *"
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs text-white outline-none focus:border-amber-400"
                  />

                  <input
                    type="tel"
                    required
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="Mobile Number *"
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs text-white outline-none focus:border-amber-400"
                  />

                  <input
                    type="url"
                    value={staffPhoto}
                    onChange={(e) => setStaffPhoto(e.target.value)}
                    placeholder="Profile Photo URL (optional)"
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs text-white outline-none focus:border-amber-400"
                  />

                  <input
                    type="text"
                    value={staffGovtId}
                    onChange={(e) => setStaffGovtId(e.target.value)}
                    placeholder="Govt ID Number (optional)"
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs text-white outline-none focus:border-amber-400"
                  />

                  <select
                    value={staffRole}
                    onChange={(e) => setStaffRole(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs font-semibold text-white outline-none focus:border-amber-400"
                  >
                    <option value="admin">Theatre Admin</option>
                    <option value="canteen_admin">Canteen Admin (Per-Theatre)</option>
                    <option value="manager">Head Manager</option>
                  </select>

                  {(staffRole === "admin" || staffRole === "canteen_admin") && (
                    <div className="space-y-2 sm:col-span-2">
                      {theatres.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {theatres.map((t) => {
                            const idStr = String(t._id);
                            const selected = staffTheatreIds.includes(idStr);
                            return (
                              <button
                                key={t._id}
                                type="button"
                                onClick={() => {
                                  const nextIds = selected
                                    ? staffTheatreIds.filter((x) => x !== idStr)
                                    : [...staffTheatreIds, idStr];
                                  setStaffTheatreIds(nextIds);
                                  const names = nextIds
                                    .map((id) => theatres.find((th) => String(th._id) === id)?.theatreName)
                                    .filter(Boolean);
                                  setStaffTheatre(names.join(", "));
                                }}
                                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                                  selected
                                    ? "border-amber-400 bg-amber-500 text-slate-950"
                                    : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                                }`}
                              >
                                {t.theatreName}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <input
                        type="text"
                        value={staffTheatre}
                        onChange={(e) => setStaffTheatre(e.target.value)}
                        placeholder="Assigned Theatre Name (select above or type)"
                        className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs text-white outline-none focus:border-amber-400"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={assigningRole}
                    className="rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {assigningRole ? "Saving Staff..." : "Save & Assign Role"}
                  </button>
                </form>
              </div>

              <div className="grid gap-6 lg:grid-cols-3">
                <div className="rounded-3xl border border-amber-500/30 bg-[#111827] p-6">
                  <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-amber-400">
                    <Crown className="h-4 w-4" /> Head Managers ({activeManagers.length})
                  </h3>
                  <div className="space-y-3">
                    {activeManagers.map((mgr) => (
                      <div
                        key={mgr._id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-3"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={
                              mgr.photoUrl ||
                              `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                mgr.username || "Manager"
                              )}&background=f59e0b&color=0f172a`
                            }
                            alt={mgr.username}
                            className="h-11 w-11 rounded-full border border-amber-400/50 object-cover"
                          />
                          <div>
                            <p className="text-xs font-bold text-white">
                              {mgr.username}
                              {String(mgr._id) === String(user?.id || user?._id) && (
                                <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                  You
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-400">{mgr.email}</p>
                            <p className="text-[11px] text-slate-300">
                              {mgr.phone ? `Mobile: ${mgr.phone}` : "No mobile"}
                              {mgr.govtId ? ` • ID: ${mgr.govtId}` : ""}
                            </p>
                          </div>
                        </div>

                        {String(mgr._id) !== String(user?.id || user?._id) && (
                          <button
                            onClick={() => handleChangeUserRole(mgr._id, "user")}
                            className="flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/15"
                          >
                            <UserMinus className="h-3.5 w-3.5" /> Remove Manager
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-slate-800 bg-[#111827] p-6">
                  <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-rose-400">
                    <ShieldCheck className="h-4 w-4" /> Theatre Admins ({activeAdmins.length})
                  </h3>
                  <div className="space-y-3">
                    {activeAdmins.map((adm) => (
                      <div
                        key={adm._id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-3"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={
                              adm.photoUrl ||
                              `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                adm.username || "Admin"
                              )}&background=e11d48&color=ffffff`
                            }
                            alt={adm.username}
                            className="h-11 w-11 rounded-full border border-rose-500/40 object-cover"
                          />
                          <div>
                            <p className="text-xs font-bold text-white">{adm.username}</p>
                            <p className="text-[11px] text-slate-400">{adm.email}</p>
                            <p className="text-[11px] text-slate-300">
                              {adm.phone ? `Mobile: ${adm.phone}` : "No mobile"}
                              {adm.govtId ? ` • ID: ${adm.govtId}` : ""}
                            </p>
                            <p className="text-[11px] text-amber-300">
                              Theatre: {adm.theatreName || "Assigned Cinema"}
                            </p>
                          </div>
                        </div>

                        <button
                          onClick={() => handleChangeUserRole(adm._id, "user")}
                          className="flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/15"
                        >
                          <UserMinus className="h-3.5 w-3.5" /> Remove Admin
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-amber-500/20 bg-[#111827] p-6">
                  <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-amber-300">
                    <Popcorn className="h-4 w-4" /> Canteen Admins ({activeCanteenAdmins.length})
                  </h3>
                  <div className="space-y-3">
                    {activeCanteenAdmins.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No approved Canteen Admins yet. Assign or approve one for each theatre.
                      </p>
                    ) : (
                      activeCanteenAdmins.map((cadm) => (
                        <div
                          key={cadm._id}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-3"
                        >
                          <div className="flex items-center gap-3">
                            <img
                              src={
                                cadm.photoUrl ||
                                `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                  cadm.username || "Canteen"
                                )}&background=d97706&color=ffffff`
                              }
                              alt={cadm.username}
                              className="h-11 w-11 rounded-full border border-amber-500/40 object-cover"
                            />
                            <div>
                              <p className="text-xs font-bold text-white">{cadm.username}</p>
                              <p className="text-[11px] text-slate-400">{cadm.email}</p>
                              <p className="text-[11px] text-amber-300">
                                Theatre:{" "}
                                {(cadm.assignedTheatres || [])
                                  .map((t) => t?.theatreName)
                                  .filter(Boolean)
                                  .join(", ") ||
                                  cadm.theatreName ||
                                  "Assigned Cinema"}
                              </p>
                            </div>
                          </div>

                          <button
                            onClick={() => handleChangeUserRole(cadm._id, "user")}
                            className="flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/15"
                          >
                            <UserMinus className="h-3.5 w-3.5" /> Remove
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {requests.length > 0 && (
                <div className="rounded-3xl border border-slate-800 bg-[#111827] p-6">
                  <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-white">
                    <Crown className="h-4 w-4 text-amber-400" />
                    Pending Admin &amp; Canteen Admin Requests ({requests.length})
                  </h2>

                  <div className="grid gap-4 md:grid-cols-2">
                    {requests.map((reqUser) => {
                      const isCanteenReq = reqUser.role === "canteen_admin";
                      const selectedIds = adminTheatreSelection[String(reqUser._id)] ||
                        (reqUser.assignedTheatres || []).map((t) => String(t?._id || t));
                      return (
                        <div
                          key={reqUser._id}
                          className="rounded-2xl border border-amber-500/30 bg-slate-900/90 p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-white">{reqUser.username}</h3>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                isCanteenReq
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-rose-500/20 text-rose-300"
                              }`}
                            >
                              {isCanteenReq ? "Canteen Admin" : "Theatre Admin"}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400">{reqUser.email}</p>
                          <p className="mt-1 text-xs text-amber-300">
                            Theatre:{" "}
                            <strong>{reqUser.theatreRequestName || reqUser.theatreName || "Not specified"}</strong>
                          </p>
                          {theatres.length > 0 && (
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {theatres.map((t) => {
                                const active = selectedIds.includes(String(t._id));
                                return (
                                  <button
                                    key={t._id}
                                    type="button"
                                    onClick={() =>
                                      toggleAdminTheatreSelection(
                                        reqUser._id,
                                        t._id,
                                        reqUser.theatreRequestName || ""
                                      )
                                    }
                                    className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                      active
                                        ? "border-amber-400 bg-amber-500 text-slate-950"
                                        : "border-slate-700 bg-slate-950 text-slate-300"
                                    }`}
                                  >
                                    {t.theatreName}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                          <div className="mt-4 flex gap-2">
                            <button
                              onClick={() => handleApproveAdmin(reqUser._id)}
                              className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />{" "}
                              {isCanteenReq ? "Approve Canteen Admin" : "Approve Admin"}
                            </button>
                            <button
                              onClick={() => handleRejectAdmin(reqUser._id)}
                              className="flex items-center justify-center gap-1 rounded-xl border border-rose-500/40 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/10"
                            >
                              <XCircle className="h-3.5 w-3.5" /> Reject
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="rounded-3xl border border-slate-800 bg-[#111827] p-6">
                <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-white">
                  <MapPin className="h-4 w-4 text-rose-400" />
                  Official City List (For Theatre Selection)
                </h2>
                <form onSubmit={handleAddCity} className="mb-4 flex flex-wrap gap-2">
                  <input
                    value={newCityName}
                    onChange={(e) => setNewCityName(e.target.value)}
                    placeholder="City name (e.g., Durgapur, Kolkata)"
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white"
                  />
                  <input
                    value={newCityState}
                    onChange={(e) => setNewCityState(e.target.value)}
                    placeholder="State (optional)"
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="flex items-center gap-1 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add City
                  </button>
                </form>

                <div className="flex flex-wrap gap-2">
                  {cities.map((c) => (
                    <span
                      key={c._id}
                      className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200"
                    >
                      {c.name}
                      {c.state ? ` (${c.state})` : ""}
                      <button
                        onClick={() => handleDeleteCity(c._id)}
                        className="text-slate-400 hover:text-rose-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "movies" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#111827] p-3.5">
                <div className="relative w-full sm:max-w-sm">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={movieSearch}
                    onChange={(e) => setMovieSearch(e.target.value)}
                    placeholder="Filter catalog by title, language, or genre..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-rose-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openQuickScheduleModal()}
                    className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20"
                  >
                    <CalendarClock className="h-4 w-4" /> Quick-Schedule Shows
                  </button>
                  <button
                    type="button"
                    onClick={openNewMovieDrawer}
                    className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-rose-600/20 hover:bg-rose-700"
                  >
                    <Plus className="h-4 w-4" /> Add New Movie
                  </button>
                </div>
              </div>

              {filteredMovies.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-800 bg-[#111827]/60 p-12 text-center">
                  <Film className="mx-auto mb-3 h-10 w-10 text-slate-600" />
                  <h3 className="text-base font-bold text-white">No Movies in Catalog Yet</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Publish your first movie and immediately schedule showtimes across your theatres.
                  </p>
                  <button
                    type="button"
                    onClick={openNewMovieDrawer}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    <Plus className="h-4 w-4" /> Add New Movie
                  </button>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredMovies.map((m) => {
                    const activeShowCount = showCountByMovie[String(m._id)] || 0;
                    return (
                      <div
                        key={m._id}
                        className="relative flex gap-3.5 rounded-2xl border border-slate-800 bg-[#111827] p-3.5 transition hover:border-slate-700"
                      >
                        <button
                          type="button"
                          onClick={() => handleDeleteMovie(m)}
                          title="Delete Movie"
                          className="absolute right-2.5 top-2.5 rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>

                        <img
                          src={m.posterUrl || "https://via.placeholder.com/110x160?text=Poster"}
                          alt={m.movieName}
                          className="h-32 w-24 shrink-0 rounded-xl border border-slate-800 object-cover"
                        />

                        <div className="flex min-w-0 flex-1 flex-col justify-between pr-6">
                          <div>
                            <h3 className="truncate text-sm font-bold text-white">{m.movieName}</h3>
                            <p className="mt-0.5 truncate text-[11px] text-slate-400">
                              {m.language} • {m.runtime}m • {m.certification || "U/A"}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                              <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-bold text-amber-300">
                                ⭐ {m.rating}
                              </span>
                              <span
                                className={`rounded-md px-1.5 py-0.5 font-semibold ${
                                  activeShowCount > 0
                                    ? "bg-emerald-500/15 text-emerald-300"
                                    : "bg-slate-800 text-slate-400"
                                }`}
                              >
                                {activeShowCount} show(s)
                              </span>
                              {m.trailerUrl && (
                                <span className="inline-flex items-center gap-0.5 rounded-md bg-indigo-500/15 px-1.5 py-0.5 font-semibold text-indigo-300">
                                  <Video className="h-2.5 w-2.5" /> Trailer
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openQuickScheduleModal(m._id)}
                              className="flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-950 transition hover:bg-amber-400"
                            >
                              <Plus className="h-3 w-3" /> Schedule
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditMovie(m)}
                              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-slate-500 hover:text-white"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === "canteen_staff" && (
            <div className="space-y-6">
              <div className="rounded-3xl border border-amber-500/30 bg-[#111827] p-6">
                <h2 className="mb-1 flex items-center gap-2 text-base font-bold text-amber-300">
                  <Popcorn className="h-4 w-4 text-amber-400" />
                  Add Canteen Admin for Your Theatre
                </h2>
                <p className="mb-4 text-xs text-slate-400">
                  Only Head Managers and approved Theatre Admins can appoint Canteen Admins for
                  their cinema(s). Regular users cannot self-request canteen access.
                </p>

                <form
                  onSubmit={handleAddCanteenStaff}
                  className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
                >
                  <input
                    type="text"
                    value={canteenForm.username}
                    onChange={(e) => setCanteenForm({ ...canteenForm, username: e.target.value })}
                    placeholder="Staff Name"
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs text-white outline-none focus:border-amber-400"
                  />
                  <input
                    type="email"
                    required
                    value={canteenForm.email}
                    onChange={(e) => setCanteenForm({ ...canteenForm, email: e.target.value })}
                    placeholder="Staff Email / Gmail *"
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs text-white outline-none focus:border-amber-400"
                  />
                  <input
                    type="tel"
                    value={canteenForm.phone}
                    onChange={(e) => setCanteenForm({ ...canteenForm, phone: e.target.value })}
                    placeholder="Mobile Number"
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs text-white outline-none focus:border-amber-400"
                  />
                  <select
                    required
                    value={canteenForm.theatreId || allowedTheatres[0]?._id || ""}
                    onChange={(e) => setCanteenForm({ ...canteenForm, theatreId: e.target.value })}
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs font-semibold text-white outline-none focus:border-amber-400"
                  >
                    <option value="">-- Select Theatre --</option>
                    {allowedTheatres.map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.theatreName} ({t.city})
                      </option>
                    ))}
                  </select>

                  <div className="sm:col-span-2 lg:col-span-4">
                    <button
                      type="submit"
                      disabled={savingCanteenStaff}
                      className="rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                    >
                      {savingCanteenStaff ? "Adding Canteen Admin..." : "Add Canteen Admin"}
                    </button>
                  </div>
                </form>
              </div>

              <div className="rounded-3xl border border-slate-800 bg-[#111827] p-6">
                <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-white">
                  <Popcorn className="h-4 w-4 text-amber-400" />
                  Active Theatre Canteen Admins ({canteenStaff.length})
                </h3>
                {canteenStaff.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No Canteen Admins assigned yet for your theatre(s).
                  </p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {canteenStaff.map((staff) => (
                      <div
                        key={staff._id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-white">{staff.username}</p>
                          <p className="truncate text-[11px] text-slate-400">{staff.email}</p>
                          <p className="mt-0.5 text-[11px] text-amber-300">
                            Theatre:{" "}
                            {(staff.assignedTheatres || [])
                              .map((t) => t?.theatreName)
                              .filter(Boolean)
                              .join(", ") ||
                              staff.theatreName ||
                              "Assigned Theatre"}
                          </p>
                          {staff.phone && (
                            <p className="text-[11px] text-slate-400">Mobile: {staff.phone}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveCanteenStaff(staff)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 transition hover:bg-rose-500/20"
                        >
                          <UserMinus className="h-3.5 w-3.5" /> Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "theatres" && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#111827] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-1 flex-wrap items-center gap-2.5">
                  <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                    <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      value={theatreSearch}
                      onChange={(e) => setTheatreSearch(e.target.value)}
                      placeholder="Search theatres by name or address..."
                      className="w-full rounded-xl border border-slate-700 bg-slate-900/80 py-2 pl-8 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-500"
                    />
                  </div>

                  <select
                    value={theatreCityFilter}
                    onChange={(e) => setTheatreCityFilter(e.target.value)}
                    aria-label="Filter theatres by city"
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-200 outline-none focus:border-indigo-500"
                  >
                    <option value="ALL">All Cities</option>
                    {availableFilterCities.map((cityName) => (
                      <option key={cityName} value={cityName}>
                        {cityName}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={openNewTheatreModal}
                  style={{ backgroundColor: "#EA580C" }}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-lg shadow-orange-600/20 transition hover:brightness-110"
                >
                  <Plus className="h-4 w-4" /> Add New Theatre
                </button>
              </div>

              {filteredTheatres.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 bg-[#111827]/60 p-10 text-center">
                  <Building2 className="mx-auto mb-2.5 h-9 w-9 text-slate-600" />
                  <h3 className="text-sm font-bold text-white">No Matching Theatres Found</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Adjust your city or search filter, or register a new cinema location.
                  </p>
                  <button
                    type="button"
                    onClick={openNewTheatreModal}
                    style={{ backgroundColor: "#EA580C" }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white hover:brightness-110"
                  >
                    <Plus className="h-4 w-4" /> Add New Theatre
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {filteredTheatres.map((t) => {
                    const isActive = theatreActiveOverrides[t._id] ?? t.isActive ?? true;
                    const tiers = getTheatreSeatTiers(t);
                    const orientation = normalizeSeatOrientation(t.seatOrientation);
                    const computedTotalSeats = tiers.reduce((sum, item) => sum + item.count, 0);
                    const metrics = theatreLiveMetrics[String(t._id)] || {
                      totalSeats: computedTotalSeats,
                      occupancyPct: 0,
                      revenue: 0,
                    };

                    return (
                      <div
                        key={t._id}
                        className={`flex h-full flex-col justify-between rounded-2xl border bg-[#111827] p-4 transition ${
                          isActive
                            ? "border-slate-800 hover:border-slate-700"
                            : "border-slate-800/70 opacity-75"
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="truncate text-sm font-bold text-white">
                                {t.theatreName}
                              </h3>
                              <div className="mt-1 flex items-center gap-1.5">
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    isActive
                                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
                                      : "bg-slate-500"
                                  }`}
                                />
                                <span
                                  className={`text-[11px] font-semibold ${
                                    isActive ? "text-emerald-400" : "text-slate-400"
                                  }`}
                                >
                                  {isActive ? "Active" : "Inactive"}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={isActive}
                              aria-label={`Toggle ${t.theatreName} active status`}
                              onClick={() => handleToggleTheatreStatus(t)}
                              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                                isActive
                                  ? "border-emerald-500/40 bg-emerald-500/25"
                                  : "border-slate-700 bg-slate-800"
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full transition-transform ${
                                  isActive
                                    ? "translate-x-4 bg-emerald-400"
                                    : "translate-x-0.5 bg-slate-400"
                                }`}
                              />
                            </button>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <p className="truncate text-xs text-slate-400">
                              <MapPin className="mr-1 inline h-3 w-3 text-slate-500" />
                              {t.location}
                            </p>
                            <span className="shrink-0 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                              {t.city || "General"}
                            </span>
                          </div>

                          <div className="mt-3 space-y-1.5 rounded-xl border border-slate-800/90 bg-slate-900/70 px-3 py-2 text-[11px]">
                            <div className="flex items-center justify-between text-slate-300">
                              <span className="font-semibold text-slate-200">
                                {t.screens || 3} Screens • {computedTotalSeats} Seats
                              </span>
                              <span className="text-[10px] uppercase tracking-wider text-indigo-300">
                                Screen {orientation.screenPosition} • {orientation.seatsPerRow}/row
                              </span>
                            </div>
                            <p className="text-slate-400">
                              {tiers.map((tier, idx) => (
                                <React.Fragment key={tier.key}>
                                  {idx > 0 ? " • " : ""}
                                  {tier.label}{" "}
                                  <strong className="text-slate-200">₹{tier.price}</strong>
                                </React.Fragment>
                              ))}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/90 pt-3">
                          <div className="text-[11px] font-medium text-slate-300">
                            <span className="text-slate-500">Today:</span>{" "}
                            <span className="font-bold text-indigo-300">
                              {metrics.occupancyPct}% Occupancy
                            </span>{" "}
                            <span className="text-slate-600">•</span>{" "}
                            <span className="font-bold text-emerald-400">
                              ₹{metrics.revenue.toLocaleString("en-IN")}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openOrientationModal(t)}
                              title="Configure Seat Orientation & Tiers"
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-500/20"
                            >
                              <SlidersHorizontal className="h-3 w-3" /> Orientation
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateTheatre(t)}
                              title="Duplicate Theatre"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/90 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-slate-500 hover:text-white"
                            >
                              <Copy className="h-3 w-3" /> Duplicate
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditTheatre(t)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/90 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-indigo-400/60 hover:text-indigo-200"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTheatre(t)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-400 transition hover:bg-rose-500/20 hover:text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" /> Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === "shows" && (
            <div className="space-y-4">
              <section className="rounded-2xl border border-slate-800 bg-[#111827] p-4 shadow-sm">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-white">Schedule Showtime</h2>
                    {selectedShowMovie && (
                      <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-400">
                        {selectedShowMovie.runtime || 150}m runtime
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openQuickScheduleModal(showForm.movie)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400/60 hover:text-amber-300"
                  >
                    <Layers className="h-3.5 w-3.5 text-amber-400" />
                    <span>Batch Scheduler</span>
                  </button>
                </div>

                <form onSubmit={handleAddShow} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Movie
                      </label>
                      {(() => {
                          const availableMovies = getMoviesForTheatre(showForm.theatre);
                          return (
                            <select
                              required
                              value={showForm.movie}
                              onChange={(e) => setShowForm({ ...showForm, movie: e.target.value })}
                              className="w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-rose-500"
                            >
                              <option value="">
                                {availableMovies.length > 0 ? "-- Select Movie --" : "No allowed movies for theatre"}
                              </option>
                              {availableMovies.map((m) => (
                                <option key={m._id} value={m._id}>
                                  {m.movieName}
                                </option>
                              ))}
                            </select>
                          );
                        })()}
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Theatre
                      </label>
                      <select
                        required
                        value={showForm.theatre}
                        onChange={(e) => setShowForm({ ...showForm, theatre: e.target.value })}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-rose-500"
                      >
                        <option value="">
                          {theatres.length > 0 ? "-- Select Theatre --" : "Add a theatre first"}
                        </option>
                        {allowedTheatres.map((t) => (
  <option key={t._id} value={t._id}>
                            {t.theatreName} ({t.city || t.location})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Screen
                      </label>
                      <input
                        required
                        value={showForm.screenName}
                        onChange={(e) => setShowForm({ ...showForm, screenName: e.target.value })}
                        placeholder="Screen 1 • Dolby Atmos"
                        className="w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-rose-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Date
                      </label>
                      <input
                        required
                        type="date"
                        value={showForm.showdate}
                        onChange={(e) => setShowForm({ ...showForm, showdate: e.target.value })}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-rose-500 [color-scheme:dark]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Start Time
                      </label>
                      <input
                        required
                        type="time"
                        value={showForm.showtime}
                        onChange={(e) => setShowForm({ ...showForm, showtime: e.target.value })}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-rose-500 [color-scheme:dark]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5 sm:flex-row sm:items-center">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          showPreviewCalc.hasConflict
                            ? "border-rose-500/35 bg-rose-500/10 text-rose-300"
                            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                        }`}
                      >
                        {showPreviewCalc.hasConflict ? (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        {showPreviewCalc.hasConflict ? "Overlap" : "Ready"}
                      </span>
                      <span className="font-semibold text-slate-200">Calculated Schedule:</span>
                      <span className="text-slate-400">
                        Break{" "}
                        <strong className="text-slate-200">{showPreviewCalc.breakLabel}</strong> •
                        Ends <strong className="text-slate-200">{showPreviewCalc.endLabel}</strong> •{" "}
                        <span
                          className={
                            showPreviewCalc.hasConflict
                              ? "font-medium text-rose-400"
                              : "font-medium text-emerald-400"
                          }
                        >
                          {showPreviewCalc.hasConflict
                            ? "Same screen & start time exists"
                            : "No screen conflicts"}
                        </span>
                      </span>
                    </div>

                    <button
                      type="submit"
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Showtime</span>
                    </button>
                  </div>
                </form>
              </section>

              <section className="flex flex-col gap-2.5 rounded-2xl border border-slate-800 bg-[#111827] px-3.5 py-2.5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={showTheatreFilter}
                    onChange={(e) => setShowTheatreFilter(e.target.value)}
                    aria-label="Filter shows by theatre"
                    className="rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 outline-none focus:border-rose-500"
                  >
                    <option value="ALL">All Theatres</option>
                    {theatres.map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.theatreName}
                      </option>
                    ))}
                  </select>

                  <select
                    value={showScreenFilter}
                    onChange={(e) => setShowScreenFilter(e.target.value)}
                    aria-label="Filter shows by screen"
                    className="rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 outline-none focus:border-rose-500"
                  >
                    <option value="ALL">All Screens</option>
                    {showScreenOptions.map((scr) => (
                      <option key={scr} value={scr}>
                        {scr}
                      </option>
                    ))}
                  </select>

                  <select
                    value={showDateFilter}
                    onChange={(e) => setShowDateFilter(e.target.value)}
                    aria-label="Filter shows by date"
                    className="rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 outline-none focus:border-rose-500"
                  >
                    <option value="ALL">All Dates</option>
                    {showDateOptions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>

                  <div className="relative min-w-[200px] flex-1 sm:w-56 sm:flex-none">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                    <input
                      value={showSearch}
                      onChange={(e) => setShowSearch(e.target.value)}
                      placeholder="Search movie or screen..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-900/80 py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-rose-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  {showsOnlyDelayed && (
                    <button
                      type="button"
                      onClick={() => setShowsOnlyDelayed(false)}
                      className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20"
                    >
                      Delayed only ×
                    </button>
                  )}

                  <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5">
                    <button
                      type="button"
                      onClick={() => setShowViewMode("list")}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        showViewMode === "list"
                          ? "bg-slate-800 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <List className="h-3.5 w-3.5" />
                      <span>By Date & Time</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowViewMode("timeline")}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        showViewMode === "timeline"
                          ? "bg-slate-800 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      <span>Screen Timeline View</span>
                    </button>
                  </div>
                </div>
              </section>

              {showViewMode === "list" ? (
                <div className="space-y-5">
                  {showsGroupedByDate.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-800 bg-[#111827]/60 p-10 text-center text-xs text-slate-400">
                      No scheduled showtimes match the active filters.
                    </div>
                  ) : (
                    showsGroupedByDate.map((group) => (
                      <div
                        key={group.dateKey}
                        className="rounded-2xl border border-slate-800 bg-[#111827] p-4"
                      >
                        <div className="mb-3.5 flex items-center justify-between border-b border-slate-800 pb-2.5">
                          <div className="flex items-center gap-2">
                            <span className="rounded-lg bg-rose-600/15 px-2.5 py-1 text-xs font-black text-rose-400">
                              {group.dateKey}
                            </span>
                            <h3 className="text-sm font-bold text-white">{group.label}</h3>
                          </div>
                          <span className="text-xs font-semibold text-slate-400">
                            {group.items.length} show{group.items.length === 1 ? "" : "s"}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                          {group.items.map((s) => {
                            const startTime = s.effectiveStartTime || s.showtime;
                            const isDelayed = Number(s.delayMinutes) > 0;
                            const isExpanded = expandedDelayId === s._id;
                            const draft = delayDrafts[s._id] || {
                              minutes: s.delayMinutes || 20,
                              reason: s.delayReason || "Projector check",
                            };

                            return (
                              <article
                                key={s._id}
                                className={`flex flex-col justify-between rounded-xl border bg-slate-900/80 p-3.5 transition ${
                                  isExpanded
                                    ? "border-amber-500/40"
                                    : "border-slate-800 hover:border-slate-700"
                                }`}
                              >
                                <div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-black text-amber-300">
                                      <Clock className="h-3.5 w-3.5" />
                                      {formatTime12h(startTime)} –{" "}
                                      {formatEndTime12h(s.estimatedEndTime)}
                                    </span>

                                    {isDelayed ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                                        <AlertTriangle className="h-3 w-3" /> +{s.delayMinutes}m
                                      </span>
                                    ) : (
                                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                        On Time
                                      </span>
                                    )}
                                  </div>

                                  <h4 className="mt-2.5 truncate text-sm font-bold text-white">
                                    {s.movie?.movieName || "Movie"}
                                  </h4>

                                  <div className="mt-1 space-y-1 text-[11px] text-slate-400">
                                    <p className="flex items-center gap-1 truncate">
                                      <MapPin className="h-3 w-3 text-slate-500" />
                                      {s.theatre?.theatreName || "Theatre"}
                                    </p>
                                    <p className="flex items-center gap-1 truncate">
                                      <Tv className="h-3 w-3 text-slate-500" />
                                      {s.screenName || "Main Screen"} • Break {s.breakStartTime}–
                                      {s.breakEndTime} ({s.breakDurationMinutes ?? 20}m)
                                    </p>
                                  </div>
                                </div>

                                <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-800/80 pt-2.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleShowDelayDrawer(s)}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                      isExpanded
                                        ? "border-amber-400/50 bg-amber-500/15 text-amber-300"
                                        : "border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-400/50 hover:text-amber-300"
                                    }`}
                                  >
                                    <Clock className="h-3 w-3 text-amber-400" />
                                    <span>Delay</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await api.delete(`/shows/${s._id}`);
                                        notify("Showtime removed.");
                                        sessionStorage.removeItem("imovies_shows_cache");
                                        loadAll();
                                      } catch (err) {
                                        notify(
                                          err.response?.data?.message || "Failed to delete showtime."
                                        );
                                      }
                                    }}
                                    aria-label="Delete showtime"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 transition hover:bg-rose-500/20"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>

                                {isExpanded && (
                                  <div className="mt-3 space-y-2 rounded-lg border border-slate-800 bg-slate-950/90 p-2.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <input
                                        type="number"
                                        min="5"
                                        max="180"
                                        step="5"
                                        value={draft.minutes}
                                        onChange={(e) =>
                                          setDelayDrafts((prev) => ({
                                            ...prev,
                                            [s._id]: { ...draft, minutes: e.target.value },
                                          }))
                                        }
                                        className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-white"
                                      />
                                      <span className="text-[11px] text-slate-400">mins</span>
                                      <input
                                        list="admin-delay-reasons"
                                        value={draft.reason}
                                        onChange={(e) =>
                                          setDelayDrafts((prev) => ({
                                            ...prev,
                                            [s._id]: { ...draft, reason: e.target.value },
                                          }))
                                        }
                                        placeholder="Reason"
                                        className="min-w-[120px] flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
                                      />
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleApplyDelay(s._id)}
                                      className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                                    >
                                      <Sparkles className="h-3.5 w-3.5" />
                                      <span>Apply Delay & Auto-Adjust</span>
                                    </button>
                                  </div>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-white">Screen Timeline Overview</h3>
                      <p className="text-xs text-slate-400">
                        Grouped by screen across active showtimes
                      </p>
                    </div>
                    <span className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300">
                      {filteredShows.length} show(s)
                    </span>
                  </div>

                  <div className="space-y-3">
                    {Array.from(
                      new Set([
                        "Screen 1 • Dolby Atmos",
                        ...filteredShows.map((s) => s.screenName).filter(Boolean),
                      ])
                    ).map((screenName) => {
                      const laneShows = filteredShows.filter((s) => s.screenName === screenName);
                      return (
                        <div
                          key={screenName}
                          className="rounded-xl border border-slate-800 bg-slate-900/70 p-3"
                        >
                          <div className="mb-2 flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-200">{screenName}</span>
                            <span className="text-[11px] text-slate-400">
                              {laneShows.length} show(s)
                            </span>
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {laneShows.length === 0 ? (
                              <div className="rounded-lg border border-dashed border-slate-800 px-3 py-2 text-xs text-slate-500">
                                No shows on this screen
                              </div>
                            ) : (
                              laneShows.map((s) => (
                                <div
                                  key={s._id}
                                  className="rounded-lg border border-slate-800 bg-[#111827] p-2.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="truncate text-xs font-bold text-white">
                                      {s.movie?.movieName || "Movie"}
                                    </span>
                                    <span className="text-[10px] text-slate-400">{s.showdate}</span>
                                  </div>
                                  <p className="mt-1 text-[11px] font-semibold text-indigo-300">
                                    {formatTime12h(s.effectiveStartTime || s.showtime)} –{" "}
                                    {formatEndTime12h(s.estimatedEndTime)}
                                  </p>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <datalist id="admin-delay-reasons">
                {DELAY_REASONS.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>
          )}

          {/* HERO BANNERS SECTION WITH VIDEO & IMAGE SUPPORT */}
          {tab === "banners" && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800 bg-[#111827] p-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-bold text-white">Hero Slideshow Studio</h2>
                  <p className="text-xs text-slate-400">
                    Create image, MP4/WebM video, or YouTube banners with real-time 16:9 preview.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-700/90 bg-slate-900/80 px-3.5 py-2">
                  <SlidersHorizontal className="h-4 w-4 text-orange-400" />
                  <label
                    htmlFor="global-slide-interval"
                    className="text-xs font-semibold text-slate-300"
                  >
                    Slide Movement Interval (Seconds):
                  </label>
                  <input
                    id="global-slide-interval"
                    type="number"
                    min="2"
                    max="1800"
                    value={globalSlideIntervalSec}
                    onChange={(e) => {
                      const val = Math.max(2, Math.min(1800, Number(e.target.value) || 5));
                      setGlobalSlideIntervalSec(val);
                      setBannerForm((prev) => ({ ...prev, slideIntervalSec: val }));
                    }}
                    className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-bold text-white outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                <form
                  onSubmit={handleAddBanner}
                  className="space-y-3.5 rounded-2xl border border-slate-800 bg-[#111827] p-5 lg:col-span-5"
                >
                  <h3 className="text-sm font-bold text-white">{editingBannerId ? "Edit Hero Slideshow Banner" : "Add Hero Slideshow Banner"}</h3>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                      Banner Headline *
                    </label>
                    <input
                      required
                      value={bannerForm.title}
                      onChange={(e) => setBannerForm({ ...bannerForm, title: e.target.value })}
                      placeholder="e.g., Experience IMAX 3D"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs text-white placeholder-slate-500 outline-none transition focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                      Offer Tagline / Subtitle
                    </label>
                    <input
                      value={bannerForm.subtitle}
                      onChange={(e) => setBannerForm({ ...bannerForm, subtitle: e.target.value })}
                      placeholder="e.g., Flat 20% off weekend shows"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs text-white placeholder-slate-500 outline-none transition focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                      Banner Image or Video URL (.mp4 / YouTube / .jpg) *
                    </label>
                    <input
                      required
                      value={bannerForm.imageUrl}
                      onChange={(e) => setBannerForm({ ...bannerForm, imageUrl: e.target.value })}
                      placeholder="https://... trailer.mp4, YouTube URL, or banner image"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs text-white placeholder-slate-500 outline-none transition focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                      Redirect Movie When Clicked
                    </label>
                    <select
                      value={bannerForm.movie}
                      onChange={(e) => setBannerForm({ ...bannerForm, movie: e.target.value })}
                      className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs font-medium text-white outline-none transition focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                    >
                      <option value="">
                        {movies.length > 0
                          ? "-- No Movie Redirect (Banner Only) --"
                          : "No movies available — add one in Movies & Trailers"}
                      </option>
                      {movies.map((m) => (
                        <option key={m._id} value={m._id}>
                          {m.movieName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    className="w-full rounded-xl bg-orange-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-400"
                  >
                    {editingBannerId ? "Save Banner Changes" : "Publish Banner Slide"}
                  </button>
                </form>

                <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-5 lg:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-white">Live Banner Preview</h3>
                      <p className="text-[11px] text-slate-400">
                        16:9 Home Hero Viewport • Mode: {previewMedia.type.toUpperCase()} •{" "}
                        {globalSlideIntervalSec}s interval
                      </p>
                    </div>
                    <span className="rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-orange-300">
                      {selectedBannerMovie
                        ? `Target: ${selectedBannerMovie.movieName}`
                        : "Banner Link: Home / Featured"}
                    </span>
                  </div>

                  <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-700/90 bg-slate-950">
                    {previewMedia.type === "video" && !previewImgError ? (
                      <video
                        key={previewMedia.src}
                        src={previewMedia.src}
                        autoPlay
                        muted
                        loop
                        playsInline
                        onError={() => setPreviewImgError(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : previewMedia.type === "youtube" ? (
                      <iframe
                        key={previewMedia.src}
                        src={previewMedia.src}
                        title={bannerForm.title || "Hero video preview"}
                        allow="autoplay; encrypted-media"
                        className="pointer-events-none h-full w-full scale-[1.35] object-cover"
                      />
                    ) : previewMedia.type === "image" && !previewImgError ? (
                      <img
                        src={previewMedia.src}
                        alt={bannerForm.title || "Hero banner preview"}
                        onError={() => setPreviewImgError(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-[#111827] to-slate-950 p-6 text-center">
                        <ImageIcon className="mb-2 h-9 w-9 text-slate-600" />
                        <p className="text-xs font-semibold text-slate-400">
                          {bannerForm.imageUrl
                            ? "Could not load preview media — check the URL"
                            : "Enter an .mp4 video URL, YouTube URL, or 16:9 image URL to preview"}
                        </p>
                      </div>
                    )}

                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-transparent" />

                    <div className="absolute inset-x-0 bottom-0 flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-end">
                      <div className="max-w-lg space-y-1.5">
                        {bannerForm.subtitle && (
                          <span className="inline-block rounded-full bg-orange-500 px-2.5 py-0.5 text-[10px] font-semibold text-slate-950">
                            {bannerForm.subtitle}
                          </span>
                        )}
                        <h4 className="text-lg font-black leading-snug text-white sm:text-xl">
                          {bannerForm.title || "Your Featured Movie Headline"}
                        </h4>
                        {selectedBannerMovie && (
                          <p className="text-[11px] text-slate-300">
                            Redirects to:{" "}
                            <strong className="text-white">{selectedBannerMovie.movieName}</strong>
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          notify(
                            selectedBannerMovie
                              ? `Preview CTA linked to "${selectedBannerMovie.movieName}".`
                              : "Preview CTA clicked."
                          )
                        }
                        className="inline-flex shrink-0 items-center justify-center rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-md transition hover:bg-orange-400"
                      >
                        Book Now
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">
                    Active Hero Banners ({banners.length})
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Slideshow cycle: {globalSlideIntervalSec}s per slide
                  </span>
                </div>

                {banners.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/50 py-8 text-center text-xs text-slate-400">
                    No active hero banners published yet. Use the form above to add your first slide.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {banners.map((b, idx) => {
                      const slideMedia = getBannerMediaType(b.imageUrl);
                      return (
                        <div
                          key={b._id}
                          className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80"
                        >
                          <div>
                            <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
                              {slideMedia.type === "video" ? (
                                <video
                                  src={slideMedia.src}
                                  autoPlay
                                  muted
                                  loop
                                  playsInline
                                  className="h-full w-full object-cover"
                                />
                              ) : slideMedia.type === "youtube" ? (
                                <iframe
                                  src={slideMedia.src}
                                  title={b.title}
                                  allow="autoplay; encrypted-media"
                                  className="pointer-events-none h-full w-full scale-[1.35] object-cover"
                                />
                              ) : (
                                <img
                                  src={slideMedia.src}
                                  alt={b.title}
                                  className="h-full w-full object-cover"
                                />
                              )}
                              <span className="absolute left-2.5 top-2.5 rounded-md bg-slate-950/85 px-2 py-0.5 text-[10px] font-bold text-orange-300">
                                Slide #{idx + 1} • {slideMedia.type.toUpperCase()}
                              </span>
                            </div>
                            <div className="p-3.5">
                              <h4 className="truncate text-sm font-bold text-white">{b.title}</h4>
                              {b.subtitle && (
                                <p className="mt-0.5 truncate text-xs text-amber-300/90">
                                  {b.subtitle}
                                </p>
                              )}
                              <p className="mt-1.5 text-[11px] text-slate-400">
                                Links to:{" "}
                                <strong className="text-slate-200">
                                  {b.movie?.movieName || "None"}
                                </strong>{" "}
                                • {b.slideIntervalSec || globalSlideIntervalSec}s
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t border-slate-800 px-3.5 py-2.5">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleReorderBanner(idx, -1)}
                                title="Move Up"
                                className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 transition hover:border-slate-500 hover:text-white disabled:opacity-35"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === banners.length - 1}
                                onClick={() => handleReorderBanner(idx, 1)}
                                title="Move Down"
                                className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 transition hover:border-slate-500 hover:text-white disabled:opacity-35"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <button
      type="button"
      onClick={() => startEditBanner(b)}
      className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-500/20"
    >
      Edit
    </button>
    <button
                              type="button"
                              onClick={() => handleDeleteBanner(b._id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300 transition hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3 w-3" /> Remove
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "bookings" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-800 bg-[#111827] px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Total Bookings (Filtered)
                  </p>
                  <p className="mt-0.5 text-xl font-black text-white">
                    {filteredBookings.length}{" "}
                    <span className="text-xs font-medium text-slate-400">
                      / {bookings.length} total
                    </span>
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#111827] px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Confirmed Bookings
                  </p>
                  <p className="mt-0.5 text-xl font-black text-emerald-400">
                    {filteredBookings.filter((b) => b.status === "CONFIRMED").length}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#111827] px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Confirmed Revenue
                  </p>
                  <p className="mt-0.5 text-xl font-black text-amber-300">
                    ₹
                    {filteredBookings
                      .filter((b) => b.status === "CONFIRMED")
                      .reduce((sum, b) => sum + (b.totalPrice || 0), 0)
                      .toLocaleString("en-IN")}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-[#111827] p-4">
                <div className="relative min-w-[240px] flex-1 sm:max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={bookingSearch}
                    onChange={(e) => setBookingSearch(e.target.value)}
                    placeholder="Search booking ID, user, or movie..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { id: "ALL", label: "All" },
                    { id: "CONFIRMED", label: "Confirmed" },
                    { id: "CANCELLED", label: "Cancelled" },
                  ].map((st) => {
                    const active = bookingStatusFilter === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setBookingStatusFilter(st.id)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                          active
                            ? "bg-rose-600 text-white"
                            : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600 hover:text-white"
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}

                  <div className="mx-1 hidden h-5 w-px bg-slate-800 sm:block" />

                  <button
                    type="button"
                    onClick={handleExportBookingsCsv}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Export CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintBookings}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white"
                  >
                    <Printer className="h-3.5 w-3.5 text-amber-400" />
                    <span>Print / PDF</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#111827]">
                <div className="min-w-[920px]">
                  <div className="grid grid-cols-12 gap-3 border-b border-slate-800 bg-slate-900/90 px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <div className="col-span-2">Booking ID & Time</div>
                    <div className="col-span-2">Customer Details</div>
                    <div className="col-span-3">Movie, Theatre & Showtime</div>
                    <div className="col-span-2">Seats & Tickets</div>
                    <div className="col-span-1 text-right">Amount & Status</div>
                    <div className="col-span-2 text-right">Quick Actions</div>
                  </div>

                  {filteredBookings.length === 0 ? (
                    <div className="px-4 py-10 text-center text-xs text-slate-400">
                      No bookings found matching your current search or status filter.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-800">
                      {filteredBookings.map((b) => {
                        const seatList = Array.isArray(b.seats) ? b.seats : [];
                        const isConfirmed = b.status === "CONFIRMED";
                        const isCancelled = b.status === "CANCELLED";

                        return (
                          <div
                            key={b._id}
                            className="grid grid-cols-12 items-center gap-3 px-4 py-3.5 text-xs transition hover:bg-slate-800/60"
                          >
                            <div className="col-span-2 min-w-0">
                              <p className="truncate font-mono text-xs font-bold text-white">
                                {b.bookingId || String(b._id || "").slice(-8).toUpperCase()}
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-slate-400">
                                {b.createdAt
                                  ? new Date(b.createdAt).toLocaleString("en-IN", {
                                      day: "2-digit",
                                      month: "short",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })
                                  : `${b.showdate || ""} ${b.showtime || ""}`}
                              </p>
                            </div>

                            <div className="col-span-2 min-w-0">
                              <p className="truncate font-semibold text-white">
                                {b.user?.username || b.customerName || "Guest User"}
                              </p>
                              <p className="truncate text-[11px] text-slate-400">
                                {b.user?.email || b.customerEmail || "No email"}
                              </p>
                            </div>

                            <div className="col-span-3 min-w-0">
                              <p className="truncate font-bold text-white">
                                {b.movieTitle || "Untitled Movie"}
                              </p>
                              <p className="truncate text-[11px] text-slate-400">
                                {b.theatreName || "Cinema"} • {b.showdate} {b.showtime}
                              </p>
                            </div>

                            <div className="col-span-2 min-w-0">
                              <p className="truncate font-semibold text-slate-200">
                                {seatList.length > 0 ? seatList.join(", ") : "Standard"}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {seatList.length} ticket{seatList.length === 1 ? "" : "s"}
                              </p>
                            </div>

                            <div className="col-span-1 text-right">
                              <p className="font-bold text-white">
                                ₹{Number(b.totalPrice || 0).toLocaleString("en-IN")}
                              </p>
                              <span
                                className={`mt-1 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                  isConfirmed
                                    ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                                    : isCancelled
                                    ? "border-rose-500/35 bg-rose-500/15 text-rose-300"
                                    : "border-amber-500/35 bg-amber-500/15 text-amber-300"
                                }`}
                              >
                                {b.status || "PENDING"}
                              </span>
                            </div>

                            <div className="col-span-2 flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedBookingDetail(b)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white"
                              >
                                <Eye className="h-3 w-3 text-indigo-400" />
                                <span>Details</span>
                              </button>

                              {isConfirmed && (
                                <button
                                  type="button"
                                  disabled={cancellingBookingId === b._id}
                                  onClick={() => handleCancelBooking(b)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                                >
                                  <XCircle className="h-3 w-3" />
                                  <span>
                                    {cancellingBookingId === b._id ? "..." : "Cancel"}
                                  </span>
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
            </div>
          )}
        </>
      )}

      {/* Booking Ticket Details Modal */}
      {selectedBookingDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-700 bg-[#0f172a] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-6 py-4">
              <div>
                <h3 className="text-base font-black text-white">Ticket & Booking Details</h3>
                <p className="font-mono text-[11px] text-slate-400">
                  {selectedBookingDetail.bookingId || selectedBookingDetail._id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBookingDetail(null)}
                className="rounded-xl border border-slate-700 p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-6 text-xs">
              <div className="flex justify-between border-b border-slate-800/80 pb-2">
                <span className="text-slate-400">Movie</span>
                <span className="font-bold text-white">
                  {selectedBookingDetail.movieTitle || "N/A"}
                </span>
              </div>
              <div className="flex justify-between border-b border-slate-800/80 pb-2">
                <span className="text-slate-400">Theatre & Show</span>
                <span className="text-right font-semibold text-slate-200">
                  {selectedBookingDetail.theatreName} • {selectedBookingDetail.showdate}{" "}
                  {selectedBookingDetail.showtime}
                </span>
              </div>
              <div className="flex justify-between border-b border-slate-800/80 pb-2">
                <span className="text-slate-400">Customer</span>
                <span className="text-right font-semibold text-slate-200">
                  {selectedBookingDetail.user?.username || "Guest"} (
                  {selectedBookingDetail.user?.email || "N/A"})
                </span>
              </div>
              <div className="flex justify-between border-b border-slate-800/80 pb-2">
                <span className="text-slate-400">Seats</span>
                <span className="font-bold text-amber-300">
                  {(selectedBookingDetail.seats || []).join(", ") || "None"}
                </span>
              </div>
              <div className="flex justify-between border-b border-slate-800/80 pb-2">
                <span className="text-slate-400">Total Paid</span>
                <span className="font-black text-emerald-400">
                  ₹{Number(selectedBookingDetail.totalPrice || 0).toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Status</span>
                <span
                  className={`font-bold ${
                    selectedBookingDetail.status === "CONFIRMED"
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {selectedBookingDetail.status}
                  {selectedBookingDetail.status === "CANCELLED"
                    ? ` (${
                        selectedBookingDetail.refundRate ||
                        (selectedBookingDetail.refundUpgradedTo90 ? 90 : 75)
                      }% refund: ₹${selectedBookingDetail.refundAmount || 0})`
                    : ""}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                {selectedBookingDetail.status === "CONFIRMED" && (
                  <button
                    type="button"
                    onClick={() => handleCancelBooking(selectedBookingDetail)}
                    className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                  >
                    Cancel & Refund
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedBookingDetail(null)}
                  className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Centered Modal: Add / Edit Theatre */}
      {isTheatreModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-700 bg-[#0f172a] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-white">
                    {editingTheatreId ? "Edit Cinema Location" : "Add New Theatre"}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Configure screens, city assignment, and seat tier pricing.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsTheatreModalOpen(false);
                  setEditingTheatreId(null);
                  setTheatreFormError("");
                }}
                className="rounded-xl border border-slate-700 p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTheatre} className="space-y-4 p-6">
              {theatreFormError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300">
                  {theatreFormError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">
                    Theatre Name *
                  </label>
                  <input
                    required
                    value={theatreForm.theatreName}
                    onChange={(e) =>
                      setTheatreForm({ ...theatreForm, theatreName: e.target.value })
                    }
                    placeholder="e.g., Srinivasa Multiplex"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">
                    Screens *
                  </label>
                  <input
                    required
                    type="number"
                    min="1"
                    max="25"
                    value={theatreForm.screens}
                    onChange={(e) =>
                      setTheatreForm({
                        ...theatreForm,
                        screens: Math.max(1, Number(e.target.value)),
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">
                    Approved City *
                  </label>
                  <select
                    required
                    value={theatreForm.city}
                    onChange={(e) => setTheatreForm({ ...theatreForm, city: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-orange-500"
                  >
                    <option value="">-- Choose City --</option>
                    {availableFilterCities.map((cityName) => (
                      <option key={cityName} value={cityName}>
                        {cityName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">
                    Street / Mall Address *
                  </label>
                  <input
                    required
                    value={theatreForm.location}
                    onChange={(e) => setTheatreForm({ ...theatreForm, location: e.target.value })}
                    placeholder="e.g., Madhapur, HITEC City"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-300">
                    Seat Tiers — Pricing &amp; Seat Counts (Must be &gt; ₹0) *
                  </label>
                  <span className="text-[10px] text-slate-500">INR &amp; Capacity per Show</span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[
                    {
                      label: "Black Diamond (BD)",
                      priceKey: "blackDiamondSeatPrice",
                      countKey: "blackDiamondSeatCount",
                      accent: "text-cyan-300",
                    },
                    {
                      label: "Platinum (P)",
                      priceKey: "platinumSeatPrice",
                      countKey: "platinumSeatCount",
                      accent: "text-violet-300",
                    },
                    {
                      label: "Golden (G)",
                      priceKey: "goldenSeatPrice",
                      countKey: "goldenSeatCount",
                      accent: "text-amber-300",
                    },
                    {
                      label: "Silver (S)",
                      priceKey: "silverSeatPrice",
                      countKey: "silverSeatCount",
                      accent: "text-slate-300",
                    },
                  ].map((tierCfg) => (
                    <div
                      key={tierCfg.priceKey}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-3"
                    >
                      <p className={`mb-2 text-[11px] font-bold ${tierCfg.accent}`}>
                        {tierCfg.label}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[10px] text-slate-400">
                            Price (₹)
                          </label>
                          <div className="relative">
                            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                              ₹
                            </span>
                            <input
                              required
                              type="number"
                              min="1"
                              step="1"
                              value={theatreForm[tierCfg.priceKey]}
                              onChange={(e) =>
                                setTheatreForm({
                                  ...theatreForm,
                                  [tierCfg.priceKey]: Number(e.target.value),
                                })
                              }
                              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-6 pr-2 text-xs font-semibold text-white outline-none focus:border-orange-500"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] text-slate-400">Seats</label>
                          <input
                            required
                            type="number"
                            min="0"
                            max="200"
                            step="1"
                            value={theatreForm[tierCfg.countKey]}
                            onChange={(e) =>
                              setTheatreForm({
                                ...theatreForm,
                                [tierCfg.countKey]: Math.max(0, Number(e.target.value)),
                              })
                            }
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-orange-500"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setIsTheatreModalOpen(false);
                    setEditingTheatreId(null);
                    setTheatreFormError("");
                  }}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTheatre}
                  style={{ backgroundColor: "#EA580C" }}
                  className="rounded-xl px-5 py-2 text-xs font-bold text-white shadow-lg shadow-orange-600/20 hover:brightness-110 disabled:opacity-50"
                >
                  {savingTheatre
                    ? "Saving..."
                    : editingTheatreId
                    ? "Save Theatre Changes"
                    : "Save Theatre"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Centered Modal: Per-Theatre Seat Orientation & Tiers */}
      {orientationTheatre && orientationDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-slate-700 bg-[#0f172a] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                  <SlidersHorizontal className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-white">
                    Seat Orientation &amp; Tier Layout — {orientationTheatre.theatreName}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Customize screen placement, tier ordering, aisle spacing, numbering, and seat
                    prices for this theatre.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOrientationTheatre(null);
                  setOrientationDraft(null);
                }}
                className="rounded-xl border border-slate-700 p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOrientation} className="grid gap-6 p-6 lg:grid-cols-2">
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-300">
                      Screen Position
                    </label>
                    <select
                      value={orientationDraft.seatOrientation.screenPosition}
                      onChange={(e) =>
                        setOrientationDraft((prev) => ({
                          ...prev,
                          seatOrientation: {
                            ...prev.seatOrientation,
                            screenPosition: e.target.value,
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-amber-400"
                    >
                      <option value="TOP">Top (Standard)</option>
                      <option value="BOTTOM">Bottom</option>
                      <option value="LEFT">Left Side</option>
                      <option value="RIGHT">Right Side</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-300">
                      Numbering Direction
                    </label>
                    <select
                      value={orientationDraft.seatOrientation.numberingDirection}
                      onChange={(e) =>
                        setOrientationDraft((prev) => ({
                          ...prev,
                          seatOrientation: {
                            ...prev.seatOrientation,
                            numberingDirection: e.target.value,
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-amber-400"
                    >
                      <option value="LTR">Left to Right (1 → N)</option>
                      <option value="RTL">Right to Left (N → 1)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-300">
                      Seats Per Row (4 - 20)
                    </label>
                    <input
                      type="number"
                      min="4"
                      max="20"
                      value={orientationDraft.seatOrientation.seatsPerRow}
                      onChange={(e) => {
                        const nextPerRow = Math.max(4, Math.min(20, Number(e.target.value) || 10));
                        setOrientationDraft((prev) => ({
                          ...prev,
                          seatOrientation: {
                            ...prev.seatOrientation,
                            seatsPerRow: nextPerRow,
                            aisleGapAfter: Math.min(
                              prev.seatOrientation.aisleGapAfter,
                              nextPerRow - 1
                            ),
                          },
                        }));
                      }}
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-300">
                      Aisle Gap After Seat # (0 = None)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={Math.max(0, orientationDraft.seatOrientation.seatsPerRow - 1)}
                      value={orientationDraft.seatOrientation.aisleGapAfter}
                      onChange={(e) =>
                        setOrientationDraft((prev) => ({
                          ...prev,
                          seatOrientation: {
                            ...prev.seatOrientation,
                            aisleGapAfter: Math.max(
                              0,
                              Math.min(
                                prev.seatOrientation.seatsPerRow - 1,
                                Number(e.target.value) || 0
                              )
                            ),
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-bold text-slate-300">
                    Tier Order, Pricing &amp; Seat Counts (Front to Back)
                  </p>
                  <div className="space-y-2.5">
                    {orientationDraft.seatOrientation.tierOrder.map((tierKey, idx) => {
                      const meta = TIER_META[tierKey];
                      return (
                        <div
                          key={tierKey}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <div className="flex flex-col gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveTierOrder(tierKey, -1)}
                                className="rounded border border-slate-700 p-0.5 text-slate-300 hover:text-white disabled:opacity-30"
                                title="Move tier up"
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={
                                  idx === orientationDraft.seatOrientation.tierOrder.length - 1
                                }
                                onClick={() => moveTierOrder(tierKey, 1)}
                                className="rounded border border-slate-700 p-0.5 text-slate-300 hover:text-white disabled:opacity-30"
                                title="Move tier down"
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                            </div>
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.pill}`}
                            >
                              {meta.label} ({meta.prefix})
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-xs">
                            <label className="text-[10px] text-slate-400">₹</label>
                            <input
                              type="number"
                              min="1"
                              value={orientationDraft[meta.priceField]}
                              onChange={(e) =>
                                setOrientationDraft((prev) => ({
                                  ...prev,
                                  [meta.priceField]: Math.max(1, Number(e.target.value) || 1),
                                }))
                              }
                              className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-semibold text-white"
                            />
                            <label className="text-[10px] text-slate-400">Seats</label>
                            <input
                              type="number"
                              min="0"
                              max="200"
                              value={orientationDraft[meta.countField]}
                              onChange={(e) =>
                                setOrientationDraft((prev) => ({
                                  ...prev,
                                  [meta.countField]: Math.max(0, Number(e.target.value) || 0),
                                }))
                              }
                              className="w-16 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-semibold text-white"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Live Seat Orientation Preview */}
              <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
                <div>
                  <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Live Theatre Orientation Preview
                  </p>
                  {(() => {
                    const previewOrientation = normalizeSeatOrientation(
                      orientationDraft.seatOrientation
                    );
                    const previewTiers = getTheatreSeatTiers({
                      ...orientationDraft,
                      seatOrientation: previewOrientation,
                    }).filter((tier) => tier.count > 0);
                    const pos = previewOrientation.screenPosition;

                    const screenBar = (
                      <div
                        className={`rounded-full bg-gradient-to-r from-transparent via-red-500 to-transparent text-center text-[9px] font-bold uppercase tracking-widest text-red-200 ${
                          pos === "LEFT" || pos === "RIGHT"
                            ? "flex h-48 w-6 items-center justify-center bg-gradient-to-b [writing-mode:vertical-rl]"
                            : "mx-auto my-2 h-2.5 w-3/4"
                        }`}
                      >
                        {pos === "LEFT" || pos === "RIGHT" ? "SCREEN" : ""}
                      </div>
                    );

                    const previewGrid = (
                      <div className="flex-1 space-y-2.5">
                        {previewTiers.map((tier) => {
                          const rows = buildTierRows(tier, previewOrientation).slice(0, 2);
                          return (
                            <div key={tier.key} className="space-y-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className={`font-bold ${tier.accent}`}>{tier.label}</span>
                                <span className="text-slate-400">
                                  {tier.count} seats • ₹{tier.price}
                                </span>
                              </div>
                              {rows.map((rowSeats, rIdx) => (
                                <div
                                  key={`${tier.key}-pv-${rIdx}`}
                                  className="flex flex-wrap justify-center gap-1"
                                >
                                  {rowSeats.slice(0, 12).map((seatId, sIdx) => (
                                    <React.Fragment key={seatId}>
                                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold text-slate-300">
                                        {seatId}
                                      </span>
                                      {previewOrientation.aisleGapAfter > 0 &&
                                        sIdx + 1 === previewOrientation.aisleGapAfter &&
                                        sIdx + 1 < rowSeats.length && (
                                          <span className="w-2" aria-hidden="true" />
                                        )}
                                    </React.Fragment>
                                  ))}
                                </div>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    );

                    if (pos === "BOTTOM") {
                      return (
                        <div className="space-y-3">
                          {previewGrid}
                          {screenBar}
                          <p className="text-center text-[10px] text-slate-500">Screen at Bottom</p>
                        </div>
                      );
                    }
                    if (pos === "LEFT" || pos === "RIGHT") {
                      return (
                        <div className="flex items-center gap-3">
                          {pos === "LEFT" && screenBar}
                          {previewGrid}
                          {pos === "RIGHT" && screenBar}
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-3">
                        <p className="text-center text-[10px] text-slate-500">Screen at Top</p>
                        {screenBar}
                        {previewGrid}
                      </div>
                    );
                  })()}
                </div>

                <div className="mt-6 flex items-center justify-end gap-2 border-t border-slate-800 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setOrientationTheatre(null);
                      setOrientationDraft(null);
                    }}
                    className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingOrientation}
                    className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {savingOrientation ? "Saving Layout..." : "Save Orientation"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

     {/* Slide-Over Drawer: Add / Edit Movie */}
      {isMovieDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
          <div className="flex h-full w-full max-w-xl flex-col border-l border-slate-800 bg-[#0f172a] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
              <div>
                <h2 className="text-base font-black text-white">
                  {editingMovieId ? "Edit Movie & Media" : "Add New Movie"}
                </h2>
                <p className="text-[11px] text-slate-400">
                  Configure global movie metadata, tags, and live media previews.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsMovieDrawerOpen(false);
                  setEditingMovieId(null);
                  setMovieForm(EMPTY_MOVIE);
                }}
                className="rounded-xl border border-slate-700 p-2 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveMovie}
              className="flex-1 space-y-4 overflow-y-auto px-6 py-5"
            >
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Movie Title *
                </label>
                <input
                  required
                  value={movieForm.movieName}
                  onChange={(e) => setMovieForm({ ...movieForm, movieName: e.target.value })}
                  placeholder="e.g., Kalki 2898 AD"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs text-white outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Synopsis / Description
                </label>
                <textarea
                  rows={2}
                  value={movieForm.description}
                  onChange={(e) => setMovieForm({ ...movieForm, description: e.target.value })}
                  placeholder="Short storyline summary shown on movie detail pages..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs text-white outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Genres (Select Tags)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(new Set([...GENRE_OPTIONS, ...movieForm.genres])).map((genre) => {
                    const selected = movieForm.genres.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => toggleArrayTag("genres", genre)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                          selected
                            ? "bg-rose-600 text-white"
                            : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                        }`}
                      >
                        {genre}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={customGenre}
                    onChange={(e) => setCustomGenre(e.target.value)}
                    placeholder="Add custom genre..."
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = customGenre.trim();
                      if (val && !movieForm.genres.includes(val)) {
                        toggleArrayTag("genres", val);
                      }
                      setCustomGenre("");
                    }}
                    className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
                  >
                    + Add
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Languages (Select Audio Formats)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(new Set([...LANGUAGE_OPTIONS, ...movieForm.languages])).map((lang) => {
                    const selected = movieForm.languages.includes(lang);
                    return (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => toggleArrayTag("languages", lang)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                          selected
                            ? "bg-amber-500 text-slate-950"
                            : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                        }`}
                      >
                        {lang}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={customLanguage}
                    onChange={(e) => setCustomLanguage(e.target.value)}
                    placeholder="Add custom language..."
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = customLanguage.trim();
                      if (val && !movieForm.languages.includes(val)) {
                        toggleArrayTag("languages", val);
                      }
                      setCustomLanguage("");
                    }}
                    className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
                  >
                    + Add
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">
                    Duration (mins)
                  </label>
                  <input
                    type="number"
                    min="30"
                    max="360"
                    value={movieForm.runtime}
                    onChange={(e) => setMovieForm({ ...movieForm, runtime: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">
                    Certification
                  </label>
                  <select
                    value={movieForm.certification}
                    onChange={(e) => setMovieForm({ ...movieForm, certification: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-white"
                  >
                    {CERTIFICATION_OPTIONS.map((cert) => (
                      <option key={cert} value={cert}>
                        {cert}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">
                    IMDb Rating
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    max="10"
                    value={movieForm.rating}
                    onChange={(e) => setMovieForm({ ...movieForm, rating: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">
                    Release Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={movieForm.releaseDate}
                    onChange={(e) => setMovieForm({ ...movieForm, releaseDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white [color-scheme:dark]"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
                <label className="mb-1.5 block text-[11px] font-bold text-slate-300">
                  Poster Image (URL or File Upload)
                </label>
                <div className="flex items-start gap-3">
                  <div className="h-24 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
                    {movieForm.posterUrl ? (
                      <img
                        src={movieForm.posterUrl}
                        alt="Poster preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-500">
                        2:3
                      </div>
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <input
                      value={movieForm.posterUrl}
                      onChange={(e) => setMovieForm({ ...movieForm, posterUrl: e.target.value })}
                      placeholder="https://... poster image URL"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700">
                      <Upload className="h-3.5 w-3.5 text-amber-400" />
                      Upload Poster File
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageFileUpload(e, "posterUrl")}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
                <label className="mb-1.5 block text-[11px] font-bold text-slate-300">
                  Wide Banner Image (URL or File Upload)
                </label>
                <div className="flex items-start gap-3">
                  <div className="h-16 w-28 shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
                    {movieForm.bannerUrl ? (
                      <img
                        src={movieForm.bannerUrl}
                        alt="Banner preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-500">
                        16:9
                      </div>
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <input
                      value={movieForm.bannerUrl}
                      onChange={(e) => setMovieForm({ ...movieForm, bannerUrl: e.target.value })}
                      placeholder="https://... widescreen banner URL"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700">
                      <Upload className="h-3.5 w-3.5 text-amber-400" />
                      Upload Banner File
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageFileUpload(e, "bannerUrl")}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-300">
                  YouTube Trailer URL
                </label>
                <input
                  value={movieForm.trailerUrl}
                  onChange={(e) => setMovieForm({ ...movieForm, trailerUrl: e.target.value })}
                  placeholder="https://youtube.com/watch?v=..."
                  className="w-full rounded-xl border border-rose-500/40 bg-slate-900/80 px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-300">
                  Cast & Crew (comma separated)
                </label>
                <input
                  value={movieForm.cast}
                  onChange={(e) => setMovieForm({ ...movieForm, cast: e.target.value })}
                  placeholder="Actor 1, Actor 2, Director"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
      <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-300">
        Assign Theatres (Optional — Leave Empty for All Theatres)
      </label>
      <div className="flex flex-wrap gap-2">
        {theatres.map((t) => {
          const idStr = String(t._id);
          const selected = (movieForm.assignedTheatres || []).includes(idStr);
          return (
            <button
              key={t._id}
              type="button"
              onClick={() => {
                const current = movieForm.assignedTheatres || [];
                const next = selected
                  ? current.filter((x) => x !== idStr)
                  : [...current, idStr];
                setMovieForm({ ...movieForm, assignedTheatres: next });
              }}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                selected
                  ? "border-rose-500 bg-rose-500 text-white"
                  : "border-slate-700 bg-slate-900/80 text-slate-300 hover:border-slate-500"
              }`}
            >
              {t.theatreName} ({t.city || t.location})
            </button>
          );
        })}
      </div>
    </div>
    {!editingMovieId && (
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-semibold text-amber-200">
                  <input
                    type="checkbox"
                    checked={scheduleAfterPublish}
                    onChange={(e) => setScheduleAfterPublish(e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                  Schedule showtimes immediately after publishing
                </label>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsMovieDrawerOpen(false);
                    setEditingMovieId(null);
                    setMovieForm(EMPTY_MOVIE);
                  }}
                  className="flex-1 rounded-xl border border-slate-700 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMovie}
                  className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {savingMovie
                    ? "Saving..."
                    : editingMovieId
                    ? "Save Movie Changes"
                    : "Publish Movie"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick-Schedule Showtime Modal (Multi-Theatre + Date Range + Multi-Time Chips) */}
      {quickScheduleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-700 bg-[#0f172a] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-6 py-4">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-5 w-5 text-amber-400" />
                <div>
                  <h2 className="text-base font-black text-white">Quick-Schedule Showtimes</h2>
                  <p className="text-[11px] text-slate-400">
                    Assign one or more theatres, date range, and multiple daily show timings at once.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickScheduleModalOpen(false)}
                className="rounded-xl border border-slate-700 p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleBatchScheduleShows} className="space-y-4 p-6">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-300">
                  Select Movie *
                </label>
                <select
                  required
                  value={quickScheduleForm.movie}
                  onChange={(e) =>
                    setQuickScheduleForm({ ...quickScheduleForm, movie: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2.5 text-xs font-semibold text-white"
                >
                  <option value="">-- Select Movie --</option>
                  {movies.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.movieName} ({m.language})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-slate-300">
                    Select Theatres (Select One or More) *
                  </label>
                  <span className="text-[10px] font-semibold text-orange-300">
                    {selectedTheatresCount} selected
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {theatres.map((t) => {
                    const idStr = String(t._id);
                    const active = quickScheduleForm.theatres.includes(idStr);
                    return (
                      <button
                        key={t._id}
                        type="button"
                        onClick={() => toggleQuickTheatre(t._id)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                          active
                            ? "bg-orange-500 text-slate-950"
                            : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                        }`}
                      >
                        {t.theatreName} ({t.city || t.location})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-300">
                  Screen / Auditorium *
                </label>
                <input
                  required
                  value={quickScheduleForm.screenName}
                  onChange={(e) =>
                    setQuickScheduleForm({ ...quickScheduleForm, screenName: e.target.value })
                  }
                  placeholder="e.g., Audi 2 • Dolby Atmos"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2.5 text-xs text-white"
                />
              </div>

              {selectedQuickTheatres.length === 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2 text-[11px] text-slate-300">
                  <span className="font-bold text-slate-400">Theatre Seat Tiers:</span>
                  <span>
                    {getTheatreSeatTiers(selectedQuickTheatres[0]).map((tier, idx) => (
                      <React.Fragment key={tier.key}>
                        {idx > 0 ? " • " : ""}
                        {tier.label}:{" "}
                        <strong className="text-emerald-400">₹{tier.price}</strong>
                      </React.Fragment>
                    ))}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">
                    Start Date *
                  </label>
                  <input
                    required
                    type="date"
                    value={quickScheduleForm.startDate}
                    onChange={(e) =>
                      setQuickScheduleForm((prev) => ({
                        ...prev,
                        startDate: e.target.value,
                        endDate: prev.endDate < e.target.value ? e.target.value : prev.endDate,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">
                    End Date *
                  </label>
                  <input
                    required
                    type="date"
                    min={quickScheduleForm.startDate}
                    value={quickScheduleForm.endDate}
                    onChange={(e) =>
                      setQuickScheduleForm({ ...quickScheduleForm, endDate: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-amber-400" /> Show Timings (Select One or More)
                </label>
                <div className="flex flex-wrap gap-2">
                  {Array.from(
                    new Set([
                      ...PRESET_SHOW_TIMES.map((p) => p.value),
                      ...quickScheduleForm.timings,
                    ])
                  )
                    .sort()
                    .map((timeVal) => {
                      const active = quickScheduleForm.timings.includes(timeVal);
                      return (
                        <button
                          key={timeVal}
                          type="button"
                          onClick={() => toggleQuickTiming(timeVal)}
                          className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                            active
                              ? "bg-amber-500 text-slate-950"
                              : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                          }`}
                        >
                          {formatTime12h(timeVal)}
                        </button>
                      );
                    })}
                </div>

                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    type="time"
                    value={customQuickTime}
                    onChange={(e) => setCustomQuickTime(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (customQuickTime && !quickScheduleForm.timings.includes(customQuickTime)) {
                        toggleQuickTiming(customQuickTime);
                      }
                    }}
                    className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
                  >
                    + Add Custom Time
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-800 pt-4">
                <p className="text-[11px] text-slate-400">
                  Will create{" "}
                  <strong className="text-white">{totalBatchShows} showtime(s)</strong> (
                  {selectedTheatresCount} theatre × {batchDaysCount} day ×{" "}
                  {quickScheduleForm.timings.length} slot)
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setQuickScheduleModalOpen(false)}
                    className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={schedulingBatch || totalBatchShows === 0}
                    className="rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {schedulingBatch ? "Scheduling..." : "Publish Showtimes"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;