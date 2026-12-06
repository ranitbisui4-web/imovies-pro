# iMovies Pro — MERN Project Documentation

**Version:** v2.1 (December 2026)  
**Author:** Ranit Bisui (B.Tech CSE, Dr. B.C. Roy Engineering College)  
**University Roll No:** `120001254092`  
**Team ID:**  
**Repository:** <https://github.com/ranitbisui4-web/imovies-pro>  
**Live App:** <https://imovies-pro.vercel.app>

---

## 1. Overview

iMovies Pro is a full-stack cinema ticketing, per-theatre canteen ordering, and multiplex operations platform built with MongoDB, Express.js, React (Vite + Tailwind CSS + Framer Motion), Node.js, and Socket.io.

It solves four everyday problems in theatre web apps:
1. **Double-booking under concurrent checkout** — `Show.findOneAndUpdate` acquires atomic 5-minute TTL seat locks without Mongoose `VersionError` collisions, while Socket.io pushes updates across open tabs.
2. **Rigid seat layouts** — Each cinema configures its own `seatOrientation` (`screenPosition`, tier order across **Black Diamond**, **Platinum**, **Golden**, **Silver**, seats per row, center aisle gap, and `LTR`/`RTL` numbering) via `client/src/utils/seatLayout.js` and `server/utils/seatLayout.js`.
3. **Disconnected snack counters & unvetted staff roles** — Canteen items and seat-delivery orders are strictly scoped per theatre, and `canteen_admin` accounts can only be added by the Head Manager or that theatre's approved Admin.
4. **Slow schedule fixes & customer reporting** — Batch showtime scheduling, automated intermission math, `+5m` to `+180m` delay shifting, and a dedicated `/customers` directory with Excel (`.xlsx`) and PDF export.

---

## 2. Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend (`client/`)** | React 18, Vite 5, Tailwind CSS 3.4, Framer Motion, React Router 6, Axios, Lucide Icons, `qrcode.react`, `@simplewebauthn/browser`, SheetJS (`xlsx`), `jsPDF` + `jspdf-autotable` |
| **Backend (`server/`)** | Node.js, Express 4.19, Mongoose 8.4, Socket.io 4.7, `jsonwebtoken`, `bcryptjs`, `google-auth-library`, `@simplewebauthn/server`, Razorpay SDK, Gemini AI, Nodemailer |
| **Database & Hosting** | MongoDB Atlas / Community Server, Vercel (frontend CDN), Render (API & Socket.io server) |

---

## 3. Architecture & Data Models

The React SPA communicates over REST (`/api/*`) using an Axios JWT Bearer interceptor (`client/src/services/api.js`) and connects to Socket.io rooms (`show:<id>`, `canteen:<id>`, `user:<id>`) for real-time updates.

### MongoDB Collections (`server/models/` — 16 Models)
- `User.js` — `username`, `email`, `password`, `googleId`, `role` (`user | canteen_admin | admin | manager`), `isApproved`, `assignedTheatres[]`, `theatreName`, `phone`, `emailVerified`, `recoveryEmail`
- `Theatre.js` — `theatreName`, `city`, `location`, `screens`, tier pricing & counts (`blackDiamond`, `platinum`, `golden`, `silver` + legacy `balcony`/`middle`/`lower` parity), `seatOrientation`, `isActive`
- `Movie.js` — `movieName`, `description`, `genres[]`, `language`, `runtime`, `certification`, `rating`, `releaseDate`, `posterUrl`, `bannerUrl`, `trailerUrl`, `cast[]`
- `Show.js` — `movie`, `theatre`, `screenName`, `showdate`, `showtime`, `breakStartTime`, `breakEndTime`, `delayMinutes`, `bookedSeats[]`, `lockedSeats[]`, `releasedSeats[]`
- `Booking.js` — `bookingId`, `user`, `show`, `movieTitle`, `theatreName`, `seats[]`, `totalPrice`, `status`, `refundRate`, `refundAmount`, `paymentMethod`
- `CanteenItem.js` & `CanteenOrder.js` — Theatre-scoped snack items and seat-linked fulfillment orders (`RECEIVED → PREPARING → READY → DELIVERED`)
- `Banner.js`, `City.js`, `Favorite.js`, `Review.js`, `Notification.js` — Hero banner ordering & slide intervals (`2–1800s`), approved cities, user watchlists, ratings, and in-app notifications
- `Authenticator.js`, `RecoveryCode.js`, `RecoveryToken.js`, `WebAuthnChallenge.js` — WebAuthn credentials, hashed single-use backup codes, 15-minute recovery OTPs, and 5-minute TTL challenges

---

## 4. User & Operations Panel Screens

> Detailed walkthroughs with full screenshots are available in [USER_PANEL_GUIDE.md](./USER_PANEL_GUIDE.md) and [ADMIN_PANEL_GUIDE.md](./ADMIN_PANEL_GUIDE.md).

### User Panel Highlights

| Movie Browsing & Live Timeline | Showtime Selector & Seat Orientation |
| --- | --- |
| ![Home Movie Discovery](./assets/user-panel/01-home-movie-discovery.png) | ![Seat Selection & Booking Summary](./assets/user-panel/05-seat-selection-booking-summary.png) |

| SecurePay UPI QR Checkout | Populated Per-Theatre Canteen |
| --- | --- |
| ![SecurePay Checkout Modal](./assets/user-panel/06-securepay-checkout-modal.png) | ![Populated Cinema Canteen Menu](./assets/user-panel/08-per-theatre-canteen.png) |

