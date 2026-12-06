# iMovies Pro — User Panel Guide

This guide documents the customer-facing screens in `client/src/pages/` and `client/src/components/`. Screenshots below were captured directly from the live React + Tailwind frontend (`Midnight Teal & Gold` theme) running against the Express + MongoDB backend.

---

## 1. Movie Browsing & Discovery (`/`)

Implemented in `client/src/pages/Home.jsx`, `client/src/components/Navbar.jsx`, `client/src/components/HeroBannerCarousel.jsx`, and `client/src/components/MovieCard.jsx`.

- **Navigation Bar:** Single-row responsive header with `Home`, `Canteen` (when signed in), `AI Concierge` drawer toggle, real-time notifications bell, and account menu / `Sign In`.
- **City & Category Filter:** Filters active theatres and shows by city (`All Cities` or any Head Manager-approved city) and switches between `Now Showing`, `Top Rated`, and `Coming Soon`.
- **Hero Banner Carousel:** Supports posters, direct MP4/WebM clips, and YouTube trailer embeds (`enablejsapi=1` `postMessage` mute control so toggling **Sound Off / Sound On** or scrolling out of view never restarts video playback).
- **Search & Genre Bar:** Real-time text query (`search`) combined with genre pills (`Action`, `Thriller`, `Drama`, `Sci-Fi`, `Comedy`, `Horror`, `Fantasy`).

![Home movie discovery view showing navbar, city filter, hero area, search bar, and posters](./assets/user-panel/01-home-movie-discovery.png)

Scrolling past the movie grid reveals the **Live Screen Timeline, Interval & Delay Board**, where viewers can check actual start times, computed intermission windows, estimated end times, and any admin-applied delay badge (`+Xm Shifted`) before heading to the hall.

![Movie cards and Live Screen Timeline board](./assets/user-panel/02-home-catalog-and-timeline.png)

---

## 2. Movie Details & Watchlist (`/movie/:id`)

Implemented in `client/src/pages/MovieDetails.jsx`.

- Displays the movie poster, certification (`U`, `U/A`, `A`, `S`), language list, rating, runtime, release date, synopsis, and cast chips.
- Signed-in users can toggle the movie in/out of their Watchlist (`/favorites`) or post a 1–10 audience rating and review (`/api/reviews`).
- Clicking **Select Showtime & Seats** routes to `/shows/:movieId`.

![Movie details screen with metadata, trailer button, watchlist toggle, and reviews](./assets/user-panel/03-movie-details.png)

---

## 3. Cinema & Showtime Selection (`/shows/:movieId`)

Implemented in `client/src/pages/MovieShows.jsx`.

- Groups scheduled screenings by theatre and displays each hall's four seat tier prices (**Black Diamond**, **Platinum**, **Golden**, **Silver**).
- Filters past screenings by default so viewers immediately see upcoming dates and seat counts, with a **Show Past Shows** toggle when older records exist in the database.

![Showtimes grouped by theatre with upcoming dates and seat tier pricing](./assets/user-panel/04-showtimes-selection.png)

---

## 4. Seat Selection & Live Locking (`/seats/:showId`)

Implemented in `client/src/pages/SeatSelection.jsx` and `client/src/utils/seatLayout.js`.

- Renders each cinema's configured `seatOrientation`: screen wall placement (`TOP`, `BOTTOM`, `LEFT`, or `RIGHT`), tier order (`BLACK_DIAMOND`, `PLATINUM`, `GOLDEN`, `SILVER`), seats per row (`4–20`), center aisle gap, and `LTR`/`RTL` seat numbering.
- Selecting a seat calls `POST /api/payments/lock-seats`, acquiring a 5-minute TTL lock atomically via `Show.findOneAndUpdate` and broadcasting live `seats_updated` state over Socket.io so other viewers see the seat held immediately.
- The **Booking Summary** calculates subtotal, `₹25/seat` convenience fee, `18%` GST on the fee, and optional promo discounts (`IMOVIES20`, `IMOVIES10`, `FIRST50`).

![Interactive 4-tier seat map with selected seats and live Booking Summary](./assets/user-panel/05-seat-selection-booking-summary.png)

---

## 5. Checkout & Payment Flow (`PaymentGatewayModal.jsx`)

Implemented in `client/src/components/PaymentGatewayModal.jsx`.

- If Razorpay keys are configured on the server, clicking **Pay with Razorpay** opens the Razorpay checkout sheet; otherwise it launches the built-in **iMovies SecurePay Gateway** supporting **UPI / QR Code** (live QR generated with `qrcode.react` + UPI ID mode), **Credit/Debit Card**, **Net Banking**, and **Mobile Wallets**.
- Closing the modal or hitting the 5-minute hold timeout releases the held seats via `POST /api/payments/release-seats`.

![SecurePay checkout modal displaying UPI QR code, payment methods, and itemized total](./assets/user-panel/06-securepay-checkout-modal.png)

---

## 6. Bookings, Cancellation Refunds & QR E-Tickets (`/bookings`)

Implemented in `client/src/pages/MyBookings.jsx` and `client/src/components/TicketQRModal.jsx`.

- Lists confirmed and cancelled tickets with theatre, screen, date, showtime, seats, and payment method.
- Confirmed bookings show a **View QR Ticket** modal (`TicketQRModal`) with scannable booking JSON and print support.
- Cancellations made at least 1 hour before showtime issue an automatic **75% refund**, which upgrades to **90%** if another viewer later books the released seat(s).

![Customer My Bookings view showing refund policy and Canteen shortcut](./assets/user-panel/07-my-bookings.png)

---

## 7. Per-Theatre Cinema Canteen (`/canteen`)

Implemented in `client/src/pages/Canteen.jsx`.

- Every cinema maintains its own snack menu and fulfillment queue (`RECEIVED → PREPARING → READY → DELIVERED`).
- Viewers with an active ticket at that cinema can order snacks directly to their booked seat numbers and track their **7 Movies in 57 Days** loyalty counter (`36% off + Popcorn Bucket`).

![Per-theatre Cinema Canteen page showing cinema selector and 7-in-57 loyalty progress](./assets/user-panel/08-per-theatre-canteen.png)

---

## 8. User Profile, Passkeys & Account Recovery (`/profile`)

Implemented in `client/src/pages/ProfileSettings.jsx`.

- Allows customers to update their display name and mobile number, change their password, inspect their 57-day cinema streak, register/rename/remove optional **WebAuthn Passkeys** (`@simplewebauthn/browser`), generate 8 one-time backup recovery codes, and verify a primary or backup recovery email via 15-minute OTP.

![Profile and Security Settings page showing account info, password update, passkeys, and recovery tools](./assets/user-panel/09-profile-security-settings.png)
