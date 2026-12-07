# Feature: Management Page

**Feature ID:** 8
**Branch pattern:** `feature-8-admin-page`
**Status:** Ready
**Created:** 2026-10-28
**Updated:** 2026-12-07
**Input:** Role-scoped Management interface for administrators (pending reservation approvals with vehicle reassignment, weekly reservation schedule calendar, and vehicle servicing) and maintenance staff (vehicles needing servicing, open/closed service requests, vehicle status updates, and service logging).
**Depends on:** [Feature 1 — User Authentication & Session Management](feature-1-user-auth.md), [Feature 2 — Vehicle Management](feature-2-vehicle-management.md), [Feature 5 — Area Management](feature-5-area-management.md), [Feature 6 — Reservation Management](feature-6-reservation-management.md)
**Related:** [ADR-0001](../docs/adr/0001-system-and-area-admins.md), [features/reference/api.md](reference/api.md), [features/reference/data-model.md](reference/data-model.md), [features/reference/behavior.md](reference/behavior.md)

This feature implements the **Management** workspace at `/management` (with `/admin` redirecting to `/management`) and adds the **Management** item to `MenuBar` for `system_admin` (including legacy `admin`), `area_admin`, and `maintenance`. Administrators review pending reservation requests ordered soonest to latest, inspect full trip details, approve/deny/reassign vehicles, and monitor a Sunday–Saturday weekly schedule calendar. Administrators and maintenance staff manage vehicles needing servicing, update vehicle statuses, add maintenance notes, close/reopen service requests, and log completed services.

---

## User Stories

### US-8.1: Role-Based Management Access & Navigation
**As a** signed-in system admin, area admin, or maintenance user
**I want to** open **Management** from `MenuBar` and land on `/management` when signed in
**So that** authorized staff can oversee schedules and maintenance while requestors and signed-out users are blocked

**Priority:** P1
**Independent test:** Verify **Management** appears in `MenuBar` for `system_admin`, `area_admin`, and `maintenance`, is hidden for `requestor`, redirects `/admin` to `/management`, and blocks `requestor` and unauthenticated callers from management routes and endpoints
**Acceptance scenarios:** see ### US-8.1 under Acceptance Criteria

### US-8.2: View & Filter Pending Approvals
**As a** signed-in system admin or area admin
**I want to** view pending reservations ordered soonest to latest with search, area, vehicle, and date filters plus vehicle health warnings and a full detail dialog
**So that** I can prioritize urgent requests and review purpose, notes, driver, and capacity before acting

**Priority:** P1
**Independent test:** Fetch the management schedule as a system admin and an area admin; verify soonest-to-latest ordering, area scoping, filter controls, vehicle servicing notices, and the reservation detail dialog
**Acceptance scenarios:** see ### US-8.2 under Acceptance Criteria

### US-8.3: Approve, Deny, and Reassign Pending Reservations
**As a** signed-in system admin or area admin
**I want to** approve, deny (with a required reason), or reassign available vehicles on pending reservations
**So that** valid trips are confirmed promptly and requests assigned to unavailable or conflicting vehicles can be reassigned before approval

**Priority:** P1
**Independent test:** Approve a pending reservation, open the Deny dialog, and open Reassign Vehicles verifying that `in_repair`, `out_of_service`, and conflicting vehicles are excluded
**Acceptance scenarios:** see ### US-8.3 under Acceptance Criteria

### US-8.4: Weekly Reservation Schedule Calendar
**As a** signed-in system admin or area admin
**I want to** view a 7-day Sunday–Saturday calendar of `pending`, `approved`, `in_progress`, and `completed` reservations with week navigation, filters, and quick actions
**So that** I can monitor fleet utilization across the week and inspect or update reservations from calendar cards

**Priority:** P1
**Independent test:** Switch to **Weekly Calendar**, verify Sunday–Saturday columns display scoped active/completed reservations while excluding `denied`/`cancelled`, navigate weeks, and open a reservation detail dialog
**Acceptance scenarios:** see ### US-8.4 under Acceptance Criteria

### US-8.5: View Maintenance Overview & Filter Vehicles
**As a** signed-in maintenance user, area admin, or system admin
**I want to** view vehicles prioritized by servicing need (`openServiceRequestCount > 0` or `in_repair`/`out_of_service`) with scope, area, and search filters
**So that** vehicles requiring attention appear first within my authorized area scope

**Priority:** P1
**Independent test:** Fetch `GET /api/management/maintenance` as `maintenance`, `system_admin`, and `area_admin`; verify `needsServicing` flags, open request counts, sort order, and area scoping
**Acceptance scenarios:** see ### US-8.5 under Acceptance Criteria

### US-8.6: Manage Service Requests, Notes, and Vehicle Status
**As a** signed-in maintenance user, area admin, or system admin
**I want to** save notes on open service requests, close or reopen requests (optionally updating vehicle status and logging service), and update vehicle statuses
**So that** repair progress is documented, vehicles are returned to service cleanly, and area admins stay restricted to their assigned area

**Priority:** P1
**Independent test:** Save notes on an open service request, close it with a vehicle status update and service log via `PATCH /api/management/service-requests/:id`, update vehicle status via `PATCH /api/vehicle/vehicles/:vehicleId/status`, and confirm `403` for out-of-area `area_admin` mutations
**Acceptance scenarios:** see ### US-8.6 under Acceptance Criteria