| My Bookings & Refunds | Profile Security & Passkey Vault |
| --- | --- |
| ![My Bookings](./assets/user-panel/07-my-bookings.png) | ![Profile Security Settings](./assets/user-panel/09-profile-security-settings.png) |

### Admin & Operations Highlights

| Seat Orientation Live Editor | Registered Customers Export (`/customers`) |
| --- | --- |
| ![Seat Orientation Editor](./assets/admin-panel/02-seat-orientation-editor.png) | ![Registered Customers Directory](./assets/admin-panel/06-registered-customers-export.png) |

---

## 5. Folder Structure

```text
imovies-pro/
├── client/
│   ├── src/
│   │   ├── components/    # AIAssistant, HeroBannerCarousel, MovieCard, Navbar, PaymentGatewayModal, TicketQRModal
│   │   ├── context/       # AuthContext.jsx, AIControlContext.jsx
│   │   ├── pages/         # Home, MovieDetails, MovieShows, SeatSelection, Canteen, MyBookings,
│   │   │                  # Favorites, Login, Register, ProfileSettings, AdminDashboard, RegisteredCustomers
│   │   ├── services/      # api.js (Axios + JWT interceptor)
│   │   └── utils/         # seatLayout.js
│   ├── index.html & tailwind.config.js
│   └── vercel.json
├── server/
│   ├── config/db.js
│   ├── controllers/       # ai, auth, booking, favorite, movie, passkey, payment, review, show, theatre
│   ├── middlewares/       # authMiddleware.js (protect, canteenAdminOnly, adminOnly, managerOnly)
│   ├── models/            # 16 Mongoose schemas
│   ├── routes/            # 14 Express route modules mounted under /api/*
│   ├── utils/             # mailer.js, seatLayout.js, sendBookingConfirmation.js
│   ├── seed.js & server.js
└── MERN project/          # Phase deliverables, official templates, User Panel guide & PDF docs
```

---

## 6. Local Setup & Running

### Prerequisites
- Node.js v18+ or v20+
- Local MongoDB (`mongodb://127.0.0.1:27017/imovies_pro`) or MongoDB Atlas URI

### Environment Files
Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`:

```env
# server/.env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/imovies_pro
JWT_SECRET=<strong_random_secret>
CLIENT_URL=http://localhost:5173
GEMINI_API_KEY=<optional>
GOOGLE_CLIENT_ID=<optional>
RAZORPAY_KEY_ID=<optional>
RAZORPAY_KEY_SECRET=<optional>
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=<optional>
SMTP_PASS=<optional>
WEBAUTHN_RP_NAME=iMovies Pro
WEBAUTHN_RP_ID=localhost
WEBAUTHN_ORIGIN=http://localhost:5173

# client/.env
VITE_API_URL=http://localhost:5000
VITE_GOOGLE_CLIENT_ID=<optional>
```

### Install & Start

```bash
# Terminal 1 — Backend
cd server
npm install
npm run seed    # Optional: creates demo customer (demo@imovies.com / password123), admin & manager
npm start       # Starts API + Socket.io on http://localhost:5000

# Terminal 2 — Frontend
cd client
npm install
npm run dev     # Starts Vite client on http://localhost:5173
```

---

## 7. API Endpoints Summary (`/api`)

| Group | Key Endpoints | Access |
| --- | --- | --- |
| Auth & Passkeys | `POST /auth/register`, `POST /auth/login`, `POST /auth/google`, `/auth/passkeys/*`, `/auth/recovery/*` | Public / `protect` |
| Movies & Banners | `GET/POST/PUT/DELETE /movies`, `GET/POST/DELETE /banners`, `PATCH /banners/reorder` | Public / `adminOnly` |
| Theatres & Orientation | `GET/POST/PUT/DELETE /theatres`, `PATCH /theatres/:id/seat-orientation` | Public / `adminOnly` |
| Shows & Delays | `GET/POST/DELETE /shows`, `POST /shows/batch`, `POST /shows/:id/delay` | Public / `adminOnly` |
| Seat Locks & Bookings | `POST /payments/lock-seats`, `/release-seats`, `/create-order`, `/verify`, `GET/POST /bookings`, `PATCH /bookings/:id/cancel` | `protect` / `adminOnly` |
| Canteen | `GET/POST/PATCH /canteen/items`, `POST /canteen/orders`, `GET /canteen/orders/manage`, `PATCH /canteen/orders/:id/status` | `protect` / `canteenAdminOnly` |
| Manager & Customers | `GET /manager/customers`, `GET/POST/DELETE /manager/canteen-admins`, `GET/POST /manager/cities`, `POST /manager/assign-role` | `adminOnly` / `managerOnly` |
| AI Assistant | `POST /ai/command` | Public |

---

## 8. Verification Snapshot

- **Backend syntax:** `node --check` passed across all `server/**/*.js` files.
- **Frontend production bundle:** `npm run build` in `client/` compiled `2,457` modules cleanly.
- **Live browser verification:** Verified `1280x800` / `1440x900` desktop and `390x844` mobile layouts across `/`, `/movie/:id`, `/shows/:movieId`, `/seats/:showId`, Checkout modal, `/bookings`, `/canteen`, and `/profile`.
- **Production Deployment:** Vercel (`imovies-pro.vercel.app`) deployed cleanly from `main`.
