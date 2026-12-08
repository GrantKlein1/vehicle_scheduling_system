# Feature: User Management

**Feature ID:** 10
**Branch pattern:** `feature/10-user-management`
**Status:** Ready
**Created:** 2026-12-07
**Input:** A system admin needs a menu item and a screen to maintain who can use the system by changing a person's role and area, and to delete a user. An area admin needs the same screen to view and edit users, without delete.
**Depends on:** [Feature 1 — User Authentication & Session Management](./feature-1-user-auth.md), [Feature 5 — Area Management](./feature-5-area-management.md)
**Related:** [Feature 8 — Admin Page](./feature-8-admin-page.md), [ADR-0001](../docs/adr/0001-system-and-area-admins.md), [features/reference/api.md](./reference/api.md), [features/reference/behavior.md](./reference/behavior.md)

Feature 1 creates accounts at Google sign-in and keeps the stored role. Feature 5 can assign or remove an area admin from one area. This feature is the screen for every account: system admins and area admins list people, change `role`, and set or clear `areaId`. A system admin can also delete a user. It does not add columns to `users`.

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

### US-10.4: Keep requestors and maintenance out of user maintenance
**As the** application
**I want to** hide **Users** and reject the user API for requestors, maintenance, and signed-out visitors
**So that** only system admins and area admins can see or change accounts

**Priority:** P1
**Independent test:** Call the user API and open `/users` as a requestor, a maintenance user, and a signed-out visitor
**Acceptance scenarios:** see ### US-10.4 under Acceptance Criteria

### US-10.5: Open Users from the menu
**As a** system admin
**I want** **Users** in `MenuBar` immediately after **Management**
**So that** I can reach user maintenance without losing the rest of the menu

**Priority:** P1
**Independent test:** Sign in as a system admin and see **Management**, **Users**, then **Vehicle**, **Destination**, **Driver**, **Area**, and **Reservation**
**Acceptance scenarios:** see ### US-10.5 under Acceptance Criteria

### US-10.6: Area admins view and edit users
**As a** area admin
**I want** **Users** in the menu so I can view people and change their role and area
**So that** I can maintain accounts without being able to delete them or change a system admin

**Priority:** P1
**Independent test:** Sign in as an area admin, open **Users**, edit a requestor, and confirm there is no delete control
**Acceptance scenarios:** see ### US-10.6 under Acceptance Criteria

### US-10.7: Delete a user
**As a** system admin
**I want to** delete a user after confirming
**So that** I can remove an account that should no longer use the system

**Priority:** P1
**Independent test:** Delete a requestor and confirm the row is gone; try to delete your own account and the last system admin and be refused
**Acceptance scenarios:** see ### US-10.7 under Acceptance Criteria

---

## Requirements

### Functional Requirements

