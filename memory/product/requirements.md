# Requirements: Campus Sports Hub

"Smart Sports Equipment Issue, Return & Facility Booking System"

THIS IS AN EXPO (React Native) MOBILE APP REQUIREMENT. The user approved FastAPI + MongoDB instead of Node/Express/PostgreSQL/Prisma. Where the spec below says PostgreSQL, tables, Prisma or DB transactions/unique constraints, use the MongoDB equivalent (collections, unique indexes, atomic updates) to give the same guarantees.

## Core Value
A digital replacement for students depositing their physical college ID card to borrow sports equipment: a secure, time-bound QR borrowing token, scanned by staff on issue and return. Built as a serious college project for demonstration, evaluation and future deployment. The user is an AI/ML student.

## User's full specification (verbatim, authoritative)
The user's original message is copied below. Follow it, applying the stack change above.

See section list (verbatim from user):

1. PROJECT OBJECTIVE — Students: log in with college credentials; browse equipment; see real-time availability; reserve for a time slot; generate a secure, time-bound QR borrowing token; show QR to staff; get equipment issued without depositing ID; see borrowed equipment and due time; return via staff QR scan; view return condition and fines; due reminders; borrowing history; book facilities (badminton, tennis, basketball courts); notifications; outstanding fines and no-dues status. Separate Staff and Admin interfaces. Architecture ready for future AI/ML.

2. ROLES — STUDENT, SPORTS STAFF, ADMIN. Role-based auth. Students never access staff/admin functionality. Staff only operational features. Admin complete access to inventory, users, bookings, fines, analytics, configuration.

3. STUDENT APP — Bottom nav: Home, Equipment, Bookings, My Fines, Profile. Notifications via header icon.
3.1 Login: College email / Student ID, Password, Login, Forgot password, Remember session, Logout. Seeded demo accounts, clearly marked as development credentials:
- student@college.edu / Student@123
- staff@college.edu / Staff@123
- admin@college.edu / Admin@123
Design auth so college SSO can be added later.

4. STUDENT HOME — Header "Hello, [Student Name] 👋", student name, ID, avatar, notification icon. Quick Actions: Borrow Equipment, My QR Token, Return Status, Book Court. Equipment Availability cards (e.g. Football 8/12, Badminton Racket 6/10, Basketball 4/6, Cricket Bat 3/5, Tennis Racket 5/8). Current loan (e.g. Football, Issued Today 3:00 PM, Due Today 5:00 PM, Status Active) with countdown timer. Upcoming Bookings (e.g. Badminton Court 2, Today 6–7 PM). Outstanding Fine: "Outstanding Fine: ₹50" + "View Details", or "No Outstanding Dues".

5. EQUIPMENT — Categories: Cricket, Football, Basketball, Badminton, Tennis, Volleyball, Other. Search, category filter, availability filter, location filter, sort by availability. Card: image, name, category, available qty, total qty, location, condition, availability status. Statuses: AVAILABLE, LOW STOCK, UNAVAILABLE, MAINTENANCE with clear indicators.

6. EQUIPMENT DETAILS — image, name, category, description, available qty, location, condition, usage instructions, borrowing duration, fine rules, available time slots. Buttons "Reserve" and "Borrow Now"; if unavailable "Currently Unavailable" and borrowing blocked.

7. RESERVATION — select equipment, quantity, date, time slot (e.g. 4–5, 5–6, 6–7 PM). Only show available slots. Prevent double booking atomically. On confirm show "Reservation Confirmed" and a reservation ID.

8. DIGITAL QR BORROWING TOKEN (MOST IMPORTANT) — Unique, time-bound, non-transferable, linked to student, equipment, reservation and time slot, single transaction, secure. Not a general-purpose ID. QR payload is a secure token/UUID, no sensitive student info. Screen: "BORROWING TOKEN", QR, equipment, quantity, student name, reservation #RES-xxxxx, valid window, "Expires in" countdown, STATUS. Buttons: Refresh, Cancel Reservation. Status becomes ISSUED after scan, RETURNED after return, EXPIRED when expired. Prevent reuse of expired, issued, returned, cancelled tokens.

9. STAFF APP — Bottom nav: Dashboard, Scan, Active Loans, Inventory, Profile. Dashboard: today's issued, today's returned, overdue, damaged, pending reservations, total active loans.