### US-8.7: Log Service with Post-Service Status Follow-Up
**As a** signed-in maintenance user, area admin, or system admin
**I want to** log service directly in the Maintenance tab and be prompted to update status or close open requests only when the vehicle needs servicing
**So that** repaired vehicles can be marked available right away without interrupting routine service logging on healthy vehicles

**Priority:** P2
**Independent test:** Log service on an `in_repair` vehicle with an open request and verify the `Service Logged` dialog appears; log routine service on an `available` vehicle with no open requests and verify no popup interrupts
**Acceptance scenarios:** see ### US-8.7 under Acceptance Criteria

---

## Requirements

### Functional Requirements

- **FR-001**: The application MUST provide a protected route named `management` at `/management` (with legacy `/admin` redirecting to `/management`), accessible to `system_admin` (including legacy `admin`), `area_admin`, and `maintenance`. Unauthenticated visitors MUST redirect to `/login`; authenticated `requestor` users MUST redirect to their home route (`/reservations`).
- **FR-002**: `homeRouteForUser` MUST route signed-in `system_admin`, legacy `admin`, `area_admin`, and `maintenance` users to `/management` when visiting `/` or `/login` or completing Google sign-in.
- **FR-003**: `MenuBar` MUST display **Management** for `admin`, `system_admin`, `area_admin`, and `maintenance` using the single existing `MenuBar`. **Management** MUST NOT be visible to `requestor` or signed-out visitors.
- **FR-004**: `/management` MUST support `?tab=` query synchronization (`pending`, `calendar`, `maintenance`). Administrators (`system_admin` and `area_admin`) see **Pending Approvals** (default), **Weekly Calendar**, and **Maintenance** tabs. `maintenance` users see only the **Maintenance** tab and MUST NOT call admin schedule endpoints.
- **FR-005**: `GET /vehicle-t4/admin/schedule` and `GET /api/management/schedule` (`authenticate` + `requireAnyAdmin`) MUST refresh reservation statuses, scope results to `areaName === req.user.areaName` for `area_admin` (all areas for `system_admin`), and return `{ vehicles, schedules, pendingReservations, calendarReservations }`.
- **FR-006**: `pendingReservations` MUST contain `pending` reservations ordered soonest to latest (`start ASC`, `id ASC`). `calendarReservations` MUST contain `pending`, `approved`, `in_progress`, and `completed` reservations ordered soonest to latest (`start ASC`, `id ASC`), excluding `denied` and `cancelled`. Calling the schedule endpoint as `requestor` or `maintenance` MUST return `403` `{ "message": "Admin role required." }`; unauthenticated calls MUST return `401`.
- **FR-007**: The **Pending Approvals** tab MUST display pending reservations soonest to latest with filters for search text, **Area** (`system_admin` only), **Vehicle**, and **From** / **To** start dates (no Category filter). Cards MUST flag assigned vehicles that are `in_repair`, `out_of_service`, or have open service requests, keep **Reason / Purpose** and **Notes** in a clickable detail dialog, and provide **Approve**, **Deny** (requiring a non-blank denial reason), and **Reassign Vehicles** actions.
- **FR-008**: **Reassign Vehicles** dialogs in **Pending Approvals** and **Weekly Calendar** MUST exclude vehicles with status `in_repair` or `out_of_service` and vehicles with overlapping `pending`, `approved`, or `in_progress` reservations (via client filtering and `GET /vehicleScheduling/reservations/options`), saving changes via `PUT /vehicleScheduling/reservations/:id/vehicles`.
- **FR-009**: The **Weekly Calendar** tab MUST render a 7-day Sunday–Saturday grid for `pending`, `approved`, `in_progress`, and `completed` reservations with **Previous week**, **Today**, and **Next week** navigation, status filter chips (**All**, **Pending**, **Approved**, **In Progress**, **Completed** with week counts), search, **Area** filter (`system_admin` only), and clickable event cards opening a detail dialog with quick **Approve**, **Deny**, and **Reassign** actions where applicable. Area admin calendar cards MUST omit the redundant area name.
- **FR-010**: `GET /api/management/maintenance` (`authenticate` + `requireFleetAccess`) MUST return `{ vehicles }` scoped to `areaAssigned === req.user.areaName` for `area_admin` and all vehicles for `maintenance` and `system_admin`, returning `403` for `requestor`. Each vehicle MUST include `serviceRequests`, `serviceLogs`, `mileageLogs`, `openServiceRequestCount`, and `needsServicing` (`openServiceRequestCount > 0` or `status` in `in_repair` / `out_of_service`), sorted with `needsServicing` first, then `openServiceRequestCount DESC`, then `make ASC`, `model ASC`, `id ASC`.
- **FR-011**: `PATCH /api/management/service-requests/:id` (`authenticate` + `requireFleetAccess`) MUST validate `id` (`404` `{ "message": "Service request not found." }` if invalid/missing), enforce `canAccessArea` for `area_admin` (`403` `{ "message": "You do not have access to this area." }` for other areas), and atomically update optional `status` (`open` | `closed`, recording `closedAt` and `closedById` when closed or clearing them when reopened), `notes` (string up to 2000 chars or `null`), `vehicleStatus`, and `serviceLog` (validated via Feature 2 service log rules).
- **FR-012**: `PATCH /api/vehicle/vehicles/:vehicleId/status` (`authenticate` + `requireFleetAccess`) MUST validate vehicle existence (`404`), enforce `canAccessArea` for `area_admin` (`403`), and update `status` to one of `available`, `checked_out`, `in_repair`, or `out_of_service` (`400` otherwise).
- **FR-013**: The **Maintenance** tab MUST provide scope filter chips (**Needs Servicing**, **In Repair / Out of Service**, **All Vehicles**), an **Area** filter (hidden for `area_admin`), search, a selectable vehicle list, **Vehicle status** updates, active/closed service request notes/close/reopen controls, and an inline **Log Service** form that opens a **Service Logged** follow-up dialog only when the vehicle had a non-`available` status or open service requests.

