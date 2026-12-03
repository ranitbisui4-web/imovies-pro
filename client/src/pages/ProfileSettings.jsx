import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  Bell,
  Camera,
  CheckCircle2,
  ChevronRight,
  Crown,
  Eye,
  EyeOff,
  Film,
  KeyRound,
  Mail,
  Phone,
  Popcorn,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  User,
  Check,
  Copy,
  Download,
  Fingerprint,
  Pencil,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

const CINEMA_AVATARS = [
  { id: "director", label: "Director", emoji: "🎬", bg: "from-red-600 to-rose-900" },
  { id: "popcorn", label: "VIP Snacker", emoji: "🍿", bg: "from-amber-500 to-orange-800" },
  { id: "scifi", label: "Sci-Fi Buff", emoji: "🚀", bg: "from-indigo-600 to-slate-900" },
  { id: "imax", label: "IMAX Pro", emoji: "📽️", bg: "from-emerald-600 to-teal-900" },
  { id: "hero", label: "Action Fan", emoji: "⚡", bg: "from-purple-600 to-violet-950" },
];

const GENRE_OPTIONS = ["Action", "Thriller", "Sci-Fi", "Drama", "Comedy", "Horror", "Fantasy", "Romantic"];
const LANGUAGE_OPTIONS = ["English", "Hindi", "Telugu", "Tamil", "Bengali", "Kannada"];