10. STAFF QR SCANNER — camera-based. Validate: exists, authentic, not expired, belongs to correct student, equipment matches reservation, reservation valid, not already used. If valid show Student Name, Student ID, Equipment, Quantity, Reservation Time, Token Status, button "CONFIRM ISSUE". On confirm: equipment ISSUED, token ISSUED, issue transaction, timestamp, due countdown starts, inventory updated, student loan history updated.

11. RETURN — staff scans same token. Show Student, Equipment, Issue Time, Due Time, Current Time. Return Condition: Good / Minor Damage / Damaged / Lost; condition notes; optional equipment photo. "CONFIRM RETURN": item AVAILABLE or DAMAGED, loan completed, return timestamp, lateness, fine, inventory, student account, audit log.

12. FINE ENGINE — Admin-configurable (stored in DB, not hard-coded): grace period, late fine per hour (e.g. ₹20/hr), damage fine (₹100), lost fine (₹500). Example: due 5:00 PM, returned 6:30 PM, late 1.5h, fine ₹40. Statuses: Pending, Paid, Waived, Disputed.

13. NO-DUES — student sees outstanding, paid, pending fines and total. Admin/staff export no-dues report (Student ID, Name, Outstanding Fine, Status) as CSV. Allow future integration with college's official no-dues system.

14. FACILITY BOOKING — Facilities: Badminton Court 1, Badminton Court 2, Tennis Court 1, Basketball Court, Volleyball Court (seed also requires gym and swimming pool). Each: image, description, location, capacity, opening hours, available slots. Select facility, date, slot. Prevent double booking atomically.

15. MY BOOKINGS — Upcoming, Active, Completed, Cancelled. Each: facility/equipment, date, start, end, booking ID, status. Cancellation per configurable rules.

16. MY FINES / LOANS screen — Tabs ACTIVE and HISTORY. Active: equipment, issue time, due time, countdown, status. History: equipment, issued, returned, condition, fine, status. Filter by date, equipment, status.

17. NOTIFICATIONS (in-app) — reservation confirmed/cancelled, equipment issued, due soon, overdue, returned, fine generated, fine paid, facility booking confirmed. e.g. "Your football is due in 30 minutes.", "Your football is overdue." Structured so push/email/SMS can be added later.

18. PROFILE — photo, name, student ID, department, email, phone, account status. Stats: Total Borrowed, Currently Borrowed, Total Bookings, Outstanding Fine. Settings: Notifications, Dark Mode, Language, Privacy, Logout.

19. ADMIN DASHBOARD — cards: Total Equipment, Available, Issued, Overdue, Damaged, Today's Bookings, Active Students, Outstanding Fines. Interactive charts: equipment utilization, most borrowed, daily issue/return trends, overdue trends, fine collection, facility booking utilization.

20. ADMIN INVENTORY — add/edit/delete equipment, add/reduce quantity, mark maintenance, mark damaged, restore, change location/category, upload image. Fields: id, name, category, description, quantity, available_quantity, location, condition, status, fine_rate, created_at, updated_at. Track individual units if required.

21. ADMIN USERS — view/search students (incl. by student ID), borrowing history, fines, block/unblock, active loans. Staff: add, remove, activate/deactivate, assign permissions.

22. ADMIN BOOKINGS — view all, approve/reject if approval required, cancel, block facility slots, maintenance periods, configure opening hours.

23. ADMIN FINES — view all, filter pending/paid/disputed, waive, mark paid, configure fine rules, export report. Every admin action creates an audit log.

24. SEARCH — students: equipment, facilities, bookings. Admin: students, equipment, transactions, fines, bookings. Pagination and indexing.

25. DATA MODEL — minimum collections: users, students, staff, admins, equipment_categories, equipment, equipment_units, reservations, facilities, facility_slots, facility_bookings, digital_tokens, loans, returns, fines, fine_rules, notifications, audit_logs, maintenance_records. UUIDs for transaction/token IDs. created_at/updated_at.

26. SECURITY — secure auth, password hashing, JWT, role authorization, input/API validation, rate limiting where appropriate, secure QR token generation, expiry, reuse protection, duplicate booking protection, audit logging. Never expose passwords or put sensitive info in QR.

27. OFFLINE/FALLBACK — "Manual Student Lookup" for staff by Student ID, name or Reservation ID; manually verify and issue/return; recorded as manual override in audit logs.

28–29. UI/UX — clean, modern, minimal, professional, mobile-first, fast, sports-inspired; cards, rounded components, clear status indicators; usability over animation; light on low-to-mid range phones. Optimize for 360/390/412px widths, also tablet/desktop. QR token screen extremely easy to scan. Scanner opens quickly and asks camera permission clearly.

30–31. AI/ML READY — core works fully without AI. Design data/backend for future: demand prediction, inventory recommendation, overdue risk (internal admin only, no sensitive attributes), maintenance prediction, smart recommendations — as a separate module. Store analytics events with timestamps: equipment_viewed, reservation_created, reservation_cancelled, token_generated, token_scanned, equipment_issued, equipment_returned, equipment_damaged, fine_generated, fine_paid, facility_booked.

32. ARCHITECTURE — Frontend → API → Service layer → Repository/data access → DB. Routes, controllers, services, repositories, models, middleware, validators, utilities. No business logic in UI.

34. API endpoints approx: POST /auth/login, /auth/logout, GET /users/me; equipment CRUD + /equipment/availability; reservations CRUD; POST /tokens, GET /tokens/:id, POST /tokens/:id/validate; POST /loans/issue, POST /loans/:id/return, GET /loans, /loans/:id; facilities + /facilities/:id/slots; facility-bookings; fines + /pay + /waive; notifications; /admin/dashboard, /admin/analytics, /admin/reports. Auth + role checks on every protected endpoint.

35. STATE MACHINES (prevent invalid transitions) — Token: CREATED, ACTIVE, ISSUED, RETURNED, EXPIRED, CANCELLED. Equipment: AVAILABLE, RESERVED, ISSUED, OVERDUE, DAMAGED, MAINTENANCE. Booking: PENDING, CONFIRMED, ACTIVE, COMPLETED, CANCELLED, EXPIRED. Fine: PENDING, PAID, WAIVED, DISPUTED.

38–40. Friendly errors ("Equipment is no longer available.", "This token has expired.", "This token has already been used.", "Reservation slot is no longer available.", "Network connection unavailable.", "Unable to scan QR. Try manual lookup.", "Student has an unresolved fine."); no raw backend errors. Loading, empty ("No active loans.", "No upcoming bookings.", "No equipment available.", "No outstanding fines.") and error states on every major screen. Accessibility: readable fonts, contrast, large touch targets, labels.

41. ADMIN REPORTS CSV — equipment, issue-return, fines, student borrowing history, facility bookings.

42. AUDIT LOG — login, equipment created/updated, reservation created, token generated/scanned, issued, returned, fine generated/waived, manual override, admin changes. Store user, action, timestamp, related object, description.

43. TESTS — auth, role authorization, availability, reservation, duplicate reservation prevention, token generation/expiry/validation, QR issue, return, fine calculation, facility booking, duplicate facility booking, admin permissions.

44. No fake buttons; real persistence; README, env example, DB setup, seed command, dev start, production build.

45. Test full flow: Student → Reservation → QR Token → Staff Scan → Issue → Return → Fine → Notification → Admin Dashboard.

## Critical user flow
Student: Login → Browse Equipment → Football → availability → time slot → Reserve → QR token → show at office.
Staff: Scanner → scan → validate → verify student + equipment → Confirm Issue → ISSUED → due timer starts.
Return: staff scans → condition → optional photo → Confirm Return → AVAILABLE/DAMAGED → fine if late/damaged → student notified → loan to history.

## MVP priority (user's order)
Phase 1: auth, student dashboard, equipment browsing, availability, QR token, staff scanner, issue, database.
Phase 2: return scanning, condition, fine engine, notifications, loan history.
Phase 3: facility booking, admin dashboard, reports, no-dues export.
Phase 4: analytics, AI/ML-ready data pipeline, demand/maintenance/overdue-risk prediction.
Do NOT sacrifice the core issue-return workflow for advanced features.

## Seed Data
At least 20 students, 3 staff, 1 admin; 50+ equipment items/units across categories; facilities: 2 badminton courts, 1 tennis court, 1 basketball court, 1 volleyball court, 1 gym, 1 swimming pool; active, completed and overdue loans, reservations, facility bookings, fines, notifications — so dashboards look realistic at startup.
