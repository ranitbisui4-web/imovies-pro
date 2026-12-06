# iMovies Pro — Cinema Booking, Per-Theatre Canteen & Operations Studio

Full-stack MERN (`MongoDB`, `Express.js`, `React 18 + Vite + Tailwind CSS + Framer Motion`, `Node.js`, `Socket.io`) movie ticket booking and theatre operations platform.

- **Live App:** <https://imovies-pro.vercel.app>
- **Full Documentation Index:** [MERN project/README.md](./MERN%20project/README.md)
- **User Panel Walkthrough & Screenshots:** [USER_PANEL_GUIDE.md](./MERN%20project/Project%20Documentation/USER_PANEL_GUIDE.md)
- **Admin, Canteen & Customers Guide:** [ADMIN_PANEL_GUIDE.md](./MERN%20project/Project%20Documentation/ADMIN_PANEL_GUIDE.md)

## Repository Structure

```text
imovies-pro/
├── client/          # React 18 + Vite + Tailwind CSS (Midnight Teal & Gold theme + Framer Motion)
├── server/          # Node.js + Express + 16 Mongoose models + Socket.io + Gemini AI backend
└── MERN project/    # Organized phase deliverables, SmartBridge templates, guides & screenshots
```

## Key Capabilities

- **Atomic Seat Locking & Real-Time Sync:** Uses `Show.findOneAndUpdate` 5-minute TTL lock tokens paired with Socket.io `seats_updated` broadcasts.
- **4-Tier Configurable Seat Orientation:** Supports **Black Diamond (`BD`)**, **Platinum (`P`)**, **Golden (`G`)**, and **Silver (`S`)** tiers with customizable screen placement (`TOP`, `BOTTOM`, `LEFT`, `RIGHT`), row width, aisle gap, and `LTR`/`RTL` numbering.
- **Per-Theatre Canteen & Live Seat Delivery:** Cinema-specific snack menus and order fulfillment (`RECEIVED → PREPARING → READY → DELIVERED`), managed strictly by Head Manager or that theatre's approved Admin.
- **Registered Customers Directory (`/customers`):** Dedicated customer contact directory (name, mobile number, email) with instant **Excel (`.xlsx`)** and **PDF (`.pdf`)** export.
- **Profile Security Vault (`/profile`):** Optional WebAuthn Passkeys, 8 single-use backup recovery codes, and 15-minute email OTP verification, while keeping classic Email/Password and Google OAuth onboarding on `/login` and `/register`.

## Quick Start

### 1. Backend (`server/`)
```bash
cd server
npm install
# Copy server/.env.example to server/.env and fill MONGO_URI & JWT_SECRET
npm run seed    # Optional: populates demo movies, theatres, shows, customer/admin/manager accounts
npm start       # Starts API + Socket.io on http://localhost:5000
```

### 2. Frontend (`client/`)
```bash
cd client
npm install
# Copy client/.env.example to client/.env (VITE_API_URL=http://localhost:5000)
npm run dev     # Starts Vite client on http://localhost:5173
```

## Demo Accounts (from `npm run seed`)
- **Customer:** `demo@imovies.com` / `password123`
- **Theatre Admin:** `admin@imovies.com` / `admin123`
- **Head Manager:** `manager@imovies.com` / `Manager@2026`

## Promo Codes
- `IMOVIES20` — 20% off ticket subtotal
- `IMOVIES10` — 10% off ticket subtotal
- `FIRST50` — Flat ₹50 off ticket subtotal
