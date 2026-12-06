# iMovies Pro — Admin, Canteen Staff & Manager Studio Guide

This guide covers the operations screens implemented in `client/src/pages/AdminDashboard.jsx`, `client/src/pages/Canteen.jsx`, and `client/src/pages/RegisteredCustomers.jsx`. Access is restricted by Express RBAC middleware (`managerOnly`, `adminOnly`, `canteenAdminOnly`) in `server/middlewares/authMiddleware.js`.

---

## 1. Approvals, Team Roles & City Governance (`/admin`)

- **Role Scoping:** Head Managers (`manager`) can approve pending Theatre Admins, appoint Theatre Admins or Canteen Admins by Gmail address, and manage the official city list (`City` model).
- **Canteen Admin Security Rule:** Customers cannot self-request Canteen Admin access from the user panel. Only a Head Manager or an approved Theatre Admin (scoped strictly to their assigned theatre) can appoint Canteen Admins.

![Manager Governance dashboard showing KPI cards, Approvals & Team assignment form, and role lists](./assets/admin-panel/01-admin-approvals-and-staff.png)

---

## 2. Per-Theatre Seat Orientation & Tier Layout (`/admin` → Theatres)

- Replaces generic "Class" naming with **Black Diamond (`BD`)**, **Platinum (`P`)**, **Golden (`G`)**, and **Silver (`S`)** while keeping legacy `B/M/L` seat codes compatible on read.
- Managers and approved Theatre Admins configure `screenPosition` (`TOP`, `BOTTOM`, `LEFT`, `RIGHT`), tier order front-to-back, `seatsPerRow` (`4–20`), center `aisleGapAfter`, and `numberingDirection` (`LTR` / `RTL`) with a real-time **Live Theatre Orientation Preview**.

![Seat Orientation and Tier Layout editor modal with live preview for Gokul IMAX 4K](./assets/admin-panel/02-seat-orientation-editor.png)

---

## 3. Showtime Batch Scheduler & Delay Auto-Recovery (`/admin` → Shows & Delay Control)

- Automatically computes intermission start/end windows and estimated show end time from movie runtime.
- Groups screenings by date and allows admins to apply live delays (`+5m` to `+180m`), shifting downstream breaks and notifying booked customers via Socket.io and in-app notifications.

![Shows and Delay Control tab displaying conflict-free schedule calculator and date-grouped shows](./assets/admin-panel/03-shows-and-delay-control.png)

---

## 4. Bookings Ledger & Cancellation Reports (`/admin` → All Bookings)

- Displays confirmed and cancelled tickets with instant search by Booking ID, user email, or movie title, plus **Export CSV** and **Print / PDF** actions.

![All Bookings ledger in Admin Studio with status filters and CSV/PDF export](./assets/admin-panel/04-admin-all-bookings.png)

---

## 5. Per-Theatre Canteen Menu & Order Fulfillment (`/canteen`)

- Every cinema operates an isolated food menu (`CanteenItem`) and live seat-delivery queue (`CanteenOrder`).
- Managers and Theatre-scoped Canteen Admins publish snacks/beverages (`Popcorn`, `Snacks`, `Combos`, `Beverages`), toggle item stock availability (`Sold Out`), and transition customer orders from `RECEIVED → PREPARING → READY → DELIVERED`.

![Manage Theatre Menu interface in Cinema Canteen showing published food items](./assets/admin-panel/05-canteen-menu-manager.png)

---

## 6. Registered Customers Directory & Export (`/customers`)

- Separated cleanly from team approvals into its own `/customers` route (`client/src/pages/RegisteredCustomers.jsx`).
- Displays registered customer names, mobile numbers, email IDs, auth provider, and verification status, with one-click **Export Excel (`.xlsx`)** via SheetJS and **Export PDF (`.pdf`)** via `jsPDF`.

![Registered Customers directory showing customer contact details and Excel/PDF export controls](./assets/admin-panel/06-registered-customers-export.png)