---

## Assumptions

- Feature 1 authentication, session tokens, and roles (`requestor`, `system_admin`, `area_admin`, `maintenance`, legacy `admin`) are in place per [ADR-0001](../docs/adr/0001-system-and-area-admins.md).
- Feature 2 vehicles, `status`, `mileage_logs`, and `service_logs` exist and provide catalog metadata and service log validation.
- Feature 5 areas and `users.areaId` provide area names and area admin assignments.
- Feature 6 owns `reservations`, `reservation_vehicles`, reservation status lifecycle (`pending`, `approved`, `in_progress`, `completed`, `denied`, `cancelled`), `POST /approve`, `POST /deny`, `PUT /vehicles`, `GET /options`, and requestor submission of `service_requests` (`POST /vehicleScheduling/reservations/:id/service-requests`).
- Feature 7 handles email notifications when Feature 6 approve/deny endpoints are invoked from the Management tabs.

## Edge Cases

- Unauthenticated call to `/api/management/*`, `/vehicle-t4/admin/schedule`, or `/api/vehicle/vehicles/:vehicleId/status` → `401` with Feature 1 unauthorized message; navigating to `/management` or `/admin` without a session redirects to `/login`.
- `requestor` navigating to `/management` redirects to `/reservations`; calling `/api/management/*`, `/vehicle-t4/admin/schedule`, or `PATCH /api/vehicle/vehicles/:vehicleId/status` returns `403`.
- `maintenance` calling `/vehicle-t4/admin/schedule` or `/api/management/schedule` returns `403`; opening `/management?tab=pending` or `/management?tab=calendar` as `maintenance` normalizes to `maintenance` and does not request the schedule API.
- `area_admin` attempting `PATCH /api/management/service-requests/:id` or `PATCH /api/vehicle/vehicles/:vehicleId/status` for a vehicle in another area → `403` `{ "message": "You do not have access to this area." }`.
- Invalid service request `id` (`<= 0`, non-integer, or missing) → `404` `{ "message": "Service request not found." }`.
- Invalid `status` (`not in ["open", "closed"]`), `notes` over 2000 chars or non-string, invalid `vehicleStatus`, or invalid `serviceLog` → `400` with validation error message.
- Denying a reservation with a blank reason from Pending Approvals or Weekly Calendar → client validation blocks submission and displays `"A denial reason is required."`.
- Reassigning with zero vehicles selected → client validation shows `"Select at least one vehicle."`.
- Logging routine service on an `available` vehicle with zero open service requests → saves the service log and refreshes without interrupting with the `Service Logged` status dialog.

## Success Criteria

- **SC-001**: Every Gherkin scenario in this feature maps to at least one automated test in the Test Coverage Map.
- **SC-002**: `system_admin` and `area_admin` can view scoped pending approvals (soonest to latest), approve/deny/reassign vehicles, and inspect the weekly Sunday–Saturday schedule calendar.
- **SC-003**: `maintenance`, `area_admin`, and `system_admin` can view scoped vehicle servicing lists, save notes, close/reopen service requests, update vehicle statuses, and log services.
- **SC-004**: Role and area boundaries are enforced on routes, `MenuBar`, and all management/status endpoints (`401`/`403`).
- **SC-005**: `npm test` passes across backend and frontend suites.

---

## Data Ownership & Isolation

Management aggregates shared fleet vehicles, area-scoped reservations, and service requests submitted against reservations.

| Rule | Requirement |
|------|-------------|
| **Schedule read scope** | `GET /vehicle-t4/admin/schedule` and `GET /api/management/schedule` require `requireAnyAdmin`. `system_admin` sees all areas; `area_admin` sees only `areaName === req.user.areaName`. `maintenance` and `requestor` receive `403` |
| **Maintenance read scope** | `GET /api/management/maintenance` requires `requireFleetAccess`. `system_admin` and `maintenance` see all vehicles; `area_admin` sees only `areaAssigned === req.user.areaName`. `requestor` receives `403` |
| **Maintenance write scope** | `PATCH /api/management/service-requests/:id` and `PATCH /api/vehicle/vehicles/:vehicleId/status` allow `system_admin` and `maintenance` on any vehicle, and `area_admin` only when `canAccessArea(req.user, vehicle.areaAssigned)` (`403` otherwise) |
| **Reservation action scope** | Approve, deny, and reassign actions delegate to Feature 6 endpoints, which enforce `system_admin` or area-matched `area_admin` (`403` otherwise) |
| **UI scope** | `MenuBar` **Management** and `/management` render for `system_admin`, legacy `admin`, `area_admin`, and `maintenance` only. Only admins see **Pending Approvals** and **Weekly Calendar**; `maintenance` sees only **Maintenance** |

---

## Key Entities