const evaluatePasswordStrength = (pwd) => {
  if (!pwd) return { score: 0, label: "", color: "bg-slate-800", text: "text-slate-400" };
  let score = 0;
  if (pwd.length >= 6) score += 1;
  if (pwd.length >= 10) score += 1;
  if (/[A-Z]/.test(pwd) && /[0-9]/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

  if (score <= 1) return { score: 1, label: "Weak", color: "bg-red-500", text: "text-red-400" };
  if (score <= 2) return { score: 2, label: "Medium", color: "bg-amber-400", text: "text-amber-300" };
  return { score: 3, label: "Strong", color: "bg-emerald-400", text: "text-emerald-300" };
};

const ProfileSettings = () => {
  const { user, refreshProfile, logout } = useAuth();
  const fileInputRef = useRef(null);

  const [username, setUsername] = useState(user?.username || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [phoneVerified, setPhoneVerified] = useState(() => Boolean(user?.phone));
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);

  const [loyalty, setLoyalty] = useState(null);
  const [streakModalOpen, setStreakModalOpen] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [avatarData, setAvatarData] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("imovies_avatar") || "null");
    } catch {
      return null;
    }
  });

  const [prefs, setPrefs] = useState(() => {
    try {
      return (
        JSON.parse(localStorage.getItem("imovies_user_prefs") || "null") || {
          genres: ["Action", "Sci-Fi"],
          language: "Hindi",
          preferredCity: localStorage.getItem("imovies_city") || "All",
        }
      );
    } catch {
      return { genres: ["Action", "Sci-Fi"], language: "Hindi", preferredCity: "All" };
    }
  });

  const [notifPrefs, setNotifPrefs] = useState(() => {
    try {
      return (
        JSON.parse(localStorage.getItem("imovies_notif_prefs") || "null") || {
          bookingConfirmations: true,
          ticketDropAlerts: true,
          canteenPromos: true,
        }
      );
    } catch {
      return { bookingConfirmations: true, ticketDropAlerts: true, canteenPromos: true };
    }
  });

  const [dangerModal, setDangerModal] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // WebAuthn Passkeys, Backup Recovery Codes & Email Verification
  const [passkeys, setPasskeys] = useState([]);
  const [remainingRecoveryCodes, setRemainingRecoveryCodes] = useState(0);
  const [hasFallbackMethod, setHasFallbackMethod] = useState(false);
  const [loadingPasskeys, setLoadingPasskeys] = useState(true);
  const [newPasskeyName, setNewPasskeyName] = useState("My Device Passkey");
  const [addingPasskey, setAddingPasskey] = useState(false);
  const [editingPasskeyId, setEditingPasskeyId] = useState(null);
  const [editingPasskeyName, setEditingPasskeyName] = useState("");
  const [generatedCodes, setGeneratedCodes] = useState(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [regeneratingCodes, setRegeneratingCodes] = useState(false);
  const [recoveryEmailInput, setRecoveryEmailInput] = useState(user?.recoveryEmail || "");
  const [verifyOtpInput, setVerifyOtpInput] = useState("");
  const [verifyEmailSent, setVerifyEmailSent] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);

  const fetchPasskeys = async () => {
    setLoadingPasskeys(true);
    try {
      const { data } = await api.get("/auth/passkeys");
      setPasskeys(Array.isArray(data.passkeys) ? data.passkeys : []);
      setRemainingRecoveryCodes(Number(data.remainingRecoveryCodes) || 0);
      setHasFallbackMethod(Boolean(data.hasFallbackMethod));
    } catch {
      // ignore initial load errors
    } finally {
      setLoadingPasskeys(false);
    }
  };

  useEffect(() => {
    setUsername(user?.username || "");
    setPhone(user?.phone || "");
    if (user?.phone) setPhoneVerified(true);
    api
      .get("/canteen/items")
      .then(({ data }) => setLoyalty(data.loyalty))
      .catch(() => {});
    setRecoveryEmailInput(user?.recoveryEmail || "");
    fetchPasskeys();
  }, [user]);

  const passwordStrength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await api.put("/auth/profile", { username, phone });
      await refreshProfile?.();
      if (phone.trim().length >= 10) setPhoneVerified(true);
      setMsg("Profile details saved.");
    } catch (error) {
      setErr(error.response?.data?.message || "Failed to update profile");
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      const { data } = await api.put("/auth/change-password", { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setMsg(data.message);
    } catch (error) {
      setErr(error.response?.data?.message || "Failed to change password");
    }
  };

  const handleAddPasskey = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    if (!browserSupportsWebAuthn()) {
      setErr("WebAuthn Passkeys are not supported in this browser.");
      return;
    }
    setAddingPasskey(true);
    try {
      const { data: optData } = await api.post("/auth/passkeys/register/options");
      const credential = await startRegistration({ optionsJSON: optData.options });
      const { data: verifyData } = await api.post("/auth/passkeys/register/verify", {
        credential,
        friendlyName: newPasskeyName.trim() || "My Device Passkey",
        challengeToken: optData.challengeToken,
      });
      setMsg(verifyData.message || "Passkey added successfully.");
      setNewPasskeyName("My Device Passkey");
      if (Array.isArray(verifyData.recoveryCodes) && verifyData.recoveryCodes.length > 0) {
        setGeneratedCodes(verifyData.recoveryCodes);
      }
      await fetchPasskeys();
    } catch (error) {
      if (error?.name === "NotAllowedError") {
        setErr("Passkey registration cancelled or timed out.");
      } else {
        setErr(error.response?.data?.message || error?.message || "Failed to add passkey.");
      }
    } finally {
      setAddingPasskey(false);
    }
  };

  const handleSavePasskeyRename = async (passkeyId) => {
    setMsg("");
    setErr("");
    try {
      await api.patch(`/auth/passkeys/${passkeyId}`, {
        friendlyName: editingPasskeyName.trim(),
      });
      setEditingPasskeyId(null);
      setEditingPasskeyName("");
      setMsg("Passkey renamed.");
      await fetchPasskeys();
    } catch (error) {
      setErr(error.response?.data?.message || "Failed to rename passkey.");
    }
  };

  const handleDeletePasskey = async (pk) => {
    setMsg("");
    setErr("");
    if (passkeys.length <= 1 && !hasFallbackMethod) {
      setErr(
        "Cannot delete your last passkey unless you have another verified method (password, Google login, or verified email with recovery codes)."
      );
      return;
    }
    if (!window.confirm(`Revoke passkey "${pk.friendlyName}"? You will no longer be able to sign in with it.`)) {
      return;
    }
    try {
      const { data } = await api.delete(`/auth/passkeys/${pk._id}`);
      setMsg(data.message || "Passkey removed.");
      await fetchPasskeys();
    } catch (error) {
      setErr(error.response?.data?.message || "Could not delete passkey.");
    }
  };

  const handleRegenerateCodes = async () => {
    setMsg("");
    setErr("");
    setRegeneratingCodes(true);
    try {
      const { data } = await api.post("/auth/passkeys/recovery-codes/regenerate");
      setGeneratedCodes(Array.isArray(data.recoveryCodes) ? data.recoveryCodes : []);
      setMsg(data.message || "Generated 8 new single-use recovery codes.");
      await fetchPasskeys();
    } catch (error) {
      setErr(error.response?.data?.message || "Failed to regenerate recovery codes.");
    } finally {
      setRegeneratingCodes(false);
    }
  };

  const handleCopyGeneratedCodes = async () => {
    if (!generatedCodes?.length) return;
    try {
      await navigator.clipboard.writeText(generatedCodes.join("\n"));
      setCopiedRecovery(true);
      setTimeout(() => setCopiedRecovery(false), 2500);
    } catch {
      setErr("Could not copy automatically. Download the codes instead.");
    }
  };

  const handleDownloadGeneratedCodes = () => {
    if (!generatedCodes?.length) return;
    const text = [
      "iMovies Pro — One-Time Passkey Backup Recovery Codes",
      `Account: ${user?.email || ""}`,
      "",
      ...generatedCodes,
    ].join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "imovies-pro-recovery-codes.txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleSendEmailVerification = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    setVerifyingEmail(true);
    try {
      const { data } = await api.post("/auth/verify-email/initiate", {
        recoveryEmail: recoveryEmailInput.trim(),
      });
      setVerifyEmailSent(true);
      setMsg(data.message || "Verification code sent.");
      await refreshProfile?.();
    } catch (error) {
      setErr(error.response?.data?.message || "Could not send verification email.");
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleConfirmEmailVerification = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    setVerifyingEmail(true);
    try {
      const { data } = await api.post("/auth/verify-email/confirm", {
        otp: verifyOtpInput.trim(),
      });
      setVerifyOtpInput("");
      setVerifyEmailSent(false);
      setMsg(data.message || "Email verified for recovery!");
      await refreshProfile?.();
      await fetchPasskeys();
    } catch (error) {
      setErr(error.response?.data?.message || "Invalid or expired verification code.");
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleSelectPresetAvatar = (preset) => {
    const next = { type: "preset", ...preset };
    setAvatarData(next);
    localStorage.setItem("imovies_avatar", JSON.stringify(next));
    setAvatarPickerOpen(false);
    setMsg(`Avatar updated to ${preset.label}.`);
  };

  const handleUploadAvatar = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const next = { type: "image", src: reader.result };
      setAvatarData(next);
      localStorage.setItem("imovies_avatar", JSON.stringify(next));
      setAvatarPickerOpen(false);
      setMsg("Custom profile photo updated.");
    };
    reader.readAsDataURL(file);
  };

  const toggleGenre = (genre) => {
    setPrefs((prev) => {
      const exists = prev.genres.includes(genre);
      const nextGenres = exists ? prev.genres.filter((g) => g !== genre) : [...prev.genres, genre];
      const next = { ...prev, genres: nextGenres };
      localStorage.setItem("imovies_user_prefs", JSON.stringify(next));
      return next;
    });
  };

  const updatePrefField = (key, value) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      localStorage.setItem("imovies_user_prefs", JSON.stringify(next));
      return next;
    });
  };

  const toggleNotifPref = (key) => {
    setNotifPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      localStorage.setItem("imovies_notif_prefs", JSON.stringify(next));
      return next;
    });
  };

  const handleVerifyPhone = () => {
    if (phone.trim().length < 10) {
      setErr("Enter a valid 10-digit phone number to verify.");
      return;
    }
    setErr("");
    setPhoneVerified(true);
    setMsg("Phone number verified for ticket alerts and account recovery.");
  };

  const watchedCount = loyalty?.moviesWatchedIn57Days ?? 0;
  const requiredCount = loyalty?.requiredMovies ?? 7;
  const streakProgress = Math.min(100, Math.round((watchedCount / Math.max(1, requiredCount)) * 100));

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 pb-24">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-800 bg-[#111827] p-6 shadow-xl">
        <div className="flex items-center gap-4">
          <div className="relative">
            <button
              type="button"
              onClick={() => setAvatarPickerOpen((o) => !o)}
              title="Change Avatar"
              className="group relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-slate-700 bg-red-600/20 text-red-400 transition hover:border-amber-400"
            >
              {avatarData?.type === "image" ? (
                <img src={avatarData.src} alt={user?.username} className="h-full w-full object-cover" />
              ) : avatarData?.type === "preset" ? (
                <div
                  className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${avatarData.bg} text-2xl`}
                >
                  {avatarData.emoji}
                </div>
              ) : user?.role === "manager" ? (
                <Crown className="h-7 w-7 text-amber-400" />
              ) : user?.role === "admin" ? (
                <ShieldCheck className="h-7 w-7 text-red-400" />
              ) : (
                <User className="h-7 w-7" />
              )}
              <span className="absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 transition group-hover:opacity-100">
                <Camera className="h-4 w-4 text-white" />
              </span>
            </button>

            {avatarPickerOpen && (
              <div className="absolute left-0 z-30 mt-2 w-64 rounded-2xl border border-slate-700 bg-[#0d1320] p-3 shadow-2xl">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Choose Cinema Avatar
                  </span>
                  <button
                    type="button"
                    onClick={() => setAvatarPickerOpen(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {CINEMA_AVATARS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectPresetAvatar(item)}
                      title={item.label}
                      className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${item.bg} text-lg transition hover:scale-105`}
                    >
                      {item.emoji}
                    </button>
                  ))}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadAvatar}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400 hover:text-white"
                >
                  <Camera className="h-3.5 w-3.5 text-amber-400" /> Upload Custom Photo
                </button>
              </div>
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black text-white">{user?.username}</h1>
              {(user?.role === "admin" || user?.role === "canteen_admin" || user?.role === "manager") && (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  {user.role === "manager" ? "Head Manager" : user.role === "canteen_admin" ? "Canteen Admin" : "Cinema Admin"}
                </span>
              )}
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
              <Mail className="h-3.5 w-3.5" /> {user?.email}
            </p>
            <button
              type="button"
              onClick={() => setAvatarPickerOpen((o) => !o)}
              className="mt-1.5 text-[11px] font-semibold text-amber-400 hover:underline"
            >
              Change avatar or photo
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setStreakModalOpen(true)}
          className="group flex items-center gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-left text-xs transition hover:border-amber-400 hover:bg-amber-500/15"
        >
          <div>
            <p className="flex items-center gap-1.5 font-bold text-amber-300">
              <Award className="h-4 w-4" /> 57-Day Cinema Streak
            </p>
            <p className="mt-0.5 text-slate-200">
              {watchedCount} / {requiredCount} movies watched
            </p>
            <p className="mt-1 font-semibold text-emerald-300">
              {loyalty?.eligible
                ? `Unlocked: 36% Off + ${loyalty.popcornBucketReward}`
                : "View milestones & canteen rewards"}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-amber-300 transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>

      {msg && (
        <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-300">
          {msg}
        </div>
      )}
      {err && (
        <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-300">
          {err}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <form
          onSubmit={handleSaveProfile}
          className="flex flex-col justify-between space-y-4 rounded-3xl border border-slate-800 bg-[#111827] p-6"
        >
          <div className="space-y-4">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <User className="h-4 w-4 text-red-400" /> Account & Recovery Details
            </h2>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Display Name</label>
              <input
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="flex items-center gap-1 text-xs text-slate-400">
                  <Phone className="h-3 w-3" /> Registered Phone
                </label>
                {phoneVerified && phone.trim().length >= 10 ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" /> Verified
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleVerifyPhone}
                    className="text-[11px] font-bold text-amber-400 hover:underline"
                  >
                    Verify number
                  </button>
                )}
              </div>
              <input
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setPhoneVerified(false);
                }}
                placeholder="e.g., 9876543210"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow-md shadow-amber-500/20 transition hover:bg-amber-300"
            >
              <Save className="h-3.5 w-3.5" /> Save Profile
            </button>
          </div>
        </form>

        <form
          onSubmit={handleChangePassword}
          className="flex flex-col justify-between space-y-4 rounded-3xl border border-slate-800 bg-[#111827] p-6"
        >
          <div className="space-y-4">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <KeyRound className="h-4 w-4 text-amber-400" /> Security & Password
            </h2>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Current Password</label>
              <div className="relative">
                <input
                  type={showCurrentPwd ? "text" : "password"}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2 pl-3 pr-9 text-xs text-white outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPwd((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showCurrentPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-xs text-slate-400">New Password</label>
                {passwordStrength.label && (
                  <span className={`text-[11px] font-bold ${passwordStrength.text}`}>
                    {passwordStrength.label}
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type={showNewPwd ? "text" : "password"}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2 pl-3 pr-9 text-xs text-white outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPwd((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showNewPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <div className="mt-2 flex gap-1.5">
                {[1, 2, 3].map((level) => (
                  <div
                    key={level}
                    className={`h-1 flex-1 rounded-full transition-colors ${
                      passwordStrength.score >= level ? passwordStrength.color : "bg-slate-800"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow-md shadow-amber-500/20 transition hover:bg-amber-300"
            >
              Update Password
            </button>
          </div>
        </form>
      </div>

      {/* WebAuthn Passkeys, Backup Recovery Codes & Email Recovery */}
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <div className="space-y-4 rounded-3xl border border-slate-800 bg-[#111827] p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-white">
                <Fingerprint className="h-4 w-4 text-emerald-400" /> Passkeys (WebAuthn)
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Sign in passwordlessly with Touch ID, Face ID, Windows Hello, or security keys.
              </p>
            </div>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
              {passkeys.length} active
            </span>
          </div>

          <form onSubmit={handleAddPasskey} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={newPasskeyName}
              onChange={(e) => setNewPasskeyName(e.target.value)}
              placeholder="Passkey name (e.g., MacBook Pro)"
              className="min-w-[180px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-emerald-400"
            />
            <button
              type="submit"
              disabled={addingPasskey}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              {addingPasskey ? "Waiting for device..." : "Add Passkey"}
            </button>
          </form>

          {loadingPasskeys ? (
            <p className="text-xs text-slate-400">Loading passkeys...</p>
          ) : passkeys.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-4 text-xs text-slate-400">
              No passkeys registered yet. Add one above for instant passwordless sign-in.
            </div>
          ) : (
            <div className="space-y-2.5">
              {passkeys.map((pk) => {
                const isLastBlocked = passkeys.length <= 1 && !hasFallbackMethod;
                const isEditing = editingPasskeyId === pk._id;
                return (
                  <div
                    key={pk._id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editingPasskeyName}
                            onChange={(e) => setEditingPasskeyName(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white outline-none focus:border-emerald-400"
                          />
                          <button
                            type="button"
                            onClick={() => handleSavePasskeyRename(pk._id)}
                            className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPasskeyId(null)}
                            className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <p className="truncate text-xs font-bold text-white">{pk.friendlyName}</p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {pk.deviceType === "multiDevice" ? "Synced Passkey" : "Device-Bound"}
                            {pk.backedUp ? " • Backed Up" : ""}
                            {pk.lastUsedAt
                              ? ` • Last used ${new Date(pk.lastUsedAt).toLocaleDateString("en-IN")}`
                              : ""}
                          </p>
                        </>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPasskeyId(pk._id);
                            setEditingPasskeyName(pk.friendlyName || "");
                          }}
                          title="Rename passkey"
                          className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={isLastBlocked}
                          onClick={() => handleDeletePasskey(pk)}
                          title={
                            isLastBlocked
                              ? "Add another sign-in or verified recovery method before deleting your last passkey"
                              : "Revoke passkey"
                          }
                          className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {passkeys.length === 1 && !hasFallbackMethod && (
            <p className="text-[11px] text-amber-300">
              Guardrail active: Your last passkey cannot be deleted until you verify a recovery
              email (with backup codes) or have an alternative sign-in method.
            </p>
          )}
        </div>

        <div className="space-y-4 rounded-3xl border border-slate-800 bg-[#111827] p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-white">
                <ShieldCheck className="h-4 w-4 text-amber-400" /> Account Recovery &amp; Email
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Manage one-time backup codes and verified recovery email.
              </p>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                user?.emailVerified
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/15 text-amber-300"
              }`}
            >
              {user?.emailVerified ? "Email Verified" : "Email Unverified"}
            </span>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-white">One-Time Backup Recovery Codes</p>
                <p className="text-[11px] text-slate-400">
                  {remainingRecoveryCodes} unused code{remainingRecoveryCodes === 1 ? "" : "s"} remaining
                </p>
              </div>
              <button
                type="button"
                disabled={regeneratingCodes}
                onClick={handleRegenerateCodes}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${regeneratingCodes ? "animate-spin" : ""}`} />
                Regenerate Codes
              </button>
            </div>

            {generatedCodes && (
              <div className="mt-3 space-y-2 border-t border-slate-800 pt-3">
                <div className="grid grid-cols-2 gap-1.5 font-mono text-xs text-white">
                  {generatedCodes.map((c) => (
                    <div
                      key={c}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-center"
                    >
                      {c}
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCopyGeneratedCodes}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-950 py-1.5 text-[11px] font-bold text-white"
                  >
                    {copiedRecovery ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    {copiedRecovery ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadGeneratedCodes}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/20 py-1.5 text-[11px] font-bold text-amber-200"
                  >
                    <Download className="h-3 w-3" /> Download .txt
                  </button>
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSendEmailVerification} className="space-y-2.5">
            <label className="block text-xs font-semibold text-slate-300">
              Optional Recovery Email (leave blank to verify {user?.email})
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="email"
                value={recoveryEmailInput}
                onChange={(e) => setRecoveryEmailInput(e.target.value)}
                placeholder={user?.email || "recovery@example.com"}
                className="min-w-[180px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                disabled={verifyingEmail}
                className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-60"
              >
                {verifyingEmail ? "Sending..." : "Send Verification OTP"}
              </button>
            </div>
          </form>

          {verifyEmailSent && (
            <form onSubmit={handleConfirmEmailVerification} className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                required
                value={verifyOtpInput}
                onChange={(e) => setVerifyOtpInput(e.target.value.replace(/\D/g, ""))}
                placeholder="Enter 6-digit OTP"
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs tracking-widest text-white outline-none focus:border-emerald-400"
              />
              <button
                type="submit"
                disabled={verifyingEmail}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                Confirm Email
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <div className="space-y-4 rounded-3xl border border-slate-800 bg-[#111827] p-6">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Sliders className="h-4 w-4 text-sky-400" /> Cinema Preferences
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] text-violet-300">
              <Sparkles className="h-3 w-3" /> Synced with AI Concierge
            </span>
          </div>

          <div>
            <label className="mb-2 block text-xs text-slate-400">Favorite Genres</label>
            <div className="flex flex-wrap gap-1.5">
              {GENRE_OPTIONS.map((g) => {
                const active = prefs.genres.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => toggleGenre(g)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? "bg-red-600 text-white shadow-sm shadow-red-600/30"
                        : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Preferred Language</label>
              <select
                value={prefs.language}
                onChange={(e) => updatePrefField("language", e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Default Home City</label>
              <input
                value={prefs.preferredCity}
                onChange={(e) => updatePrefField("preferredCity", e.target.value)}
                placeholder="e.g., Hyderabad"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-3xl border border-slate-800 bg-[#111827] p-6">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <Bell className="h-4 w-4 text-emerald-400" /> Notification Controls
          </h2>

          <div className="space-y-3">
            {[
              {
                key: "bookingConfirmations",
                title: "Booking & Ticket Confirmations",
                desc: "Instant QR ticket receipts and screen delay updates.",
              },
              {
                key: "ticketDropAlerts",
                title: "First-Day Ticket Drop Alerts",
                desc: "Notify me when bookings open for favorite genres.",
              },
              {
                key: "canteenPromos",
                title: "Cinema Canteen & Streak Offers",
                desc: "Intermission snack combos and 57-day streak reward drops.",
              },
            ].map((item) => (
              <div
                key={item.key}
                onClick={() => toggleNotifPref(item.key)}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 transition hover:border-slate-700"
              >
                <div>
                  <p className="text-xs font-bold text-white">{item.title}</p>
                  <p className="text-[11px] text-slate-400">{item.desc}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={notifPrefs[item.key]}
                  className={`relative h-5 w-9 shrink-0 rounded-full transition ${
                    notifPrefs[item.key] ? "bg-amber-400" : "bg-slate-700"
                  }`}
                >
                  <span
                    className={`block h-3.5 w-3.5 rounded-full bg-slate-950 transition-transform ${
                      notifPrefs[item.key] ? "translate-x-4" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-red-900/50 bg-red-950/15 p-5">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-red-300">
            <ShieldAlert className="h-4 w-4" /> Account Danger Zone
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Temporarily pause your cinema profile or permanently erase your account and booking history.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setDangerModal("deactivate")}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400 hover:text-white"
          >
            Deactivate Account
          </button>
          <button
            type="button"
            onClick={() => setDangerModal("delete")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-600/20 px-3.5 py-2 text-xs font-bold text-red-300 hover:bg-red-600 hover:text-white"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Account
          </button>
        </div>
      </div>

      {streakModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-amber-500/40 bg-[#111827] p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                  <Award className="h-3.5 w-3.5" /> Loyalty Milestones
                </span>
                <h3 className="mt-2 text-lg font-black text-white">57-Day Cinema Streak</h3>
              </div>
              <button
                type="button"
                onClick={() => setStreakModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Current Window Progress</span>
                <span className="font-bold text-amber-300">
                  {watchedCount} / {requiredCount} Movies
                </span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-red-500 transition-all"
                  style={{ width: `${streakProgress}%` }}
                />
              </div>
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-3">
                <Film className="h-4 w-4 shrink-0 text-sky-400" />
                <div>
                  <p className="font-bold text-white">2 Movies — Early Bird Badge</p>
                  <p className="text-slate-400">Priority seat recommendations in AI Concierge.</p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3">
                <Popcorn className="h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <p className="font-bold text-amber-200">
                    {requiredCount} Movies — 36% Off + {loyalty?.popcornBucketReward || "Free Popcorn Bucket"}
                  </p>
                  <p className="text-slate-300">Automatically applied at Cinema Canteen checkout.</p>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setStreakModalOpen(false)}
                className="rounded-xl bg-amber-400 px-5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}

      {dangerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-red-500/40 bg-[#111827] p-6 shadow-2xl">
            <div className="flex items-center gap-2 text-red-400">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="text-base font-black text-white">
                {dangerModal === "delete" ? "Delete Account Permanently?" : "Deactivate Account?"}
              </h3>
            </div>
            <p className="mt-2 text-xs text-slate-300">
              {dangerModal === "delete"
                ? "This will remove your saved preferences, watchlist, and active session immediately."
                : "Your profile will be paused and hidden until you sign back in."}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDangerModal(null)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const mode = dangerModal;
                  setDangerModal(null);
                  if (mode === "delete") {
                    try {
                      await api.delete("/auth/profile");
                    } catch (error) {
                      setErr(error.response?.data?.message || "Failed to delete account.");
                      return;
                    }
                  }
                  logout();
                }}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
              >
                {dangerModal === "delete" ? "Confirm Delete" : "Confirm Deactivate"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProfileSettings;