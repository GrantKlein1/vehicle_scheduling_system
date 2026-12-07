# Feature: User Management

**Feature ID:** 10
**Branch pattern:** `feature/10-user-management`
**Status:** Ready
**Created:** 2026-12-07
**Input:** A system admin needs a menu item and a screen to maintain who can use the system by changing a person's role and area.
**Depends on:** [Feature 1 — User Authentication & Session Management](./feature-1-user-auth.md), [Feature 5 — Area Management](./feature-5-area-management.md)
**Related:** [Feature 8 — Admin Page](./feature-8-admin-page.md), [ADR-0001](../docs/adr/0001-system-and-area-admins.md), [features/reference/api.md](./reference/api.md), [features/reference/behavior.md](./reference/behavior.md)

Feature 1 creates accounts at Google sign-in and keeps the stored role. Feature 5 can assign or remove an area admin from one area. This feature is the system-admin screen for every account: list people, change `role`, and set or clear `areaId`. It does not add columns to `users`.

---

## User Stories

### US-10.1: View system users
**As a** system admin
**I want to** see every account with its role and area
**So that** I know who can use the system before I change anyone

**Priority:** P1
**Independent test:** Sign in as a system admin, open **Users**, and see each person's name, email, role, and area
**Acceptance scenarios:** see ### US-10.1 under Acceptance Criteria

### US-10.2: Change a user's role and area
**As a** system admin
**I want to** set a person's role and, for an area admin, their area
**So that** I can grant or remove access without editing the database

**Priority:** P1
**Independent test:** Change a requestor to `maintenance`, and change another requestor to `area_admin` for an existing area
**Acceptance scenarios:** see ### US-10.2 under Acceptance Criteria

### US-10.3: Keep one system admin
**As the** application
**I want to** refuse a change that would leave no system admin
**So that** the system cannot be locked out of user maintenance

**Priority:** P1
**Independent test:** Demote the only system admin and receive `400`; demote one of two system admins and succeed
**Acceptance scenarios:** see ### US-10.3 under Acceptance Criteria

### US-10.4: Restrict user maintenance to system admins
**As the** application
**I want to** hide **Users** and reject the user API for every other role
**So that** only a system admin can see or change accounts

**Priority:** P1
**Independent test:** Call the user API and open `/users` as an area admin, requestor, maintenance user, and signed-out visitor
**Acceptance scenarios:** see ### US-10.4 under Acceptance Criteria

### US-10.5: Open Users from the menu
**As a** system admin
**I want** **Users** in `MenuBar` immediately after **Management**
**So that** I can reach user maintenance without losing the rest of the menu

**Priority:** P1
**Independent test:** Sign in as a system admin and see **Management**, **Users**, then **Vehicle**, **Destination**, **Driver**, **Area**, and **Reservation**
**Acceptance scenarios:** see ### US-10.5 under Acceptance Criteria

---

## Requirements

### Functional Requirements

- **FR-001:** `GET /api/user/users` and `PUT /api/user/users/:userId` MUST succeed only when `isSystemAdmin(req.user)` is true (`requireSystemAdmin`). A legacy stored `role` of `admin` passes. `area_admin`, `requestor`, and `maintenance` MUST receive HTTP `403` with `{ "message": "System admin role required." }`.
- **FR-002:** A request with no token MUST return HTTP `401` with `{ "message": "Unauthorized! No token provided." }`. An invalid or expired token MUST use the Feature 1 unauthorized response.
- **FR-003:** `GET /api/user/users` MUST return every user ordered by last name, first name, then email. Each item MUST include `id`, `fName`, `lName`, `email`, `role`, `areaId`, and `areaName`. `areaName` is the assigned area's name, or `null`. The response MUST NOT include `googleSub`.
- **FR-004:** `PUT /api/user/users/:userId` MUST accept `{ "role", "areaId" }` and MUST change only `role` and `areaId`. `fName`, `lName`, `email`, and `googleSub` MUST stay as stored. `role` MUST be `requestor`, `system_admin`, `area_admin`, or `maintenance`. Any other role, including a client-sent `admin`, MUST return HTTP `400` with `{ "message": "Role must be requestor, system_admin, area_admin, or maintenance." }`.
- **FR-005:** When `role` is `area_admin`, `areaId` MUST refer to an existing area. A missing, blank, non-integer, or non-positive `areaId` MUST return HTTP `400` with `{ "message": "An area admin must be assigned to an area." }`. An id that does not match an area MUST return HTTP `400` with `{ "message": "An area admin must be assigned to an existing area." }`.
- **FR-006:** When `role` is `requestor`, `system_admin`, or `maintenance`, the saved `areaId` MUST be `null`. An `areaId` in that body MUST be ignored.
- **FR-007:** A missing user, or a non-integer `:userId`, MUST return HTTP `404` with `{ "message": "User with id=<userId> not found." }`. The message MUST keep the raw path param.
- **FR-008:** A successful update MUST return HTTP `200` with `{ "message": "User was updated successfully.", "user": <same shape as the list> }`.
- **FR-009:** The last remaining system admin MUST NOT be given another role. A stored `system_admin` or legacy `admin` counts. The response MUST be HTTP `400` with `{ "message": "At least one system admin is required." }` and the row MUST stay unchanged. Demoting one system admin MUST succeed when at least one other system admin remains.
- **FR-010:** This feature MUST add **Users** to the existing `MenuBar`. It MUST NOT create a second menu bar. **Users** is shown only for `system_admin` and legacy `admin`. It is the item immediately after **Management**. The items after **Users** stay **Vehicle**, **Destination**, **Driver**, **Area**, **Reservation**. `area_admin`, `requestor`, `maintenance`, and a signed-out visitor MUST NOT see **Users**.
- **FR-011:** Route `/users` (name `users`) MUST require a session. No session redirects to `login`. A signed-in user who is not a system admin MUST be redirected to that role's home: `management` for an `area_admin` or `maintenance` user, and `reservations` for a `requestor`.
- **FR-012:** This feature MUST NOT create or delete user rows. New accounts remain the Feature 1 Google sign-in path. Feature 5's assign and remove area-admin actions remain available on the area screen.
- **FR-013:** When the signed-in system admin saves their own row, the browser session MUST store the returned `role`, `areaId`, and `areaName`. If that role is no longer `system_admin` or `admin`, the app MUST leave `/users` for that role's home (`management` or `reservations`).

---

## Assumptions

- Feature 1 sessions, roles (`requestor`, `system_admin`, `area_admin`, `maintenance`, and legacy `admin`), and `MenuBar` are already in place.
- Feature 5 `areas` rows exist so an area admin can be assigned to a real area. This feature does not create areas.
- Feature 8 places **Management** first in `MenuBar` for system admins, area admins, and maintenance. This feature inserts **Users** directly after that item for system admins only.
- A person's name and email still come from Google sign-in. This screen does not edit them.
- `users` already has `role` and `areaId`. The `beforeValidate` hook from the admin-type work still requires an existing area for `area_admin` and rejects an area on every other role.

## Edge Cases

- The user list is empty: the screen shows **No users yet.**
- Search text matches nobody: the list shows **No users match your search.** The selected person's detail can stay visible.
- The list request fails: the screen shows the API `message`, or **Failed to load users.** when the response has none.
- `role` is `area_admin` and the area select is empty: the screen shows **An area admin must be assigned to an area.** and does not call the API.
- **Cancel** closes the edit dialog and does not call the API.
- A stored legacy `admin` is offered in the edit dialog as **System Admin** (`system_admin`). Saving that choice rewrites the row to `system_admin` through the existing user hook.
- Updating the signed-in user to a non-admin role updates the session and sends them home, so the menu drops **Users** on the next view.
- An `area_admin`, `requestor`, or `maintenance` token on either user route: HTTP `403` with `"System admin role required."` The same visitor who opens `/users` is sent to that role's home. **Users** is not in their menu.
- A visitor with no session who opens `/users` is redirected to `login`. A user API call with no token is HTTP `401`.

## Success Criteria

- **SC-001:** Every Gherkin scenario in this feature has at least one automated test before merge.
- **SC-002:** A system admin can open **Users** from the menu, find a person, and change that person's role and area in one manual pass.
- **SC-003:** `npm test` passes for `backend/tests/users.test.js`, `frontend/tests/Users.test.js`, `frontend/tests/MenuBar.test.js`, and `frontend/tests/router.test.js`.
- **SC-004:** An area admin, requestor, maintenance user, and signed-out visitor cannot see **Users** or call the user API.

---

## Data Ownership & Isolation

User rows are a shared directory. Only a system admin may read the directory or change role and area. This feature does not treat a user row as private to that person.

| Rule | Requirement |
|------|-------------|
| **Read scope** | `GET /api/user/users` returns every user when the caller is a system admin |
| **Write scope** | `PUT /api/user/users/:userId` may change `role` and `areaId` on any user when the caller is a system admin |
| **Create scope** | No create. Google sign-in (Feature 1) creates accounts |
| **Delete scope** | No delete |
| **Other roles** | `area_admin`, `requestor`, and `maintenance` receive `403` `{ "message": "System admin role required." }` |
| **Missing row** | Unknown or non-integer `:userId` returns `404` |
| **Hidden fields** | `googleSub` is never returned. Name, email, and `googleSub` are not writable here |
| **UI scope** | **Users** and `/users` are limited to system admins, including a legacy `admin` session |
| **Last admin** | The update that would leave zero system admins is rejected and does not write |

---

## Key Entities

- **User**: an OC account already created by Google sign-in. This feature reads the account and changes its role and area assignment.
- **Area**: a campus area from Feature 5. An `area_admin` must reference one area. Every other role has no area.
- **Session**: the signed-in system admin's browser session. Saving that same person updates the stored role and area so the menu matches the new role.

---

## API Requirements

Mounted at `/api/user`. Both routes use `authenticate` and `requireSystemAdmin`.

| Method | Endpoint | Auth | Purpose |
|--------|----------|------|---------|
| `GET` | `/api/user/users` | System admin | List every user with role and area name |
| `PUT` | `/api/user/users/:userId` | System admin | Change one user's role and area |

**Update body:**

```json
{
  "role": "area_admin",
  "areaId": 5
}
```

**List item and update `user`:**

```json
{
  "id": 2,
  "fName": "Jane",
  "lName": "Doe",
  "email": "jdoe@eagles.oc.edu",
  "role": "requestor",
  "areaId": null,
  "areaName": null
}
```

**Update success (`200`):** `{ "message": "User was updated successfully.", "user": { "...list item..." } }`

**Errors:** `{ "message": "Human-readable explanation." }`

| Status | Message |
|--------|---------|
| `400` | `Role must be requestor, system_admin, area_admin, or maintenance.` |
| `400` | `An area admin must be assigned to an area.` |
| `400` | `An area admin must be assigned to an existing area.` |
| `400` | `At least one system admin is required.` |
| `401` | `Unauthorized! No token provided.` |
| `403` | `System admin role required.` |
| `404` | `User with id=<userId> not found.` |

A non-area-admin role is stored with `areaId` null and `areaName` null even when the body includes an area.

---

## Screen Requirements

### [View: Users] — route name `users`, path `/users`

- **Access:** system admin only, including legacy `admin`. No session redirects to `/login`. An `area_admin` or `maintenance` user is sent to `/management`. A `requestor` is sent to `/reservations`.
- Page title **Users**. Body: **Change a person's role and area. Accounts are created when someone signs in with an OC Google account.**
- No **Add** button and no delete control.
- A failed load shows `<v-alert type="error">` with the API message, or **Failed to load users.**
- An empty list shows **No users yet.**
- When the list has people, the first person is selected. The left pane has a search field labeled **Search users** (`placeholder` **Search users**) and a count of `{n} users`. Each row shows the person's name, email, and a role chip: **Requestor**, **System Admin**, **Area Admin**, or **Maintenance**. A legacy `admin` chip reads **System Admin**.
- Search matches name, email, role label, and area name, case-insensitive. No matches show **No users match your search.**
- The detail pane shows the selected name, email, role label (**System Admin**, **Area Admin · {area}**, **Maintenance**, or **Requestor**), and **Area** (`areaName`, or **None**). The edit control is an icon button with `aria-label` **Edit user**.

### [Dialog: Edit user]

- Title **Edit user**.
- **Role** select: **Requestor** (`requestor`), **System Admin** (`system_admin`), **Area Admin** (`area_admin`), **Maintenance** (`maintenance`). A stored `admin` opens as **System Admin**.
- **Area** select is shown only when the role is **Area Admin**. Its options are the Feature 5 areas (`name` as the label, `id` as the value).
- Leaving **Area** empty shows **An area admin must be assigned to an area.** and does not call `PUT`.
- **Cancel** closes the dialog and does not call the API.
- **Save** sends `{ "role", "areaId" }`. `areaId` is the selected area for an area admin and `null` otherwise.
- Success closes the dialog, refreshes the list, keeps the saved person selected, and shows the snackbar **User was updated successfully.**
- An API error shows the response `message` in an error snackbar and leaves the dialog open.
- Saving the signed-in user writes `role`, `areaId`, and `areaName` into the session. A role other than `system_admin` or `admin` navigates to that role's home.

### App chrome

- Add **Users** to the existing `MenuBar`. Do not add a second bar.
- Order for a system admin: **Management**, **Users**, **Vehicle**, **Destination**, **Driver**, **Area**, **Reservation**.
- **Users** is hidden for `area_admin`, `requestor`, `maintenance`, and a signed-out visitor. Those roles keep the items they already had, with **Management** still first where Feature 8 shows it.

---

## Data Model Requirements

No new table and no new column. This feature reads and updates the Feature 1 `users` row.

| Field | Rule for this feature |
|-------|------------------------|
| `role` | Writable. Allowed values: `requestor`, `system_admin`, `area_admin`, `maintenance` |
| `areaId` | Writable. Required existing area when `role` is `area_admin`. `null` for every other role |
| `fName`, `lName`, `email`, `googleSub` | Not writable. `googleSub` is not returned |

`areaName` in API responses is the related `areas.name`. It is not a `users` column.

The existing `users` `beforeValidate` hook still applies: legacy `admin` is rewritten to `system_admin` with `areaId` null, an area admin must reference an existing area, and any other role with an `areaId` is rejected.

---

## Acceptance Criteria (Gherkin)

Shared baseline: system admin `admin@eagles.oc.edu` with role `system_admin`; area `Athletics`; requestor Jane Doe `jdoe@eagles.oc.edu`.

### US-10.1 — View system users

#### Scenario: System admin lists users with area names
* **Given** a system admin is signed in
* **And** Casey Coach is an `area_admin` for `Athletics`
* **When** the system admin requests `GET /api/user/users`
* **Then** the response status is `200`
* **And** Casey Coach is in the array with `role` `area_admin`, `areaId` for `Athletics`, and `areaName` `Athletics`
* **And** the item does not include `googleSub`

#### Scenario: Lists signed-in accounts with role and area
* **Given** the user list contains Ada Admin and Jane Doe
* **When** a system admin opens `/users`
* **Then** the page shows **Ada Admin**, **Jane Doe**, `jdoe@eagles.oc.edu`, and **Requestor**

#### Scenario: Search filters the user list
* **Given** the user list contains Ada Admin and Jane Doe
* **When** the system admin searches for `jane`
* **Then** the list shows **Jane Doe**
* **And** the list does not show **Ada Admin**

#### Scenario: Empty catalog displays empty state
* **Given** the user list is empty
* **When** a system admin opens `/users`
* **Then** the page shows **No users yet.**

### US-10.2 — Change a user's role and area

#### Scenario: System admin changes a requestor to maintenance and clears any area
* **Given** Jane Doe is a `requestor`
* **When** the system admin sends `PUT /api/user/users/{janeId}` with `role` `maintenance` and an `areaId`
* **Then** the response status is `200` with `{ "message": "User was updated successfully." }`
* **And** Jane Doe's `role` is `maintenance`, `areaId` is `null`, and `areaName` is `null`

#### Scenario: System admin assigns an area admin
* **Given** a requestor exists and `Athletics` exists
* **When** the system admin sends `role` `area_admin` and the `Athletics` `areaId`
* **Then** the response status is `200`
* **And** that user's `role` is `area_admin`, `areaId` is `Athletics`, and `areaName` is `Athletics`

#### Scenario: Saving an area admin assignment updates the user
* **Given** Jane Doe is selected on `/users`
* **When** the system admin opens **Edit user**, chooses **Area Admin** and `Athletics`, and presses **Save**
* **Then** the client sends `PUT` with `{ "role": "area_admin", "areaId": 5 }`
* **And** the page shows **User was updated successfully.**

#### Scenario: Area admin role without an area returns 400
* **Given** a requestor exists
* **When** the system admin sends `role` `area_admin` without an `areaId`
* **Then** the response status is `400` with `{ "message": "An area admin must be assigned to an area." }`

#### Scenario: Area admin without an area does not call the API
* **Given** the edit dialog is open
* **When** the system admin chooses **Area Admin**, leaves **Area** empty, and presses **Save**
* **Then** no update request is sent
* **And** the dialog shows **An area admin must be assigned to an area.**

#### Scenario: Unknown area returns 400
* **Given** a requestor exists
* **When** the system admin sends `role` `area_admin` and `areaId` `9999`
* **Then** the response status is `400` with `{ "message": "An area admin must be assigned to an existing area." }`

#### Scenario: Invalid role returns 400
* **When** the system admin sends `role` `owner`
* **Then** the response status is `400` with `{ "message": "Role must be requestor, system_admin, area_admin, or maintenance." }`

#### Scenario: Missing user returns 404
* **When** the system admin sends `PUT /api/user/users/9999` with `role` `requestor`
* **Then** the response status is `404` with `{ "message": "User with id=9999 not found." }`

#### Scenario: Cancel leaves the user unchanged
* **Given** the edit dialog is open and the role was changed in the form
* **When** the system admin presses **Cancel**
* **Then** no update request is sent
* **And** the dialog closes

### US-10.3 — Keep one system admin

#### Scenario: Refuses to remove the last system admin
* **Given** only one system admin exists
* **When** that system admin is changed to `requestor`
* **Then** the response status is `400` with `{ "message": "At least one system admin is required." }`
* **And** the stored `role` is still `system_admin`

#### Scenario: Allows demoting a system admin when another one remains
* **Given** two system admins exist
* **When** one of them is changed to `requestor`
* **Then** the response status is `200`
* **And** that user's stored `role` is `requestor`

### US-10.4 — Restrict user maintenance to system admins

#### Scenario: area_admin cannot list or update users
* **Given** an area admin is signed in
* **When** that user requests `GET /api/user/users` and `PUT /api/user/users/{id}`
* **Then** each response status is `403` with `{ "message": "System admin role required." }`

#### Scenario: requestor cannot list or update users
* **Given** a requestor is signed in
* **When** that user requests `GET /api/user/users` and `PUT /api/user/users/{id}`
* **Then** each response status is `403` with `{ "message": "System admin role required." }`

#### Scenario: maintenance cannot list or update users
* **Given** a maintenance user is signed in
* **When** that user requests `GET /api/user/users` and `PUT /api/user/users/{id}`
* **Then** each response status is `403` with `{ "message": "System admin role required." }`

#### Scenario: Missing token returns 401
* **When** `GET /api/user/users` is requested with no token
* **Then** the response status is `401` with `{ "message": "Unauthorized! No token provided." }`

#### Scenario: Unauthenticated visit to the users page redirects to login
* **Given** nobody is signed in
* **When** the visitor opens `/users`
* **Then** the route is `login`

#### Scenario: Area admin visiting the users page redirects to management
* **Given** an area admin is signed in
* **When** that user opens `/users`
* **Then** the route is `management`

#### Scenario: Requestor visiting the users page redirects to reservations
* **Given** a requestor is signed in
* **When** that user opens `/users`
* **Then** the route is `reservations`

#### Scenario: Maintenance visiting the users page redirects to management
* **Given** a maintenance user is signed in
* **When** that user opens `/users`
* **Then** the route is `management`