- **Management Schedule**: Admin-only aggregated view of fleet vehicles, logs, pending approvals, and weekly calendar reservations.
- **Service Request**: A vehicle issue reported against an approved, in-progress, or completed reservation that tracks open/closed resolution state, maintenance notes, and closing user/timestamp.
- **Vehicle Maintenance Overview**: A fleet vehicle enriched with its open/closed service requests, servicing priority flag, service logs, and mileage logs.

---

## API Requirements

Management routes are mounted under `/api/management`, `/api/admin`, `/vehicle-t4/management`, `/vehicle-t4/admin`, `/vehicleScheduling/management`, and `/vehicleScheduling/admin`. Vehicle status updates are mounted under `/api/vehicle` (and `/vehicle-t4/vehicle`). All routes require `authenticate`. Flat JSON responses; errors `{ "message": "..." }`.

| Method | Endpoint | Auth | Purpose |
|--------|----------|------|---------|
| `GET` | `/api/management/schedule` (and `/vehicle-t4/admin/schedule`) | `system_admin`, `area_admin`, legacy `admin` | Retrieve scoped vehicles, logs, soonest-to-latest `pendingReservations`, and `calendarReservations` |
| `GET` | `/api/management/maintenance` | `system_admin`, `area_admin`, `maintenance` | List vehicles with `serviceRequests`, `serviceLogs`, `mileageLogs`, `openServiceRequestCount`, and `needsServicing` |
| `PATCH` | `/api/management/service-requests/:id` | `system_admin`, `area_admin`, `maintenance` | Update `notes`, `status` (`open` \| `closed`), optional `vehicleStatus`, and optional `serviceLog` |
| `PATCH` | `/api/vehicle/vehicles/:vehicleId/status` | `system_admin`, `area_admin`, `maintenance` | Update vehicle `status` (`available`, `checked_out`, `in_repair`, `out_of_service`) |

*(Reservation approve, deny, options, and vehicle reassignment actions reuse Feature 6 endpoints under `/vehicleScheduling/reservations/*` / `/api/reservations/*`; service logging reuses Feature 2 `POST /api/vehicle/vehicles/:vehicleId/service-logs`.)*

### Management Schedule — `GET /api/management/schedule` / `GET /vehicle-t4/admin/schedule`

- **Success (`200`):**
  ```json
  {
    "vehicles": [],
    "schedules": [
      {
        "vehicleId": 1,
        "vehicle": {},
        "mileageLogs": [],
        "serviceLogs": []
      }
    ],
    "pendingReservations": [],
    "calendarReservations": []
  }
  ```
- **Errors:**
  - Unauthenticated: `401` `{ "message": "Unauthorized! No token provided." }` or `{ "message": "Unauthorized! Invalid or expired token." }`
  - `requestor` or `maintenance`: `403` `{ "message": "Admin role required." }`

### Maintenance Overview — `GET /api/management/maintenance`

- **Success (`200`):** `{ "vehicles": [ ... ] }`, where each vehicle contains catalog fields plus `openServiceRequestCount`, `needsServicing`, `serviceRequests` (each with `requestor` and `closedBy` user summaries), `serviceLogs`, and `mileageLogs`.
- **Errors:**
  - Unauthenticated: `401`
  - `requestor`: `403` `{ "message": "Admin role required." }`

### Update Service Request — `PATCH /api/management/service-requests/:id`

- **Request body (all fields optional):**
  ```json
  {
    "status": "closed",
    "notes": "Replaced O2 sensor and cleared codes.",
    "vehicleStatus": "available",
    "serviceLog": {
      "entryDate": "2026-11-06",
      "servicePerformed": "O2 Sensor Replacement",
      "comments": "Cleared check engine light."
    }
  }
  ```
- **Success (`200`):** Updated service request JSON (`id`, `reservationId`, `vehicleId`, `requestorId`, `request`, `details`, `status`, `notes`, `createdAt`, `closedAt`, `closedById`, `requestor`, `closedBy`) plus `vehicle: { id, status, areaAssigned }`.
- **Errors:**
  - `400`: `{ "message": "Service request status must be open or closed." }`, `{ "message": "Notes must be text." }`, `{ "message": "Notes must be 2000 characters or fewer." }`, `{ "message": "Invalid vehicle status." }`, or Feature 2 `serviceLog` validation message.
  - `403`: `{ "message": "Admin role required." }` (`requestor`) or `{ "message": "You do not have access to this area." }` (`area_admin` outside their area).
  - `404`: `{ "message": "Service request not found." }`.

### Update Vehicle Status — `PATCH /api/vehicle/vehicles/:vehicleId/status`

- **Request body:** `{ "status": "in_repair" }`
- **Success (`200`):** Updated vehicle JSON.
- **Errors:**
  - `400`: `{ "message": "Status must be available, checked_out, in_repair, or out_of_service." }`
  - `403`: `{ "message": "Admin role required." }` (`requestor`) or `{ "message": "You do not have access to this area." }` (`area_admin` outside their area).
  - `404`: `{ "message": "Vehicle with id=<vehicleId> not found." }`.

---

## Screen Requirements

### [View: Management] — route `/management` (and `/admin` redirect), route name `management`

- **Heading:** **Management** with a **Refresh** (`oc-cta`) button.
- **Tabs (`?tab=` query synced):**
  - **Pending Approvals** (`pending`, admins only, default for admins; shows pending count chip when > 0).
  - **Weekly Calendar** (`calendar`, admins only).
  - **Maintenance** (`maintenance`, `system_admin`, `area_admin`, and `maintenance`; sole tab for `maintenance`; shows `needsServicing` count chip when > 0).
