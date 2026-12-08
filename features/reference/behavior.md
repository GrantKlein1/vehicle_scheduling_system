# Behavior & Rules Reference

**Living snapshot** of product rules currently implemented through Feature 3.

These files answer: *"What rules does the app enforce right now?"*  
They do **not** authorize new scope — implement only from `features/feature-*.md`.

| File | Role |
|------|------|
| [api.md](./api.md) | Routes / payloads |
| [data-model.md](./data-model.md) | Tables / columns |
| **This file** | Ownership, validation, session, and UI rules |

## Identity

| Rule | Enforcement | Introduced |
|------|-------------|------------|
| Google is the only sign-in method | The login page offers **Google Sign in** only. There is no register screen | Feature 1 |
| Only an `@eagles.oc.edu` Google account can finish sign-in | `verifyGoogleCredential` rejects other emails with `401` | Feature 1 |
| Sign-in finds a user by `googleSub`, then by email | `POST /vehicle-t4/login` | Feature 1 |
| No matching user creates a `requestor` and returns `201` | Login controller | Feature 1 |
| An existing user is reused and returns `200` | Login controller | Feature 1 |
| A null `googleSub` is set from the Google credential; an existing `googleSub` is left in place | Login controller | Feature 1 |
| `fName` and `lName` are updated from the Google profile on every successful sign-in | Login controller | Feature 1 |
| Email is set from Google only for a new user. An existing email is not replaced | Login controller | Feature 1 |
| A client-supplied `role`, `areaId`, or `areaName` is ignored. Sign-in does not change `role` except the legacy rewrite below | Login controller writes `requestor` and `areaId` null only on create | Feature 1 |
| Placeholder users `admin@eagles.oc.edu` and `maint@eagles.oc.edu` are removed on startup. `admin@eagles.oc.edu` stays when that person is the only system admin | `db.removeSeededRoleUsers()` inside `prepareAdminTypes` | Feature 1 |
| Placeholder areas `Athletics`, `Support Central`, and `Maintenance` are inserted when the name is missing | `db.seedAreas()` inside `prepareAdminTypes` | Admin types |
| A stored `role` of `admin` becomes `system_admin` with `areaId` null | `migrateLegacyAdmins` on startup, and again on that user's next sign-in | Admin types |
| `system_admin` has the access the old `admin` role had. `area_admin` is assigned to one existing area and is not a full-access admin | `isSystemAdmin`, `isAnyAdmin`, `canAccessArea` | Admin types |
| An `area_admin` save requires `areaId` of an existing area. Any other role is saved with `areaId` null | `users` `beforeValidate` hook | Admin types |
| Closing or canceling Google yields no credential, so no login request is sent | `GoogleSignIn` returns before `loginWithGoogle` | Feature 1 |

## Sessions

| Rule | Enforcement | Introduced |
|------|-------------|------------|
| Session is a JWT plus a `sessions` row | Login creates or reuses the row; client stores the login JSON in `localStorage` key `user` | Feature 1 |
| Lifetime is 24 hours from creation | `expirationDate` and JWT `expiresIn` | Feature 1 |
| Login reuses a non-expired session for the same `userId` | `getOrCreateSession` | Feature 1 |
| Authenticated requests send `Authorization: Bearer <token>` | Axios request interceptor | Feature 1 |
| Every authenticated request resolves `req.user.id`, `role`, `areaId`, and `areaName` | `authenticate` | Feature 1, admin types |
| Missing bearer token is `401` `{ "message": "Unauthorized! No token provided." }` | `authenticate` | Feature 1 |
| Expired, revoked, or invalid token is `401` `{ "message": "Unauthorized! Invalid or expired token." }` | `authenticate` | Feature 1 |
| That `401` clears `localStorage` `user` and sends the user to `login` | Axios response interceptor, except the login request itself | Feature 1 |
| Sign out deletes the current session row, removes `user` from `localStorage`, and opens `login` | `POST /vehicle-t4/logout` and `MenuBar` | Feature 1 |

## Screens

| Rule | Enforcement | Introduced |
|------|-------------|------------|
| `MenuBar` is mounted above `<v-main>` and is visible on `login` and `home` | `App.vue` | Feature 1 |
| No session: `MenuBar` has no **Sign out** and no catalog links | `MenuBar` | Feature 1 |
| Session on `home`: `MenuBar` shows the user's name, role label, and **Sign out** | `MenuBar` | Feature 1, admin types |
| Role labels are **System Admin** (including legacy `admin`), **Area Admin · {area name}**, **Maintenance**, and **Requestor** | `formatRoleLabel` | Admin types |
| A nav item is shown when `roleMatchesNav` matches the signed-in role. `admin` and `system_admin` match system admins only. `area_admin` matches area admins only | `roleMatchesNav` | Feature 1, admin types |
| A signed-in user who opens `login` is redirected to `home` | Router `beforeEach` | Feature 1 |
| `home` without a session redirects to `login` | Router `beforeEach` | Feature 1 |
| Home shows `Welcome, {first name}.` | `Home.vue` | Feature 1 |
| Failed Google sign-in stays on the login page and shows `<v-alert type="error">` | `GoogleSignIn.vue` | Feature 1 |
| Login shows Google's **Sign in with Google** button. A progress indicator is shown while the login request is in flight | `GoogleSignIn.vue` | Feature 1 |
| **Vehicle** is in `MenuBar` for `admin`, `system_admin`, `area_admin`, and `maintenance`, and opens `/vehicle` | `MenuBar` | Feature 2, admin types |
| A signed-out menu and a `requestor` menu do not show **Vehicle** | `MenuBar` | Feature 2 |
| `/vehicle` without a session redirects to `login` | Router `beforeEach` | Feature 2 |
| A signed-in `requestor` who opens `/vehicle` is redirected to `home`. A system admin, area admin, or maintenance user stays on the vehicle list | Router `beforeEach` | Feature 2 |
| **Driver** is in `MenuBar` for `admin`, `system_admin`, `area_admin`, and `maintenance`, and opens `/driver` | `MenuBar` | Feature 3 |
| A signed-out menu and a `requestor` menu do not show **Driver** | `MenuBar` | Feature 3 |
| `/driver` without a session redirects to `login` | Router `beforeEach` | Feature 3 |
| A signed-in `requestor` who opens `/driver` is redirected to `home`. A system admin, area admin, or maintenance user stays on the driver list | Router `beforeEach` | Feature 3 |
| **Destination** is in `MenuBar` for `admin`, `system_admin`, `area_admin`, and `maintenance`, and opens `/destination`. It is the `navItems` entry after **Vehicle** | `MenuBar` | Feature 4 |
| A signed-out menu and a `requestor` menu do not show **Destination**. Hiding the item does not block a requestor from `/destination` | `MenuBar` and router | Feature 4 |
| `/destination` without a session redirects to `login`. A signed-in user, including a `requestor` and an `area_admin`, stays on the destination list | Router `beforeEach` | Feature 4 |
| **Area** is in `MenuBar` for `admin` and `system_admin`, and opens `/area`. Non-system-admin users do not see this menu item | `MenuBar` | Feature 5 |
| **Users** is in `MenuBar` for `admin`, `system_admin`, and `area_admin`, and opens `/users`. It is the item after **Management**. `requestor`, `maintenance`, and signed-out users do not see this item | `MenuBar` | Feature 10 |
| `/users` without a session redirects to `login`. A signed-in system admin, legacy `admin`, or `area_admin` stays on `users`. A signed-in `maintenance` user is redirected to `management`. A signed-in `requestor` is redirected to `reservations` | Router `beforeEach` | Feature 10 |
| `/area` without a session redirects to `login`. A signed-in user who is not a system admin (`area_admin`, `maintenance`, `requestor`) is redirected to `home` | Router `beforeEach` | Feature 5 |
| **Reservation** is in `MenuBar` for `requestor`, `area_admin`, `admin`, and `system_admin`, and opens `/reservations`. `maintenance` and signed-out users do not see this item | `MenuBar` | Feature 6 |
| `/reservations` without a session redirects to `login`. A signed-in `maintenance` user is redirected to `home` | Router `beforeEach` | Feature 6 |
| **Management** is the first `MenuBar` item for `admin`, `system_admin`, `area_admin`, and `maintenance`, and opens `/management` (`/admin` redirects to `/management`). **Users** follows it for system admins and area admins. The remaining items stay **Vehicle**, **Destination**, **Driver**, **Area**, **Reservation**. `requestor` and signed-out users do not see **Management** | `MenuBar` and router | Feature 8 |
| `system_admin` and `area_admin` see **Pending Approvals** (soonest to latest, area-scoped for `area_admin`), **Weekly Calendar** (7-day Sun–Sat), and **Maintenance** tabs. `maintenance` sees only the **Maintenance** tab across all vehicles | `Management.vue` and `/api/management/*` | Feature 8 |

## Vehicles

| Rule | Enforcement | Introduced |
|------|-------------|------------|
| Vehicles are one shared catalog and have no `userId` | `vehicles` table and create/update ignore `userId` | Feature 2 |
| A system admin or an `area_admin` can list, fetch, create, update, and delete every vehicle. The list is not filtered by the area admin's area | `requireAnyAdmin` and `requireFleetAccess` | Feature 2 |
| `maintenance` can list, fetch, and append logs, and cannot create, update, or delete a vehicle | `requireFleetAccess` and `requireAnyAdmin` | Feature 2 |
| A `requestor` receives `403` `{ "message": "Admin role required." }` on every vehicle route | `requireFleetAccess` | Feature 2 |
| Catalog writes by `maintenance` return `403` `{ "message": "Admin role required." }` | `requireAnyAdmin` | Feature 2 |
| The vehicle list is ordered by make, then model, then id | `GET /api/vehicle/vehicles` | Feature 2 |
| Mileage and service logs are appended and ordered by date, then id. A service date and service performed are not edited later. Comments on a service can be set at creation and updated later | Log routes and `GET` one vehicle | Feature 2 |
| A new mileage reading must be greater than the highest mileage already logged for that vehicle | Mileage log route and the mileage form | Feature 2 |
| Service performed is any non-blank text up to 80 characters. The form lists common repairs and also accepts a typed custom service. **Log service** asks for an optional comment before the service is saved. Comments are text up to 500 characters and can also be changed from an outlined button on the service row | Service log route, comment update route, and the service form | Feature 2 |
| Deleting a vehicle deletes its mileage logs and service logs | Delete handler and `onDelete: CASCADE` | Feature 2 |
| `make` and `model` may be values outside the standard suggestion list | API stores any non-blank make and model | Feature 2 |
| The vehicle screen shows **Add Vehicle**, **Edit vehicle**, and **Delete vehicle** for `isAnyAdmin` (a system admin, a legacy `admin`, or an area admin) | `Vehicles.vue` | Feature 2 |
| The vehicle screen shows a searchable list and a detail panel for the selected vehicle (first vehicle auto-selected). Mileage and service are logged inline in the panel. | `Vehicles.vue` | Feature 2 |
| **Log mileage** and **Log service** are available to a system admin, an area admin, and `maintenance` | `Vehicles.vue` | Feature 2 |
| A blank required field shows **Required field** and does not call the API | Vehicle dialogs and inline log forms | Feature 2 |
| Choosing **Golf Cart** hides **VIN**, **License Plate Number**, and **License Plate Expiration Month**. The API stores those fields as `null` | `Vehicles.vue` and vehicle create/update | Feature 2 |
| Leaving a field shows that field's validation message under the field. A year outside 1950 through 2027 shows **Year must be from 1950 through 2027.** The same field messages apply to make, model, VIN, date, color, passengers, license plate, expiration month, area, mileage, and service | Vehicle dialogs and inline log forms | Feature 2 |
| For `Truck`, `Car`, and `Van`, `vin` must match `^[A-HJ-NPR-Z0-9]{17}$`. A mismatch returns `VIN must be a valid 17-character VIN.` The form shows the same message and does not call the API | Vehicle create/update and the Add and Edit dialogs | Feature 2 |
| For `Truck`, `Car`, and `Van`, `licensePlateNumber` must match `^[A-Z0-9]{2,8}$`. A mismatch returns `License Plate Number must be 2 to 8 letters or digits.` The form shows the same message and does not call the API | Vehicle create/update and the Add and Edit dialogs | Feature 2 |
| A mileage or service `entryDate` after the server's local calendar date returns `Date cannot be in the future.` The current day is accepted. The form shows the same message and does not call the API | Mileage and service log routes and the inline log forms | Feature 2 |
| A `purchasedDate` after the server's local calendar date returns `Date cannot be in the future.` The current day is accepted. The form shows the same message and does not call the API | Vehicle create/update and the Add and Edit dialogs | Feature 2 |
| An empty catalog shows **No vehicles yet.** A load failure shows the API message in an error alert | `Vehicles.vue` | Feature 2 |
| A vehicle status is `available`, `checked_out`, `in_repair`, or `out_of_service`. New vehicles, and rows with a blank status, are `available`. Create and update accept a status; omitting it on update keeps the stored value. The vehicle list, detail panel, and add/edit dialog show the status and do not edit it | Vehicle model, create/update, and `Vehicles.vue` | Vehicle status |
| Create, update, delete, and log success use the snackbar text from the Feature 2 screen spec. Failures show the API `message` | `Vehicles.vue` | Feature 2 |

## Drivers

| Rule | Enforcement | Introduced |
|------|-------------|------------|
| Drivers are one shared catalog and have no `userId` | `drivers` table and create/update ignore `userId` | Feature 3 |
| A system admin or an `area_admin` can list, create, update, and delete every driver, including `expired`. The list is not limited to the caller's area | `requireAnyAdmin` on writes and `GET /api/driver/drivers` | Feature 3 |
| A `maintenance` user or `requestor` can list `valid` drivers and receives `403` `{ "message": "Admin role required." }` on create, update, and delete. `expired` drivers are omitted from that list | Driver routes | Feature 3 |
| The driver list is ordered by last name, then first name, then id. `lastName` is not unique and is at most 50 characters | `GET /api/driver/drivers` and driver validation | Feature 3 |
| Required strings are trimmed. A missing, empty, or whitespace-only required string is rejected. A `lastName` longer than 50 characters returns `Last Name cannot exceed 50 characters.` | Driver create/update | Feature 3 |
| `driverLicenseExpDate` and `approvedDate` must be real `YYYY-MM-DD` dates | Driver create/update | Feature 3 |
| A driver status is `valid` or `expired`. It becomes `expired` on the calendar date one year after `approvedDate`, and after `driverLicenseExpDate`. The license date itself stays `valid` when approval has not reached that anniversary. A status sent with create or update is ignored. The add and edit dialogs do not ask for a status | Driver create/update, list refresh, and `Drivers.vue` | Feature 3 |
| The driver screen shows **Add Driver** for a system admin or an `area_admin`. Those roles also see a pencil (**Edit**, `mdi-pencil`) and a trash can (**Delete**, `mdi-delete`) on each row. A maintenance user sees `valid` drivers and does not see those actions | `Drivers.vue` | Feature 3 |
| Create, edit, and delete happen in dialogs on `/driver`. A blank required field shows **Required field** and does not call the API. **Cancel** on delete leaves the driver in the list | `Drivers.vue` | Feature 3 |
| A successful create shows the snackbar **Driver added successfully!** and the new row. A successful update or delete refreshes the table | `Drivers.vue` | Feature 3 |

## Destinations

| Rule | Enforcement | Introduced |
|------|-------------|------------|
| Destinations are one shared catalog and have no `userId`. A `userId` sent on create or update is ignored | `destinations` table and destination create/update | Feature 4 |
| Any signed-in role can list and create destinations. The list is not filtered by role or area | `GET` and `POST /api/vehicle/destinations` | Feature 4 |
| A system admin, an `area_admin`, a legacy `admin`, or a `maintenance` user can update a destination. A `requestor` receives `403` `{ "message": "Requestors cannot update or delete destinations." }` before the id lookup, and the row is unchanged | Destination update | Feature 4 |
| A system admin, an `area_admin`, or a legacy `admin` can delete a destination. A `requestor` receives `403` `{ "message": "Requestors cannot update or delete destinations." }`. A `maintenance` user receives `403` `{ "message": "Maintenance cannot delete destinations." }`. Role is checked before the id lookup, and the row is unchanged | Destination delete | Feature 4 |
| The destination list is ordered by name, then city, then id. `name` is not unique | `GET /api/vehicle/destinations` | Feature 4 |
| Required strings are trimmed. A missing, non-string, empty, or whitespace-only required value is rejected. The first failing field is reported, in order: `name`, `addressLine1`, `addressLine2`, `city`, `state`, `zip` | Destination create/update | Feature 4 |
| `name` and `addressLine1` are at most 100 characters. `addressLine2` is optional, at most 100 characters, and blank is stored as `null`. `city` is at most 50 characters | Destination create/update | Feature 4 |
| `state` is exactly two letters and is stored uppercase. `zip` matches `^\d{5}(-\d{4})?$` | Destination create/update | Feature 4 |
| Update or delete of a missing or non-integer id returns `404` `{ "message": "Destination with id=<destinationId> not found." }` using the raw path param, after the role checks above | Destination update/delete | Feature 4 |
| The destination screen shows **Add Destination** for every signed-in role. A pencil (**Edit**, `mdi-pencil`) is shown for a system admin, an `area_admin`, and a `maintenance` user. A trash can (**Delete**, `mdi-delete`) is shown for `isAnyAdmin` only. A requestor sees neither row action | `Destinations.vue` | Feature 4 |
| Create, edit, and delete happen in dialogs on `/destination`. A blank required field shows **Required field** and does not call the API. **Close** does not call the API. **Cancel** on delete leaves the destination in the list | `Destinations.vue` | Feature 4 |
| A successful create shows the snackbar **Destination added successfully!** and the new row. A successful update or delete refreshes the table. An API error shows the response `message` and leaves the row unchanged. HTTP `403` does not sign the user out | `Destinations.vue` and `apiClient` | Feature 4 |

## Areas

| Rule | Enforcement | Introduced |
|------|-------------|------------|
| Only system admins (`system_admin` or legacy `admin`) can view, create, edit, or delete areas, or assign/remove area administrators. `area_admin`, `maintenance`, and `requestor` receive `403` | `requireSystemAdmin` on `/api/area` and router guard on `/area` | Feature 5 |
| Area admins belong to an area and cannot manage areas | Role boundaries and `requireSystemAdmin` | Feature 5 |
| Area name is required, unique (case-insensitive), trimmed, and at most 50 characters | Area controller and form validation | Feature 5 |
| Notification email is required, trimmed, at most 255 characters, and must be a valid email format | Area controller and form validation | Feature 5 |
| Logo is an optional URL/path, trimmed, and at most 255 characters | Area controller and form validation | Feature 5 |
| Areas cannot be deleted if any vehicle or area administrator references that area. The system admin must reassign or remove all references first | Area delete controller | Feature 5 |
| Deleting an unreferenced area removes the area row with confirmation | Area delete controller and dialog | Feature 5 |
| System admin can assign an existing user by email as an `area_admin` for that area. The user's role is set to `area_admin` and `areaId` is updated | Area controller and `Areas.vue` | Feature 5 |
| System admin can remove an area admin from an area. The user's `areaId` is set to null and their role is reset to `requestor` | Area controller and `Areas.vue` | Feature 5 |

## Users

| Rule | Enforcement | Introduced |
|------|-------------|------------|
| Only system admins and area admins can list users or change a user's role and area. `requestor` and `maintenance` receive `403` `{ "message": "Admin role required." }` | `requireAnyAdmin` on list and update, and the `/users` router guard | Feature 10 |
| The user list is ordered by last name, first name, then email, and includes `areaName`. `googleSub` is not returned | `GET /api/user/users` | Feature 10 |
| A system admin can set `role` to `requestor`, `system_admin`, `area_admin`, or `maintenance`. An area admin can change a requestor or a maintenance user to `requestor`, `area_admin`, or `maintenance`, and cannot change a system admin, change an area admin, or assign `system_admin`. An `area_admin` must reference an existing area. Every other role is stored with `areaId` null | `PUT /api/user/users/:userId` | Feature 10 |
| The edit dialog loads areas from `GET /api/user/areas` (`id` and `name`). Feature 5 area create, update, and delete stay system-admin only | User controller | Feature 10 |
| The last system admin cannot be changed to another role or deleted | User update and delete | Feature 10 |
| A system admin can delete another user. The caller cannot delete their own account. Sessions, reservations, and service requests that person requested are removed. A service request they closed stays, with `closedById` null | `DELETE /api/user/users/:userId` | Feature 10 |
| An area admin can open **Users**, view the list, and edit anyone who is not a system admin. The screen hides **Delete user** and hides **Edit user** on a system admin | `Users.vue` and `MenuBar` | Feature 10 |
| New accounts are still created by Google sign-in. The users screen does not create accounts | `Users.vue` | Feature 10 |
| Saving your own role updates the stored session. A role other than system admin or area admin leaves `/users` for that role's home | `Users.vue` | Feature 10 |

## Reservations

| Rule | Enforcement | Introduced |
|------|-------------|------------|
| Requestor can create a reservation in status `pending` (`POST /vehicleScheduling/reservations`) and cancel active reservations | Reservation controller | Feature 6 |
| Required fields on submit: `vehicleId`, `destinationName`, `start`, and `end` | Form validation and controller | Feature 6 |
| `destinationName` is trimmed and at most 255 characters | Reservation create and `draft_reservation` | Feature 6, Feature 9 |
| `start` time cannot be in the past (`400`). `end` time must be after `start` time (`400`) | Reservation controller | Feature 6 |
| Requested vehicle must not conflict with an overlapping `pending`, `approved`, or `in_progress` reservation | Reservation controller conflict check | Feature 6 |
| Selected drivers must be approved for every vehicle category on the reservation. An expired driver is rejected. `driverIds` assigns more than one driver; `driverName` still assigns one | Reservation create | Feature 6 |
| Listing reservations is scoped: `requestor` sees only own reservations; `area_admin` sees reservations for their area; `system_admin` sees all reservations; `maintenance` receives `403` | `GET /vehicleScheduling/reservations` | Feature 6 |
| System admins and authorized area admins can approve pending reservations | `POST /vehicleScheduling/reservations/:id/approve` | Feature 6 |
| System admins and authorized area admins can deny pending reservations with a required reason | `POST /vehicleScheduling/reservations/:id/deny` | Feature 6 |
| Approved reservations automatically advance to `in_progress` at `start` (`start <= now < end`) and `completed` at `end` (`now >= end`). A `pending` reservation is set to `cancelled` when `now >= start`. A future `pending` reservation stays `pending`. `denied` and already `cancelled` rows are unchanged | `refreshReservationStatuses` | Feature 6 |
| Owning requestor, authorized area admin, or system admin can cancel a pending or approved reservation | `POST /vehicleScheduling/reservations/:id/cancel` | Feature 6 |
| Non-owning requestor or area admin outside their area receives `404` for details or actions | Reservation controller | Feature 6 |

## Reservation email

| Rule | Enforcement | Introduced |
|------|-------------|------------|
| Submit emails the requestor, every system administrator, and the matching area `notificationEmail`. The driver is not emailed | `dispatchReservationEmail` after a `201` | Feature 7 |
| Approve emails the requestor, the driver when `driverEmail` is set, and the area mailbox. The requestor and driver bodies include `Pickup instructions: contact {notificationEmail}.` when that address exists | `dispatchReservationEmail` after approve | Feature 7 |
| Deny emails the requestor only and includes the denial reason | `dispatchReservationEmail` after deny | Feature 7 |
| A requestor cancellation emails system administrators, the area mailbox, and the driver. An administrator cancellation emails the other parties and does not email the actor | `dispatchReservationEmail` after cancel | Feature 7 |
| A mail failure stores `failed` with `Mail could not be sent.` and does not change the reservation success status or JSON | Mail transport and `emails` rows | Feature 7 |
| Email rows are readable by the same people who can read the reservation. `maintenance` and another requestor receive `404` | `GET /vehicleScheduling/reservations/:id/emails` | Feature 7 |
| There is no **Email** menu item | `MenuBar` | Feature 7 |

## Assistant

| Rule | Enforcement | Introduced |
|------|-------------|------------|
| Any signed-in role may call `POST /api/assistant/chat`. The manifest lists only the tools that role may call. A legacy `admin` receives the system-admin list | Chat gateway and `manifestForRole` | Feature 9 |
| Replies are accurate, succinct, and a little snarky. A remark never changes a count, name, time, or status, and the prompt names only the tools on that request | System prompt | Feature 9 |
| An empty drawer offers role-specific suggestions. **Try again** resends the last user message after a failed chat and does not duplicate that bubble | `AssistantDrawer` | Feature 9 |
| Reservation tools use Feature 6 scope. A requestor sees their own rows, an area admin sees their `areaName`, and a system admin sees every row. `list_reservations` accepts `order: "asc" | "desc"`. Maintenance is not offered those tools and receives `403` | Tool registry | Feature 9 |
| `list_service_requests` is offered to `system_admin`, `area_admin` (scoped to their area's vehicles), and `maintenance` (all areas); `requestor` receives `403` | Tool registry | Feature 8, Feature 9 |
| A reservation outside the caller's scope, including its email log, is `404` `{ "message": "Reservation not found." }` | `get_reservation` and `list_reservation_emails` | Feature 9 |
| The assistant can draft a reservation and cannot create, approve, deny, or cancel one. Confirm uses `POST /reservations` with the session token, so the summary file and emails still run | `draft_reservation` writes nothing | Feature 9 |
| Destination, vehicle type, and passengers come from the trip form. A chat sentence does not fill them in or open a draft card | `POST /assistant/trip` and the drawer | Feature 9 |
| A requestor may check which vehicles are free (`id`, `name`, `category`, `passengerCapacity`, `areaAssigned`) and still cannot call `GET /api/vehicle/vehicles` | `check_vehicle_availability` | Feature 9 |
| `in_repair`, `out_of_service`, and vehicles with an overlapping `pending`, `approved`, or `in_progress` reservation are omitted from availability. A booking that ends at the window start, or starts at the window end, does not block | Availability overlap query | Feature 9 |
| Driver, destination, vehicle, area, and email tools return allow-listed fields. License numbers, insurance numbers, VINs, email bodies, and other users' addresses are omitted. `notificationEmail` is returned only by `list_areas` | `sanitize.js` | Feature 9 |
| Administrators see every driver. Requestors and maintenance see `valid` drivers only | `list_drivers` | Feature 9 |
| The tool token expires in 120 seconds, uses audience `assistant-tools`, and is not a session. `authenticate` rejects it. The tool route rejects a session token | `signToolToken` and `authenticateToolToken` | Feature 9 |
| Chat is limited to 20 requests per user in a sliding 60 seconds. Unauthenticated calls and tool calls do not consume that window | `assistantRateLimit` | Feature 9 |
| A disabled or incomplete assistant configuration returns `503` and does not call upstream. An upstream failure or 45 second timeout returns `502` | `getAssistantConfig` and the chat gateway | Feature 9 |
| Tool logs name the user, role, tool, and outcome. They do not contain the conversation, arguments, or token | `runTool` | Feature 9 |


