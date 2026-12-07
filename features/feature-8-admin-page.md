# Feature: Management Page

**Feature ID:** 8
**Branch pattern:** `feature-8-admin-page`
**Status:** Ready
**Created:** 2026-10-28
**Updated:** 2026-12-07
**Input:** Role-scoped Management interface for administrators (pending reservation approvals, weekly reservation schedule calendar, and vehicle servicing) and maintenance staff (vehicles needing servicing and open service requests).
**Depends on:** [Feature 1 — User Authentication](feature-1-user-auth.md), [Feature 2 — Vehicle Management](feature-2-vehicle-management.md), [Feature 6 — Reservation Management](feature-6-reservation-management.md)
**Related:** `features/reference/api.md`, `features/reference/data-model.md`, `features/reference/behavior.md`

---

## Functional Requirements

- **FR-801**: The application MUST provide a protected route and view named `management` at `/management` (with `/admin` redirecting to `/management`), accessible to `system_admin` (including legacy `admin`), `area_admin`, and `maintenance`. Unauthenticated users redirect to `/login`; `requestor` users redirect to `/`.
- **FR-802**: `MenuBar` MUST display **Management** for `system_admin`, legacy `admin`, `area_admin`, and `maintenance`. Requestors and signed-out users MUST NOT see **Management**.
- **FR-803**: **Pending Approvals** tab (admins only) MUST list pending reservations ordered soonest to latest (`start ASC`), scoped to `areaName` for `area_admin` and all areas for `system_admin`, with search, area, category, vehicle, and date filters plus Approve, Deny, and Vehicle Reassignment actions.
- **FR-804**: **Weekly Calendar** tab (admins only) MUST display a 7-day Sunday–Saturday calendar of `pending`, `approved`, `in_progress`, and `completed` reservations (area-scoped for `area_admin`), with week navigation, status/area/search filtering, and clickable reservation details.
- **FR-805**: **Maintenance** tab (`maintenance`, `area_admin`, `system_admin`) MUST show clickable vehicles needing servicing (open service requests or status `in_repair`/`out_of_service`), scoped to all vehicles for `maintenance`/`system_admin` and assigned area for `area_admin`, with actions to add notes, close/reopen service requests, update vehicle status, and log service.

---

## API Requirements

- `GET /vehicle-t4/admin/schedule` and `GET /api/management/schedule` (`requireAnyAdmin`): returns `vehicles`, `schedules`, `pendingReservations` (soonest to latest), and `calendarReservations` (`pending`, `approved`, `in_progress`, and `completed`), scoped to `areaName` for `area_admin`. Returns `403` for `maintenance` and `requestor`; `401` when unauthenticated.
- `GET /api/management/maintenance` (`requireFleetAccess`): returns vehicles with `serviceRequests`, `serviceLogs`, `mileageLogs`, `openServiceRequestCount`, and `needsServicing` (area-scoped for `area_admin`). Returns `403` for `requestor`.
- `PATCH /api/management/service-requests/:id` (`requireFleetAccess`): updates `notes`, `status` (`open` | `closed`), optional `vehicleStatus`, and optional `serviceLog` (area-checked for `area_admin`).
- `PATCH /api/vehicle/vehicles/:vehicleId/status` (`requireFleetAccess`): updates vehicle `status` (area-checked for `area_admin`).

---

## Test Coverage Map

| Story | Scenario | Test file |
|-------|----------|-----------|
| US-8.1 | System admin and area admin access management schedule (scoped, soonest-to-latest) | `backend/tests/admin.test.js`, `frontend/tests/Management.test.js` |
| US-8.2 | Requestor blocked from management endpoints and route; maintenance blocked from admin schedule | `backend/tests/admin.test.js`, `backend/tests/management.test.js`, `frontend/tests/router.test.js` |
| US-8.3 | Maintenance and admins manage service requests, notes, and vehicle status | `backend/tests/management.test.js`, `frontend/tests/Management.test.js` |
| US-8.4 | Management MenuBar visibility by role | `frontend/tests/MenuBar.test.js` |