- **Pending Approvals tab (`PendingReservationsTab.vue`):**
  - Filter card: Search field (`Search destination, vehicle, requestor, driver...`), **Area** select (`system_admin` only), **Vehicle** select, **From** and **To** date inputs, count summary (`Showing N pending reservation(s) (soonest to latest)`), and **Clear filters** button.
  - Empty states: `"No pending reservations require approval."` / `"No pending reservations match your filters."`.
  - Clickable reservation cards ordered soonest to latest showing `#id · destinationName`, **Pending** and area chips, date/time range, urgency chip (**Past start** / **Today** / **Tomorrow**), vehicle chips (with health color, `· In Repair` / `· Out of Service` suffix, and `"… — consider reassigning before approving."` warning), Requestor, Driver (normalized `First Last`), Passengers, footer badges (**Reason included**, **Notes included**, **View full details**), and inline **Approve**, **Deny**, and **Reassign Vehicles** buttons.
  - **Detail Dialog:** Schedule + duration, Requestor + email, Driver + email, Passengers + assigned seat capacity warning, Assigned Vehicle(s) with seat count and health status, **Reason / Purpose** (`"No reason provided."`), **Notes** (`"No additional notes."`), and **Approve**, **Deny**, **Reassign Vehicles**, **Close** actions.
  - **Deny Dialog:** **Denial reason** textarea (required), **Cancel**, **Confirm Deny**.
  - **Reassign Vehicles Dialog:** Multi-select **Assigned vehicles** (`"No available vehicles for this reservation."` when empty), **Cancel**, **Save Vehicles**.
- **Weekly Calendar tab (`WeeklyCalendarTab.vue`):**
  - Navigation bar: **Previous week** (`aria-label="Previous week"`), **Today**, **Next week** (`aria-label="Next week"`), week range label, status filter chips (**All**, **Pending**, **Approved**, **In Progress**, **Completed** with week counts), search field, and **Area** select (`system_admin` only).
  - 7-day Sunday–Saturday grid; today highlighted; empty day shows `"No trips"`; filtered empty week shows `"No trips match your filters for this week."` with **Clear filters**.
  - Event cards show time range (`Starts …` / `Ends …` / `All day`), vehicle name, destination name, status indicator, and area name (omitted for `area_admin` and when `areaFilter` is active).
  - **Event Detail Dialog:** Shows full reservation details and contextual **Approve**, **Deny** (**Denial reason** + **Confirm Deny**), **Reassign** (**Assigned vehicles** + **Save Vehicles**), and **Close** actions.
- **Maintenance tab (`MaintenanceTab.vue`):**
  - Filter bar: **Needs Servicing**, **In Repair / Out of Service**, **All Vehicles** chips with counts, **Area** select (hidden for `area_admin`), and search field.
  - Master-detail layout: left vehicle list sorted by servicing priority (auto-selects first match; empty state `"No vehicles match this maintenance filter."` with **Show All Vehicles**); right detail panel with **Vehicle status** select + **Update Status**, **Active Service Requests** cards (**Maintenance notes**, **Save Notes**, **Close Request**), **Closed Service Requests** accordion (**Reopen**), inline **Log Service** form (**Service date**, **Service performed**, **Service comments (optional)**, **Log Service**), and service log history table.
  - **Close Service Request Dialog:** **Resolution notes**, **Update vehicle status** select (with remaining open request hint), **Also record a service log entry** checkbox + fields, **Cancel**, **Confirm Close**.
  - **Service Logged Dialog:** Opens after inline **Log Service** only when the vehicle had a non-`available` status or open service requests; lets the user pick **Vehicle status**, check open service requests to close, and click **Keep as {status}** or **Mark Available** / **Save Changes** / **Done**.
- **App Chrome:** `MenuBar` displays **Management** for `admin`, `system_admin`, `area_admin`, and `maintenance`, and hides it for `requestor` and signed-out users.

---

## Data Model Requirements

Feature 8 reads `users`, `areas`, `vehicles`, `reservations`, `reservation_vehicles`, `mileage_logs`, and `service_logs` from Features 1, 2, 5, and 6, and manages `service_requests` resolution/notes fields and `vehicles.status` updates.

### `service_requests` table

| Field | Type | Rules |
|-------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `reservationId` | INTEGER FK | Required, references `reservations.id` |
| `vehicleId` | INTEGER FK | Required, references `vehicles.id` |
| `requestorId` | INTEGER FK | Required, references `users.id` |
| `request` | STRING(120) | Required. Summary of issue |
| `details` | TEXT | Optional additional details |
| `status` | STRING(20) | Required. `open` or `closed`. Default `open` |
| `notes` | TEXT | Optional maintenance/admin notes (`null` when blank) |
| `createdAt` | DATE | Managed by Sequelize (`updatedAt: false`) |
| `closedAt` | DATE | Nullable timestamp populated when closed, cleared when reopened |
| `closedById` | INTEGER FK | Nullable, references `users.id`. Populated when closed, cleared when reopened |

### Associations