#### Scenario: Area admin does not see Users in the menu
* **Given** an area admin is signed in
* **When** the menu renders
* **Then** **Users** is not a menu item

#### Scenario: Requestor does not see Users in the menu
* **Given** a requestor is signed in
* **When** the menu renders
* **Then** **Users** is not a menu item

#### Scenario: Maintenance does not see Users in the menu
* **Given** a maintenance user is signed in
* **When** the menu renders
* **Then** **Users** is not a menu item

#### Scenario: Signed-out menu does not show Users
* **Given** nobody is signed in
* **When** the menu renders
* **Then** **Users** is not a menu item

### US-10.5 — Open Users from the menu

#### Scenario: System admin sees Users in the menu
* **Given** a system admin is signed in
* **When** the menu renders
* **Then** **Users** is a menu item

#### Scenario: Legacy admin sees Users in the menu
* **Given** a user with stored role `admin` is signed in
* **When** the menu renders
* **Then** **Users** is a menu item

#### Scenario: System admin can navigate to the users page
* **Given** a system admin is signed in
* **When** that user opens `/users`
* **Then** the route name is `users` and the path is `/users`

#### Scenario: Legacy admin can navigate to the users page
* **Given** a user with stored role `admin` is signed in
* **When** that user opens `/users`
* **Then** the route name is `users`

#### Scenario: Admin sees their name and Sign out on the vehicle page
* **Given** a system admin is signed in on `/vehicle`
* **When** the menu renders
* **Then** the menu items are **Management**, **Users**, **Vehicle**, **Destination**, **Driver**, **Area**, **Reservation**

---

## Test Coverage Map

| Story | Scenario | Test file | Test name |
|-------|----------|-----------|-----------|
| US-10.1 | System admin lists users with area names | `backend/tests/users.test.js` | `it("System admin lists users with area names")` |
| US-10.1 | Lists signed-in accounts with role and area | `frontend/tests/Users.test.js` | `it("Lists signed-in accounts with role and area")` |
| US-10.1 | Search filters the user list | `frontend/tests/Users.test.js` | `it("Search filters the user list")` |
| US-10.1 | Empty catalog displays empty state | `frontend/tests/Users.test.js` | `it("Empty catalog displays empty state")` |
| US-10.2 | System admin changes a requestor to maintenance and clears any area | `backend/tests/users.test.js` | `it("System admin changes a requestor to maintenance and clears any area")` |
| US-10.2 | System admin assigns an area admin | `backend/tests/users.test.js` | `it("System admin assigns an area admin")` |
| US-10.2 | Saving an area admin assignment updates the user | `frontend/tests/Users.test.js` | `it("Saving an area admin assignment updates the user")` |
| US-10.2 | Area admin role without an area returns 400 | `backend/tests/users.test.js` | `it("Area admin role without an area returns 400")` |
| US-10.2 | Area admin without an area does not call the API | `frontend/tests/Users.test.js` | `it("Area admin without an area does not call the API")` |
| US-10.2 | Unknown area returns 400 | `backend/tests/users.test.js` | `it("Unknown area returns 400")` |
| US-10.2 | Invalid role returns 400 | `backend/tests/users.test.js` | `it("Invalid role returns 400")` |
| US-10.2 | Missing user returns 404 | `backend/tests/users.test.js` | `it("Missing user returns 404")` |
| US-10.2 | Cancel leaves the user unchanged | `frontend/tests/Users.test.js` | `it("Cancel leaves the user unchanged")` |
| US-10.3 | Refuses to remove the last system admin | `backend/tests/users.test.js` | `it("Refuses to remove the last system admin")` |
| US-10.3 | Allows demoting a system admin when another one remains | `backend/tests/users.test.js` | `it("Allows demoting a system admin when another one remains")` |
| US-10.4 | area_admin cannot list or update users | `backend/tests/users.test.js` | `it("%s cannot list or update users")` with `area_admin` |
| US-10.4 | requestor cannot list or update users | `backend/tests/users.test.js` | `it("%s cannot list or update users")` with `requestor` |
| US-10.4 | maintenance cannot list or update users | `backend/tests/users.test.js` | `it("%s cannot list or update users")` with `maintenance` |
| US-10.4 | Missing token returns 401 | `backend/tests/users.test.js` | `it("Missing token returns 401")` |
| US-10.4 | Unauthenticated visit to the users page redirects to login | `frontend/tests/router.test.js` | `it("Unauthenticated visit to the users page redirects to login")` |
| US-10.4 | Area admin visiting the users page redirects to management | `frontend/tests/router.test.js` | `it("Area admin visiting the users page redirects to management")` |
| US-10.4 | Requestor visiting the users page redirects to reservations | `frontend/tests/router.test.js` | `it("Requestor visiting the users page redirects to reservations")` |
| US-10.4 | Maintenance visiting the users page redirects to management | `frontend/tests/router.test.js` | `it("Maintenance visiting the users page redirects to management")` |
| US-10.4 | Area admin does not see Users in the menu | `frontend/tests/MenuBar.test.js` | `it("Area admin does not see Users in the menu")` |
| US-10.4 | Requestor does not see Users in the menu | `frontend/tests/MenuBar.test.js` | `it("Requestor does not see Users in the menu")` |
| US-10.4 | Maintenance does not see Users in the menu | `frontend/tests/MenuBar.test.js` | `it("Maintenance does not see Users in the menu")` |
| US-10.4 | Signed-out menu does not show Users | `frontend/tests/MenuBar.test.js` | `it("Signed-out menu does not show Users")` |
| US-10.5 | System admin sees Users in the menu | `frontend/tests/MenuBar.test.js` | `it("System admin sees Users in the menu")` |
| US-10.5 | Legacy admin sees Users in the menu | `frontend/tests/MenuBar.test.js` | `it("Legacy admin sees Users in the menu")` |
| US-10.5 | System admin can navigate to the users page | `frontend/tests/router.test.js` | `it("System admin can navigate to the users page")` |
| US-10.5 | Legacy admin can navigate to the users page | `frontend/tests/router.test.js` | `it("Legacy admin can navigate to the users page")` |
| US-10.5 | Admin sees their name and Sign out on the vehicle page | `frontend/tests/MenuBar.test.js` | `it("Admin sees their name and Sign out on the vehicle page")` |