- **FR-001:** `GET /api/user/users`, `GET /api/user/areas`, and `PUT /api/user/users/:userId` MUST succeed for a system admin (`requireAnyAdmin`, including legacy `admin`) and for an `area_admin`. `requestor` and `maintenance` MUST receive HTTP `403` with `{ "message": "Admin role required." }`. `DELETE /api/user/users/:userId` MUST succeed only for a system admin (`requireSystemAdmin`). An `area_admin`, `requestor`, or `maintenance` user MUST receive HTTP `403` with `{ "message": "System admin role required." }` on delete.
- **FR-002:** A request with no token MUST return HTTP `401` with `{ "message": "Unauthorized! No token provided." }`. An invalid or expired token MUST use the Feature 1 unauthorized response.
- **FR-003:** `GET /api/user/users` MUST return every user ordered by last name, first name, then email. Each item MUST include `id`, `fName`, `lName`, `email`, `role`, `areaId`, and `areaName`. `areaName` is the assigned area's name, or `null`. The response MUST NOT include `googleSub`.
- **FR-004:** `PUT /api/user/users/:userId` MUST accept `{ "role", "areaId" }` and MUST change only `role` and `areaId`. `fName`, `lName`, `email`, and `googleSub` MUST stay as stored. `role` MUST be `requestor`, `system_admin`, `area_admin`, or `maintenance`. Any other role, including a client-sent `admin`, MUST return HTTP `400` with `{ "message": "Role must be requestor, system_admin, area_admin, or maintenance." }`.
- **FR-005:** When `role` is `area_admin`, `areaId` MUST refer to an existing area. A missing, blank, non-integer, or non-positive `areaId` MUST return HTTP `400` with `{ "message": "An area admin must be assigned to an area." }`. An id that does not match an area MUST return HTTP `400` with `{ "message": "An area admin must be assigned to an existing area." }`.
- **FR-006:** When `role` is `requestor`, `system_admin`, or `maintenance`, the saved `areaId` MUST be `null`. An `areaId` in that body MUST be ignored.
- **FR-007:** A missing user, or a non-integer `:userId`, MUST return HTTP `404` with `{ "message": "User with id=<userId> not found." }`. The message MUST keep the raw path param.
- **FR-008:** A successful update MUST return HTTP `200` with `{ "message": "User was updated successfully.", "user": <same shape as the list> }`.
- **FR-009:** The last remaining system admin MUST NOT be given another role. A stored `system_admin` or legacy `admin` counts. The response MUST be HTTP `400` with `{ "message": "At least one system admin is required." }` and the row MUST stay unchanged. Demoting one system admin MUST succeed when at least one other system admin remains.
- **FR-010:** This feature MUST add **Users** to the existing `MenuBar`. It MUST NOT create a second menu bar. **Users** is shown for `system_admin`, legacy `admin`, and `area_admin`. It is the item immediately after **Management**. The items after **Users** stay **Vehicle**, **Destination**, **Driver**, **Area**, **Reservation**. `requestor`, `maintenance`, and a signed-out visitor MUST NOT see **Users**.
- **FR-011:** Route `/users` (name `users`) MUST require a session. No session redirects to `login`. A signed-in system admin, legacy `admin`, or `area_admin` MUST stay on `users`. A `maintenance` user MUST be redirected to `management`. A `requestor` MUST be redirected to `reservations`.
- **FR-012:** This feature MUST NOT create user rows. New accounts remain the Feature 1 Google sign-in path. Feature 5's assign and remove area-admin actions remain available on the area screen. A system admin MAY delete a user. An area admin MUST NOT delete a user.
- **FR-013:** When the signed-in user saves their own row, the browser session MUST store the returned `role`, `areaId`, and `areaName`. If that role is no longer a system admin or an area admin, the app MUST leave `/users` for that role's home (`management` or `reservations`).
- **FR-014:** An area admin MUST NOT change a user whose stored role is `system_admin` or legacy `admin`. That `PUT` MUST return HTTP `403` with `{ "message": "Area admins cannot change a system admin." }` and the row MUST stay unchanged. An area admin MUST NOT change a user whose stored role is `area_admin`. That `PUT` MUST return HTTP `403` with `{ "message": "Area admins cannot change an area admin." }` and the row MUST stay unchanged. An area admin may change only a `requestor` or a `maintenance` user. An area admin MUST NOT set `role` to `system_admin`. That `PUT` MUST return HTTP `403` with `{ "message": "Area admins cannot assign the system admin role." }` and the row MUST stay unchanged. The area admin edit dialog MUST omit **System Admin** and MUST hide **Edit user** on a system admin and on an area admin.
- **FR-015:** `DELETE /api/user/users/:userId` MUST return HTTP `200` with `{ "message": "User was deleted successfully." }` and remove the user. Sessions, reservations, and service requests that person requested are removed with the row. A `service_requests.closedById` that pointed at the deleted user MUST be set to null before the user is removed, and that service request MUST remain. The signed-in system admin MUST NOT delete their own account: HTTP `400` with `{ "message": "You cannot delete your own account." }`. Deleting the last system admin MUST return HTTP `400` with `{ "message": "At least one system admin is required." }` and the row MUST stay. The users screen shows **Delete user** only for a system admin, and not on that person's own row. Confirming delete uses the dialog title **Delete this user?** and the button **Delete**.
- **FR-016:** `GET /api/user/areas` MUST return areas as `{ "id", "name" }` ordered by name, then id, for the edit dialog. It MUST NOT change Feature 5 area create, update, or delete, which stay system-admin only.

---

## Assumptions

- Feature 1 sessions, roles (`requestor`, `system_admin`, `area_admin`, `maintenance`, and legacy `admin`), and `MenuBar` are already in place.
- Feature 5 `areas` rows exist so an area admin can be assigned to a real area. This feature does not create areas.
- Feature 8 places **Management** first in `MenuBar` for system admins, area admins, and maintenance. This feature inserts **Users** directly after that item for system admins and area admins.
- A person's name and email still come from Google sign-in. This screen does not edit them.
- `users` already has `role` and `areaId`. The `beforeValidate` hook from the admin-type work still requires an existing area for `area_admin` and rejects an area on every other role.

## Edge Cases

- The user list is empty: the screen shows **No users yet.**
- Search text matches nobody: the list shows **No users match your search.** The selected person's detail can stay visible.
- The list request fails: the screen shows the API `message`, or **Failed to load users.** when the response has none.
- `role` is `area_admin` and the area select is empty: the screen shows **An area admin must be assigned to an area.** and does not call the API.
- **Cancel** closes the edit dialog and does not call the API.
- A stored legacy `admin` is offered in the edit dialog as **System Admin** (`system_admin`). Saving that choice rewrites the row to `system_admin` through the existing user hook.
- Updating the signed-in user to `requestor` or `maintenance` updates the session and sends them home, so the menu drops **Users** on the next view. Saving yourself as `area_admin` or `system_admin` stays on `/users`.
- A `requestor` or `maintenance` token on the user routes: HTTP `403` with `"Admin role required."` on list, area list, and update, and `"System admin role required."` on delete. The same visitor who opens `/users` is sent to that role's home. **Users** is not in their menu.
- An area admin who tries to change a system admin, change an area admin, assign `system_admin`, or delete a user is refused. The users screen hides **Edit user** on a system admin and on an area admin, and hides **Delete user** for the area admin.
- A visitor with no session who opens `/users` is redirected to `login`. A user API call with no token is HTTP `401`.
- Deleting the signed-in system admin, or the last system admin, is refused and the row stays.

## Success Criteria

- **SC-001:** Every Gherkin scenario in this feature has at least one automated test before merge.
- **SC-002:** A system admin can open **Users** from the menu, find a person, change that person's role and area, and delete another user in one manual pass.
- **SC-003:** `npm test` passes for `backend/tests/users.test.js`, `frontend/tests/Users.test.js`, `frontend/tests/MenuBar.test.js`, and `frontend/tests/router.test.js`.
- **SC-004:** An area admin can open **Users**, view the list, and edit a requestor or a maintenance user. An area admin cannot delete a user, change a system admin, or change an area admin. A requestor, maintenance user, and signed-out visitor cannot see **Users** or call the user API.

---

## Data Ownership & Isolation

User rows are a shared directory. A system admin or an area admin may read the directory. A system admin may change any user's role and area, and may delete a user. An area admin may change role and area only for a requestor or a maintenance user. This feature does not treat a user row as private to that person.

| Rule | Requirement |
|------|-------------|
| **Read scope** | `GET /api/user/users` returns every user when the caller is a system admin or an area admin |
| **Write scope** | `PUT /api/user/users/:userId` may change `role` and `areaId`. A system admin may change any user. An area admin may change a requestor or a maintenance user, and may not change a system admin, change an area admin, or assign `system_admin` |
| **Create scope** | No create. Google sign-in (Feature 1) creates accounts |
| **Delete scope** | `DELETE /api/user/users/:userId` is system-admin only. The caller cannot delete their own account or the last system admin |
| **Other roles** | `requestor` and `maintenance` receive `403` `{ "message": "Admin role required." }` on list, area list, and update, and `{ "message": "System admin role required." }` on delete |
| **Missing row** | Unknown or non-integer `:userId` returns `404` |
| **Hidden fields** | `googleSub` is never returned. Name, email, and `googleSub` are not writable here |
| **UI scope** | **Users** and `/users` are available to system admins, including a legacy `admin` session, and to area admins |
| **Last admin** | The update or delete that would leave zero system admins is rejected and does not write |

---

## Key Entities

- **User**: an OC account already created by Google sign-in. This feature reads the account, changes its role and area assignment, and a system admin can delete it.
- **Area**: a campus area from Feature 5. An `area_admin` must reference one area. Every other role has no area. The users screen loads area choices from `GET /api/user/areas`.
- **Session**: the signed-in user's browser session. Saving that same person updates the stored role and area so the menu matches the new role.

---

## API Requirements

Mounted at `/api/user`. List, area list, and update use `authenticate` and `requireAnyAdmin`. Delete uses `authenticate` and `requireSystemAdmin`.

| Method | Endpoint | Auth | Purpose |
|--------|----------|------|---------|
| `GET` | `/api/user/users` | System admin or area admin | List every user with role and area name |
| `GET` | `/api/user/areas` | System admin or area admin | List areas (`id`, `name`) for the edit dialog |
| `PUT` | `/api/user/users/:userId` | System admin or area admin | Change one user's role and area |
| `DELETE` | `/api/user/users/:userId` | System admin | Delete one user |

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

**Delete success (`200`):** `{ "message": "User was deleted successfully." }`

**Errors:** `{ "message": "Human-readable explanation." }`

| Status | Message |
|--------|---------|
| `400` | `Role must be requestor, system_admin, area_admin, or maintenance.` |
| `400` | `An area admin must be assigned to an area.` |
| `400` | `An area admin must be assigned to an existing area.` |
| `400` | `At least one system admin is required.` |
| `400` | `You cannot delete your own account.` |
| `401` | `Unauthorized! No token provided.` |
| `403` | `Admin role required.` |
| `403` | `System admin role required.` |
| `403` | `Area admins cannot change a system admin.` |
| `403` | `Area admins cannot assign the system admin role.` |
| `404` | `User with id=<userId> not found.` |

A non-area-admin role is stored with `areaId` null and `areaName` null even when the body includes an area.

---

## Screen Requirements

### [View: Users] — route name `users`, path `/users`

- **Access:** system admin (including legacy `admin`) and area admin. No session redirects to `/login`. A `maintenance` user is sent to `/management`. A `requestor` is sent to `/reservations`.
- Page title **Users**. The title has no introductory sentence under it.
- No **Add** button. **Delete user** is an icon button shown only to a system admin, and not on that person's own row.
- A failed load shows `<v-alert type="error">` with the API message, or **Failed to load users.**
- An empty list shows **No users yet.**
- When the list has people, the first person is selected. The left pane has a search field labeled **Search users** (`placeholder` **Search users**) and a count of `{n} users`. Each row shows the person's name, email, and a role chip: **Requestor**, **System Admin**, **Area Admin**, or **Maintenance**. A legacy `admin` chip reads **System Admin**.
- Search matches name, email, role label, and area name, case-insensitive. No matches show **No users match your search.**
- The detail pane shows the selected name, email, role label (**System Admin**, **Area Admin · {area}**, **Maintenance**, or **Requestor**), and **Area** (`areaName`, or **None**). The edit control is an icon button with `aria-label` **Edit user**. An area admin does not see **Edit user** when the selected person is a system admin or an area admin. A system admin also sees `aria-label` **Delete user** unless that row is their own account.

### [Dialog: Edit user]

- Title **Edit user**.
- **Role** select: **Requestor** (`requestor`), **System Admin** (`system_admin`), **Area Admin** (`area_admin`), **Maintenance** (`maintenance`). A stored `admin` opens as **System Admin**. An area admin's list omits **System Admin**.
- **Area** select is shown only when the role is **Area Admin**. Its options come from `GET /api/user/areas` (`name` as the label, `id` as the value).
- Leaving **Area** empty shows **An area admin must be assigned to an area.** and does not call `PUT`.
- **Cancel** closes the dialog and does not call the API.
- **Save** sends `{ "role", "areaId" }`. `areaId` is the selected area for an area admin and `null` otherwise.
- Success closes the dialog, refreshes the list, keeps the saved person selected, and shows the snackbar **User was updated successfully.**
- An API error shows the response `message` in an error snackbar and leaves the dialog open.
- Saving the signed-in user writes `role`, `areaId`, and `areaName` into the session. A role other than `system_admin`, `admin`, or `area_admin` navigates to that role's home.

### [Dialog: Delete user]

- Title **Delete this user?**
- Body names the person and says their sessions, reservations, and service requests are removed too.
- **Cancel** closes the dialog and does not call the API.
- **Delete** sends `DELETE /api/user/users/:userId`. Success closes the dialog, refreshes the list, and shows **User was deleted successfully.**
- An API error shows the response `message` in an error snackbar.

### App chrome

- Add **Users** to the existing `MenuBar`. Do not add a second bar.
- Order for a system admin: **Management**, **Users**, **Vehicle**, **Destination**, **Driver**, **Area**, **Reservation**.
- An area admin sees **Users** in that same place. **Area** stays hidden for an area admin.
- **Users** is hidden for `requestor`, `maintenance`, and a signed-out visitor. Those roles keep the items they already had, with **Management** still first where Feature 8 shows it.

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

#### Scenario: Refuses to delete the last system admin
* **Given** only one system admin exists
* **When** that system admin is deleted
* **Then** the response status is `400` with `{ "message": "At least one system admin is required." }`
* **And** the stored user still exists with `role` `system_admin`

### US-10.4 — Restrict user maintenance to system admins

#### Scenario: requestor cannot list, update, or delete users
* **Given** a requestor is signed in
* **When** that user requests `GET /api/user/users`, `GET /api/user/areas`, `PUT /api/user/users/{id}`, and `DELETE /api/user/users/{id}`
* **Then** list, area list, and update are `403` with `{ "message": "Admin role required." }`
* **And** delete is `403` with `{ "message": "System admin role required." }`

#### Scenario: maintenance cannot list, update, or delete users
* **Given** a maintenance user is signed in
* **When** that user requests `GET /api/user/users`, `GET /api/user/areas`, `PUT /api/user/users/{id}`, and `DELETE /api/user/users/{id}`
* **Then** list, area list, and update are `403` with `{ "message": "Admin role required." }`
* **And** delete is `403` with `{ "message": "System admin role required." }`

#### Scenario: Missing token returns 401
* **When** `GET /api/user/users` is requested with no token
* **Then** the response status is `401` with `{ "message": "Unauthorized! No token provided." }`

#### Scenario: Unauthenticated visit to the users page redirects to login
* **Given** nobody is signed in
* **When** the visitor opens `/users`
* **Then** the route is `login`

#### Scenario: Requestor visiting the users page redirects to reservations
* **Given** a requestor is signed in
* **When** that user opens `/users`
* **Then** the route is `reservations`

#### Scenario: Maintenance visiting the users page redirects to management
* **Given** a maintenance user is signed in
* **When** that user opens `/users`
* **Then** the route is `management`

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

### US-10.6 — Area admins view and edit users

#### Scenario: Area admin lists users
* **Given** an area admin is signed in
* **When** that user requests `GET /api/user/users`
* **Then** the response status is `200`
* **And** the array includes the system admin and the area admin
* **And** `googleSub` is not included

#### Scenario: Area admin updates a requestor
* **Given** an area admin is signed in
* **When** that user changes a requestor to `maintenance` and sends an `areaId`
* **Then** the response status is `200`
* **And** the stored `role` is `maintenance` and `areaId` is null

#### Scenario: Area admin cannot assign the system admin role
* **Given** an area admin is signed in
* **When** that user sets a requestor's `role` to `system_admin`
* **Then** the response status is `403` with `{ "message": "Area admins cannot assign the system admin role." }`
* **And** the stored `role` is still `requestor`

#### Scenario: Area admin updates a maintenance user
* **Given** an area admin is signed in
* **When** that user changes a maintenance user to `requestor`
* **Then** the response status is `200`
* **And** the stored `role` is `requestor` and `areaId` is null

#### Scenario: Area admin cannot change an area admin
* **Given** an area admin is signed in
* **When** that user changes another area admin to `requestor`
* **Then** the response status is `403` with `{ "message": "Area admins cannot change an area admin." }`
* **And** the stored `role` is still `area_admin`

#### Scenario: Area admin cannot change a system admin
* **Given** an area admin is signed in
* **When** that user changes a system admin to `requestor`
* **Then** the response status is `403` with `{ "message": "Area admins cannot change a system admin." }`
* **And** the stored `role` is still `system_admin`

#### Scenario: Area admin cannot delete a user
* **Given** an area admin is signed in
* **When** that user requests `DELETE /api/user/users/{id}` for a requestor
* **Then** the response status is `403` with `{ "message": "System admin role required." }`
* **And** the requestor still exists

#### Scenario: Area admin can list areas for assignment
* **Given** an area named `Athletics` exists
* **When** an area admin and a system admin request `GET /api/user/areas`
* **Then** each response status is `200`
* **And** the body is an array of `{ "id", "name" }` including `Athletics`

#### Scenario: Area admin sees Users in the menu
* **Given** an area admin is signed in
* **When** the menu renders
* **Then** **Users** is a menu item immediately after **Management**

#### Scenario: Area admin can navigate to the users page
* **Given** an area admin is signed in
* **When** that user opens `/users`
* **Then** the route name is `users` and the path is `/users`

#### Scenario: Delete user is hidden for an area admin
* **Given** an area admin is viewing a requestor
* **Then** **Delete user** is not shown
* **And** **Edit user** is shown

#### Scenario: Area admin does not see Edit user on an area admin
* **Given** an area admin is viewing another area admin
* **Then** **Edit user** is not shown
* **And** **Edit user** is shown for a maintenance user

#### Scenario: Area admin does not see Edit user on a system admin
* **Given** an area admin is viewing a system admin
* **Then** **Edit user** is not shown
* **And** **Delete user** is not shown

#### Scenario: Area admin role list omits System Admin
* **Given** an area admin opens the edit dialog for a requestor
* **Then** the role choices are **Requestor**, **Area Admin**, and **Maintenance**

### US-10.7 — Delete a user

#### Scenario: System admin deletes a user
* **Given** a system admin and a requestor exist
* **When** the system admin deletes the requestor
* **Then** the response status is `200` with `{ "message": "User was deleted successfully." }`
* **And** that user row is gone

#### Scenario: System admin cannot delete their own account
* **Given** two system admins exist
* **When** one deletes their own account
* **Then** the response status is `400` with `{ "message": "You cannot delete your own account." }`
* **And** that user row still exists

#### Scenario: Deleting a user who closed a service request clears that closer
* **Given** a service request was closed by a maintenance user
* **When** a system admin deletes that maintenance user
* **Then** the response status is `200`
* **And** the service request remains with `closedById` null
* **And** the requestor of that service request still exists

#### Scenario: System admin deletes a user from the users page
* **Given** a system admin is viewing another user
* **When** that admin confirms **Delete this user?**
* **Then** the client sends `DELETE` for that user
* **And** the snackbar says **User was deleted successfully.**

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
| US-10.3 | Refuses to delete the last system admin | `backend/tests/users.test.js` | `it("Refuses to delete the last system admin")` |
| US-10.4 | requestor cannot list, update, or delete users | `backend/tests/users.test.js` | `it("%s cannot list, update, or delete users")` with `requestor` |
| US-10.4 | maintenance cannot list, update, or delete users | `backend/tests/users.test.js` | `it("%s cannot list, update, or delete users")` with `maintenance` |
| US-10.4 | Missing token returns 401 | `backend/tests/users.test.js` | `it("Missing token returns 401")` |
| US-10.4 | Unauthenticated visit to the users page redirects to login | `frontend/tests/router.test.js` | `it("Unauthenticated visit to the users page redirects to login")` |
| US-10.4 | Requestor visiting the users page redirects to reservations | `frontend/tests/router.test.js` | `it("Requestor visiting the users page redirects to reservations")` |
| US-10.4 | Maintenance visiting the users page redirects to management | `frontend/tests/router.test.js` | `it("Maintenance visiting the users page redirects to management")` |
| US-10.4 | Requestor does not see Users in the menu | `frontend/tests/MenuBar.test.js` | `it("Requestor does not see Users in the menu")` |
| US-10.4 | Maintenance does not see Users in the menu | `frontend/tests/MenuBar.test.js` | `it("Maintenance does not see Users in the menu")` |
| US-10.4 | Signed-out menu does not show Users | `frontend/tests/MenuBar.test.js` | `it("Signed-out menu does not show Users")` |
| US-10.5 | System admin sees Users in the menu | `frontend/tests/MenuBar.test.js` | `it("System admin sees Users in the menu")` |
| US-10.5 | Legacy admin sees Users in the menu | `frontend/tests/MenuBar.test.js` | `it("Legacy admin sees Users in the menu")` |
| US-10.5 | System admin can navigate to the users page | `frontend/tests/router.test.js` | `it("System admin can navigate to the users page")` |
| US-10.5 | Legacy admin can navigate to the users page | `frontend/tests/router.test.js` | `it("Legacy admin can navigate to the users page")` |
| US-10.5 | Admin sees their name and Sign out on the vehicle page | `frontend/tests/MenuBar.test.js` | `it("Admin sees their name and Sign out on the vehicle page")` |
| US-10.6 | Area admin lists users | `backend/tests/users.test.js` | `it("Area admin lists users")` |
| US-10.6 | Area admin updates a requestor | `backend/tests/users.test.js` | `it("Area admin updates a requestor")` |
| US-10.6 | Area admin cannot assign the system admin role | `backend/tests/users.test.js` | `it("Area admin cannot assign the system admin role")` |
| US-10.6 | Area admin updates a maintenance user | `backend/tests/users.test.js` | `it("Area admin updates a maintenance user")` |
| US-10.6 | Area admin cannot change an area admin | `backend/tests/users.test.js` | `it("Area admin cannot change an area admin")` |
| US-10.6 | Area admin cannot change a system admin | `backend/tests/users.test.js` | `it("Area admin cannot change a system admin")` |
| US-10.6 | Area admin cannot delete a user | `backend/tests/users.test.js` | `it("Area admin cannot delete a user")` |
| US-10.6 | Area admin can list areas for assignment | `backend/tests/users.test.js` | `it("Area admin can list areas for assignment")` |
| US-10.6 | Area admin sees Users in the menu | `frontend/tests/MenuBar.test.js` | `it("Area admin sees Users in the menu")` |
| US-10.6 | Area admin can navigate to the users page | `frontend/tests/router.test.js` | `it("Area admin can navigate to the users page")` |
| US-10.6 | Delete user is hidden for an area admin | `frontend/tests/Users.test.js` | `it("Delete user is hidden for an area admin")` |
| US-10.6 | Area admin does not see Edit user on an area admin | `frontend/tests/Users.test.js` | `it("Area admin does not see Edit user on an area admin")` |
| US-10.6 | Area admin does not see Edit user on a system admin | `frontend/tests/Users.test.js` | `it("Area admin does not see Edit user on a system admin")` |
| US-10.6 | Area admin role list omits System Admin | `frontend/tests/Users.test.js` | `it("Area admin role list omits System Admin")` |
| US-10.7 | System admin deletes a user | `backend/tests/users.test.js` | `it("System admin deletes a user")` |
| US-10.7 | System admin cannot delete their own account | `backend/tests/users.test.js` | `it("System admin cannot delete their own account")` |
| US-10.7 | Deleting a user who closed a service request clears that closer | `backend/tests/users.test.js` | `it("Deleting a user who closed a service request clears that closer")` |
| US-10.7 | System admin deletes a user from the users page | `frontend/tests/Users.test.js` | `it("System admin deletes a user from the users page")` |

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
- [x] `features/reference/api.md` updated (user list, area list, update, and delete endpoints)
- [x] `features/reference/behavior.md` updated (menu, route guard, role, area, and delete rules)

---

## Out of Scope

- Creating an account. Google sign-in still does that ([Feature 1](./feature-1-user-auth.md)).
- Editing `fName`, `lName`, `email`, or `googleSub`.
- Creating, renaming, or deleting areas ([Feature 5](./feature-5-area-management.md)). The users screen only reads area id and name.
- The area screen's assign and remove area-admin actions ([Feature 5](./feature-5-area-management.md)). Those still set or clear one area admin.
- The weekly schedule and maintenance queue ([Feature 8](./feature-8-admin-page.md)). This feature only places **Users** after **Management**.
- Password, invite, or non-Google sign-in.