| From | To | Relationship | On delete |
|------|----|--------------|-----------|
| `reservations` | `service_requests` | one-to-many (`service_requests.reservationId`) | CASCADE |
| `vehicles` | `service_requests` | one-to-many (`service_requests.vehicleId`) | CASCADE |
| `users` | `service_requests` | one-to-many (`service_requests.requestorId`) | CASCADE |
| `users` | `service_requests` | one-to-many (`service_requests.closedById`) | SET NULL / optional |

---

## Acceptance Criteria (Gherkin)

### US-8.1 — Role-Based Management Access & Navigation

#### Scenario: System admin sees Management nav item in MenuBar
* **Given** I am signed in as a user with role `system_admin` (or legacy `admin`)
* **When** I view the `MenuBar`
* **Then** the **Management** navigation item is displayed

#### Scenario: Area admin sees Management nav item in MenuBar
* **Given** I am signed in as a user with role `area_admin`
* **When** I view the `MenuBar`
* **Then** the **Management** navigation item is displayed

#### Scenario: Maintenance sees Management nav item in MenuBar
* **Given** I am signed in as a user with role `maintenance`
* **When** I view the `MenuBar`
* **Then** the **Management** navigation item is displayed

#### Scenario: Requestor does not see Management nav item in MenuBar
* **Given** I am signed in as a user with role `requestor`
* **When** I view the `MenuBar`
* **Then** the **Management** navigation item is **not** displayed

#### Scenario: Signed-in system admin, area admin, and maintenance land on management from / and /login
* **Given** I am signed in as a `system_admin`, legacy `admin`, `area_admin`, or `maintenance` user
* **When** I navigate to `/` or `/login`
* **Then** I land on the `management` route (`/management`)

#### Scenario: Maintenance can access the management page
* **Given** I am signed in as a user with role `maintenance`
* **When** I navigate to `/management`
* **Then** I remain on the `management` route (`/management`)

#### Scenario: Area admin can access the management page and /admin redirects
* **Given** I am signed in as an `area_admin` for `Athletics`
* **When** I navigate to `/admin`
* **Then** I am redirected to `/management` (route name `management`)

#### Scenario: Requestor is blocked from the management page
* **Given** I am signed in as a user with role `requestor`
* **When** I attempt to navigate to `/management`
* **Then** I am redirected away from `/management` to `reservations`

#### Scenario: Requestor is blocked from the admin schedule endpoint
* **Given** I am signed in as a user with role `requestor`
* **When** I request `GET /vehicle-t4/admin/schedule`
* **Then** the API returns `403`

#### Scenario: Maintenance is blocked from the admin schedule endpoint
* **Given** I am signed in as a user with role `maintenance`
* **When** I request `GET /vehicle-t4/admin/schedule`
* **Then** the API returns `403`

#### Scenario: Requestor is blocked from maintenance endpoints
* **Given** I am signed in as a user with role `requestor`
* **When** I request `GET /api/management/maintenance`
* **Then** the API returns `403`

#### Scenario: Unauthenticated user receives 401
* **Given** I provide no authorization bearer token
* **When** I request `GET /vehicle-t4/admin/schedule`
* **Then** the API returns `401`

---

### US-8.2 — View & Filter Pending Approvals

#### Scenario: System admin accesses management schedule with soonest-to-latest pending and calendar reservations
* **Given** I am signed in as a `system_admin` (or legacy `admin`)
* **And** reservations exist with statuses `pending`, `approved`, `in_progress`, `completed`, and `denied` across areas
* **When** I request `GET /vehicle-t4/admin/schedule`
* **Then** the API returns `200` with `schedules`, `pendingReservations` ordered soonest to latest, and `calendarReservations` containing `pending`, `approved`, `in_progress`, and `completed` only

#### Scenario: Area admin only receives pending and calendar reservations for their area
* **Given** I am signed in as an `area_admin` assigned to `Athletics`
* **And** pending reservations and vehicles exist in `Athletics` and `Support Central`
* **When** I request `GET /api/management/schedule`
* **Then** the API returns `200` containing only `Athletics` vehicles and `Athletics` reservations

#### Scenario: System admin sees Pending Approvals ordered soonest to latest, Weekly Calendar, and Maintenance tabs
* **Given** I am signed in as a `system_admin`
* **When** I open `/management`
* **Then** **Pending Approvals**, **Weekly Calendar**, and **Maintenance** tabs are shown
* **And** pending cards appear ordered soonest to latest without a Category filter

#### Scenario: Flags in-repair vehicles on Pending Approvals, supports ?tab= query, and refreshes data
* **Given** I am signed in as a `system_admin` on `/management?tab=pending`
* **And** a pending reservation uses an `in_repair` vehicle with open service requests
* **When** I view Pending Approvals, click **Refresh**, and switch to **Maintenance**
* **Then** the vehicle chip indicates `In Repair` with a reassignment warning, **Refresh** reloads schedule and maintenance data, and the URL updates to `?tab=maintenance`

#### Scenario: Shows reason and notes inside a detail dialog when clicking a pending reservation card
* **Given** I am signed in as a `system_admin` on `/management?tab=pending`
* **And** a pending reservation includes a `purpose` and `notes`
* **When** I inspect the pending card and then click it
* **Then** the card displays indicator chips rather than dumping reason/notes inline, and clicking the card opens the full detail dialog showing **Reason / Purpose**, **Notes**, contact emails, duration, and seat capacity

---

### US-8.3 — Approve, Deny, and Reassign Pending Reservations