---

## Agent implementation request

Copy when asking Cursor to implement this feature (`@` this file):

```text
Implement Feature 10 from @features/feature-10-user-management.md on branch `feature/10-user-management`.

Follow layer order in @features/framework.md (models → routes → backend tests → frontend → frontend tests).
Map every Gherkin scenario in the Test Coverage Map; run `npm test` before finishing.
If API routes, payloads, schema, or product rules changed per this spec, update @features/reference/api.md, @features/reference/data-model.md, and/or @features/reference/behavior.md in the same PR to match shipped code.
Complete Definition of Done and the merge checklist in @features/framework.md.
Do not implement behavior not in this spec.
```

**Reference updates for this feature:** `features/reference/api.md`, `features/reference/behavior.md`. No `data-model.md` change: `users.role` and `users.areaId` already exist.

---

## Definition of Done

- [x] Backend and frontend implemented per this spec (**FR-00N** satisfied)
- [x] **Success Criteria (SC-00N)** met for the mapped automated tests
- [x] All mapped tests pass (`npm test` for the files in the Test Coverage Map)
- [x] Test Coverage Map complete
- [x] `features/reference/data-model.md` unchanged (no schema change)
- [x] `features/reference/api.md` updated (user list and update endpoints)
- [x] `features/reference/behavior.md` updated (menu, route guard, role and area rules)

---

## Out of Scope

- Creating an account. Google sign-in still does that ([Feature 1](./feature-1-user-auth.md)).
- Editing `fName`, `lName`, `email`, or `googleSub`.
- Deleting a user or ending that user's reservations.
- Creating, renaming, or deleting areas ([Feature 5](./feature-5-area-management.md)).
- The area screen's assign and remove area-admin actions ([Feature 5](./feature-5-area-management.md)). Those still set or clear one area admin.
- The weekly schedule and maintenance queue ([Feature 8](./feature-8-admin-page.md)). This feature only places **Users** after **Management**.
- Password, invite, or non-Google sign-in.