#### Scenario: Reassign dialogs omit in_repair, out_of_service, and overlapping-reservation vehicles
* **Given** I am signed in as a `system_admin` on `/management?tab=pending`
* **And** fleet vehicles include `in_repair`, `out_of_service`, conflicting-window, and available vehicles
* **When** I open **Reassign Vehicles** from Pending Approvals or **Reassign** from the Weekly Calendar dialog
* **Then** only bookable, non-conflicting vehicles appear in the selection choices

---

### US-8.4 — Weekly Reservation Schedule Calendar

#### Scenario: Area admin weekly calendar omits redundant area name on cards
* **Given** I am signed in as an `area_admin` for `Athletics`
* **And** the weekly calendar has a reservation in `Athletics` for the current week
* **When** I open the **Weekly Calendar** tab
* **Then** the event card displays the time, vehicle, destination, and status without repeating the area name

---

### US-8.5 — View Maintenance Overview & Filter Vehicles

#### Scenario: Maintenance user and system admin see all vehicles and servicing flags across areas
* **Given** vehicles exist across `Athletics`, `Support Central`, and `Maintenance`, some with open service requests or `in_repair` status
* **When** a `maintenance` user or `system_admin` requests `GET /api/management/maintenance`
* **Then** the API returns `200` with all vehicles across areas and accurate `needsServicing` and `openServiceRequestCount` values

#### Scenario: Area admin only sees vehicles assigned to their area
* **Given** I am signed in as an `area_admin` assigned to `Athletics`
* **And** vehicles exist in `Athletics` and `Support Central`
* **When** I request `GET /api/management/maintenance`
* **Then** the API returns `200` containing only `Athletics` vehicles

---

### US-8.6 — Manage Service Requests, Notes, and Vehicle Status

#### Scenario: Maintenance can add notes, close a request, update vehicle status, and log service
* **Given** I am signed in as a `maintenance` user and an open service request exists for an `in_repair` vehicle
* **When** I send `PATCH /api/management/service-requests/:id` to save notes and then close the request with `vehicleStatus: "available"` and a `serviceLog` entry
* **Then** the API returns `200` with `status: "closed"`, `closedAt`, `closedById`, updated `vehicle.status`, and a persisted `service_logs` row

#### Scenario: Area admin cannot modify service requests or vehicle status outside their area
* **Given** I am signed in as an `area_admin` assigned to `Athletics`
* **And** a vehicle and service request belong to `Support Central`
* **When** I send `PATCH /api/management/service-requests/:id` or `PATCH /api/vehicle/vehicles/:vehicleId/status`
* **Then** the API returns `403`

#### Scenario: Maintenance can update vehicle status via PATCH /api/vehicle/vehicles/:vehicleId/status
* **Given** I am signed in as a `maintenance` user
* **When** I send `PATCH /api/vehicle/vehicles/:vehicleId/status` with `{ "status": "in_repair" }`
* **Then** the API returns `200` with the vehicle status updated to `in_repair`

#### Scenario: Maintenance user only sees Maintenance tab and can add notes and close service requests
* **Given** I am signed in as a `maintenance` user
* **When** I open `/management`
* **Then** only the **Maintenance** tab is visible, no admin schedule API call is made, and I can save notes and update vehicle status

---

### US-8.7 — Log Service with Post-Service Status Follow-Up

#### Scenario: Prompts to update vehicle status after logging a service on a vehicle needing servicing
* **Given** I am signed in as a `maintenance` user on `/management` viewing an `in_repair` vehicle with an open service request
* **When** I log a service via the inline **Log Service** form
* **Then** the **Service Logged** dialog opens offering to mark the vehicle available and close resolved service requests

#### Scenario: Does not interrupt with status popup when logging routine service on an available vehicle
* **Given** I am signed in as a `maintenance` user on `/management` viewing an `available` vehicle with zero open service requests
* **When** I log a routine service via the inline **Log Service** form
* **Then** the service is logged without opening the **Service Logged** status dialog

---

## Test Coverage Map

Each scenario above maps to at least one automated test.

| Story | Scenario | Test file | Test name |
|-------|----------|-----------|-----------|
| US-8.1 | System admin sees Management nav item in MenuBar | `frontend/tests/MenuBar.test.js` | `System admin sees Management nav item in MenuBar` |
| US-8.1 | Area admin sees Management nav item in MenuBar | `frontend/tests/MenuBar.test.js` | `Area admin sees Management nav item in MenuBar` |
| US-8.1 | Maintenance sees Management nav item in MenuBar | `frontend/tests/MenuBar.test.js` | `Maintenance sees Management nav item in MenuBar` |
| US-8.1 | Requestor does not see Management nav item in MenuBar | `frontend/tests/MenuBar.test.js` | `Requestor does not see Management nav item in MenuBar` |
| US-8.1 | Signed-in system admin, area admin, and maintenance land on management from / and /login | `frontend/tests/router.test.js` | `Signed-in system admin, area admin, and maintenance land on management from / and /login` |
| US-8.1 | Maintenance can access the management page | `frontend/tests/router.test.js` | `Maintenance can access the management page` |
| US-8.1 | Area admin can access the management page and /admin redirects | `frontend/tests/router.test.js` | `Area admin can access the management page and /admin redirects` |
| US-8.1 | Requestor is blocked from the management page | `frontend/tests/router.test.js` | `Requestor is blocked from the management page` |
| US-8.1 | Requestor is blocked from the admin schedule endpoint | `backend/tests/admin.test.js` | `Requestor is blocked from the admin schedule endpoint` |
| US-8.1 | Maintenance is blocked from the admin schedule endpoint | `backend/tests/admin.test.js` | `Maintenance is blocked from the admin schedule endpoint` |
| US-8.1 | Requestor is blocked from maintenance endpoints | `backend/tests/management.test.js` | `Requestor is blocked from maintenance endpoints` |
| US-8.1 | Unauthenticated user receives 401 | `backend/tests/admin.test.js` | `Unauthenticated user receives 401` |
| US-8.2 | System admin accesses management schedule with soonest-to-latest pending and calendar reservations | `backend/tests/admin.test.js` | `System admin accesses management schedule with soonest-to-latest pending and calendar reservations` |
| US-8.2 | Area admin only receives pending and calendar reservations for their area | `backend/tests/admin.test.js` | `Area admin only receives pending and calendar reservations for their area` |
| US-8.2 | System admin sees Pending Approvals ordered soonest to latest, Weekly Calendar, and Maintenance tabs | `frontend/tests/Management.test.js` | `System admin sees Pending Approvals ordered soonest to latest, Weekly Calendar, and Maintenance tabs` |
| US-8.2 | Flags in-repair vehicles on Pending Approvals, supports ?tab= query, and refreshes data | `frontend/tests/Management.test.js` | `Flags in-repair vehicles on Pending Approvals, supports ?tab= query, and refreshes data` |
| US-8.2 | Shows reason and notes inside a detail dialog when clicking a pending reservation card | `frontend/tests/Management.test.js` | `Shows reason and notes inside a detail dialog when clicking a pending reservation card` |
| US-8.3 | Reassign dialogs omit in_repair, out_of_service, and overlapping-reservation vehicles | `frontend/tests/Management.test.js` | `Reassign dialogs omit in_repair, out_of_service, and overlapping-reservation vehicles` |
| US-8.4 | Area admin weekly calendar omits redundant area name on cards | `frontend/tests/Management.test.js` | `Area admin weekly calendar omits redundant area name on cards` |
| US-8.5 | Maintenance user and system admin see all vehicles and servicing flags across areas | `backend/tests/management.test.js` | `Maintenance user and system admin see all vehicles and servicing flags across areas` |
| US-8.5 | Area admin only sees vehicles assigned to their area | `backend/tests/management.test.js` | `Area admin only sees vehicles assigned to their area` |
| US-8.6 | Maintenance can add notes, close a request, update vehicle status, and log service | `backend/tests/management.test.js` | `Maintenance can add notes, close a request, update vehicle status, and log service` |
| US-8.6 | Area admin cannot modify service requests or vehicle status outside their area | `backend/tests/management.test.js` | `Area admin cannot modify service requests or vehicle status outside their area` |
| US-8.6 | Maintenance can update vehicle status via PATCH /api/vehicle/vehicles/:vehicleId/status | `backend/tests/management.test.js` | `Maintenance can update vehicle status via PATCH /api/vehicle/vehicles/:vehicleId/status` |
| US-8.6 | Maintenance user only sees Maintenance tab and can add notes and close service requests | `frontend/tests/Management.test.js` | `Maintenance user only sees Maintenance tab and can add notes and close service requests` |
| US-8.7 | Prompts to update vehicle status after logging a service on a vehicle needing servicing | `frontend/tests/Management.test.js` | `Prompts to update vehicle status after logging a service on a vehicle needing servicing` |
| US-8.7 | Does not interrupt with status popup when logging routine service on an available vehicle | `frontend/tests/Management.test.js` | `Does not interrupt with status popup when logging routine service on an available vehicle` |

---

## Agent implementation request

Copy when asking Cursor to implement this feature (`@` this file):

```text
Implement Feature 8 from @features/feature-8-admin-page.md on branch `feature-8-admin-page`.

Follow layer order in @features/framework.md (models → routes → backend tests → frontend → frontend tests).
Map every Gherkin scenario in the Test Coverage Map; run `npm test` before finishing.
If API routes, payloads, schema, or product rules changed per this spec, update @features/reference/api.md, @features/reference/data-model.md, and/or @features/reference/behavior.md in the same PR to match shipped code.
Complete Definition of Done and the merge checklist in @features/framework.md.
Do not implement behavior not in this spec.
```

**Reference updates for this feature:** `features/reference/api.md`, `features/reference/data-model.md`, `features/reference/behavior.md`

---

## Definition of Done

- [x] Backend and frontend implemented per this spec (**FR-001** through **FR-013** satisfied)
- [ ] **Success Criteria (SC-001** through **SC-005)** met
- [ ] All mapped tests pass (`npm test`)
- [x] Test Coverage Map complete
- [x] `features/reference/data-model.md` updated (`service_requests` added)
- [x] `features/reference/api.md` updated (management & vehicle status endpoints added)
- [x] `features/reference/behavior.md` updated (management screen & scoping rules added)

---

## Out of Scope

- Requestor reservation creation, cancellation, and service request submission ([Feature 6](feature-6-reservation-management.md))
- Reservation email delivery and email logs ([Feature 7](feature-7-email-management.md))
- Vehicle catalog CRUD ([Feature 2](feature-2-vehicle-management.md))
- Area catalog CRUD and area administrator assignment ([Feature 5](feature-5-area-management.md))
- AI Assistant chat and tool execution ([Feature 9](feature-9-ai-assistant.md))
