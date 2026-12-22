# NexusPort container and yard journey contract

Transport Company staged export preparation uses additive migration
`20261106_033_export_preparation.sql`. It adds private versioned drafts, separate
candidate-container reservations and company-scoped S3 file identities. No existing
business records are seeded or backfilled. New requests may specify equipment
demand before container numbers, VGM or fleet assignments exist. Commercial approval
does not allocate vehicles. The customer sends a completed container version for
shipping-line review; only line acceptance declares the official list to the port.
Truck appointments remain separate and require current resource availability.
Existing unified submissions retain their previous contract.
See [the preparation API contract](../docs/export-preparation-api.md).

Customer unified export submissions use additive migration
`20261105_032_unified_booking_submission.sql`: cargo, original document references
and proposed fleet appointments are saved on the export booking before line review.
Only shipping-line approval creates Pending port appointments and planned visits.
The migration adds one nullable JSON column; no existing business rows are backfilled.

This application manages one storage yard inside a port.

- `containers` is the shared physical identity (unique number, equipment type) and
  actual operational state. A declaration/booking never reserves or resets that
  state. Legacy cargo/company/seal columns remain for a rolling deployment and
  historical preservation; new workflows do not write or read them as cargo truth.
- `container_declarations` stores private cargo input per use: load status,
  customer, seal, cargo, weight and requested power. `carrier_id` is the access
  scope resolved from authenticated membership, not ownership of the container.
  Identical unbooked retries reuse a declaration. Changed input creates a separate
  declaration. Once booked it is immutable.
- `container_visits` represents one yard stay, created at Dropoff booking time.
  A declaration alone does not open a stay. Multiple planned stays are allowed.
- `booking_containers` links a physical identity, declaration and exact stay.
  Dropoff/Pickup can use different trucks, drivers and authorized companies.
  Pickup must follow inbound; a new stay must follow the previous planned exit.
  Without a planned exit, another stay cannot be reserved indefinitely on top.
- `container_visit_access` permits a company to book Pickup for a specific stay.
  A valid private pickup code can transfer this access when the Pickup booking is committed. Admin/dispatcher may also grant it explicitly. Other companies
  never receive the cargo of the original declaration through shared search.
- EIR and its seal/damage/media rows are immutable after issue. Drafts can be
  assembled before issue. A visit completion also freezes its historical data.
  Corrections require a separate audited correction workflow, not SQL overwrites.

## Read and write contract

Node `/containers/lookup?containerNumber=...` returns identity/type only.
`/containers/journeys` requires explicit search; pagination is bounded to 50 rows.
Carriers may filter only by number and receive identity fields only. Staff search
visits by number, normalized truck plate, customer or time range. Generic rich
container/detail/status endpoints are staff-only.

`GET /containers/yard-visits` is the shared yard visit search. It requires a filter
and returns planned appointments, actual entry/exit times and issued EIRs.
Carriers see visits linked to their bookings or explicitly granted to their company.
Drivers see visits linked to bookings assigned to them, shipping lines see visits
for their own equipment, and berth staff see visits linked to a vessel call.
Vehicle and customer filters are available to port yard visit operators.

`GET /containers/identities` searches physical equipment by number, BIC prefix,
shipping line, catalog type, ISO size/type, size, category, manufacturer or minimum
payload. Supply at least one filter. `GET /containers/identities/mine` is the
paginated default list for Shipping Line accounts. It uses the active account's
linked profile and optionally accepts equipment filters. Both responses contain
technical equipment data and exclude cargo or booking data.
`POST /containers/intake/shipping-line/manual` lets an active Shipping Line account
register a container whose BIC prefix belongs to its profile. It requires the
container number, an ISO size/type from `GET /containers/intake/shipping-line/iso-types`,
tare and maximum gross mass in kg. The server derives the catalog type and nominal
external dimensions in mm from the selected code. If a caller sends those fields,
they must match the code. The list covers ISO markings mapped to the NexusPort
equipment catalog. Description, manufacturer and internal capacity in m³ are optional.
Payload is maximum gross mass minus tare. A duplicate returns a conflict.
Registration creates no declaration or visit. Transport intake writes and the old Excel template are retired.
Transport companies can still search their existing declarations and use them in Booking.
Set Node Core's `JWT_SECRET` to the key used by the login service.

C# Dropoff requires `containerSelections` with `containerId` and the exact `declarationId`
from an existing declaration in the transport company's scope. A newly registered
identity alone cannot satisfy this requirement. Pickup requires `containerId` and
private `yardCode`; the server resolves the stay and copies the inbound cargo snapshot into the receiving company scope in the same transaction. Client-supplied visit/declaration IDs cannot replace the code for Pickup. Tenant is resolved from authenticated DB
membership; client carrier IDs cannot override it. C# returns the visit assigned
by the DB trigger. Changing dates/assignments revalidates the whole schedule.
Physical status is updated by actual gate/yard actions, not booking creation or
cancellation. Passed physical GateOut completes the Pickup stay and creates its
receipt; completing a Dropoff exchange retains an active stay.

The transport search screen passes a selected existing identity/declaration into Booking.
Its original two-step layout,
fleet recommendation, payload gauge, shift presets and e-Pass preview are retained.
`POST /Booking/recommend-selection` accepts the exact private declaration for Dropoff
or the pickup code for Pickup; the original matching algorithm uses this cargo and
only the authenticated company's fleet. It can also accept an authorized bookingId
for existing fleet assignment. Unknown weights never become a fictional 20 tons.

DB migration 012 generates a unique random `pickup_code` for each stay, formatted
`TC-XXXX-XXXX-XXXX` (48 random bits). This transferable capability is distinct
from the historical `visit_reference` and is never returned by Node's shared
lookup/search. Authorized Dropoff responses/details expose it for copying; save
success offers “Đặt Pickup ngay” with the code prefilled. Existing visit references
are preserved. Closed/canceled inbound stays and duplicate Pickups are rejected.
Failed booking validation rolls back access and copied declarations. Booking create
and recommendation requests have a per-authenticated-user rate limit (15/minute).
Times use local UI time and UTC API values; booking creation remains Pending.

## Migration and deployment

`20261222_106` through `20261222_109` reconcile the current export plan when
Dispatcher confirms vessel departure. Per-container exclusion is retired. A
departure with unloaded cargo requires acknowledgement of the current counts.
Unreceived occurrences are canceled and cannot re-enter on the old voyage;
received cargo remains at the port with its physical position and storage stay.
`terminal_departure_outcomes` records each result and carrier notification link.
`terminal_departure_fee_obligations` preserves registered fees, including a bill
published after departure; paid amounts remain credited and ordinary cancellation
cannot erase/refund the obligation. Earlier canceled/rejected plans are untouched.
The carrier-scoped `/terminal-departure-outcomes` API exposes these records.
Deploy the Node, C# payment/order projections and frontend changes together after
the migrations. These migrations do not reconcile historical departures or seed
data. SQL integration tests require the local `nexusport_departure_check` DB.

`20261222_105_atomic_import_putdown.sql` adds `confirm_import_putdown` for an
explicit physical import receipt. The tally service calls it in the same
transaction as the manifest status and yard task. It validates the vessel's
recorded arrival, actual slot size/availability and exact source-bound stay;
failure rolls back the confirmation. Booking and allocation never call it.
Pickup can be booked in advance, but admission still requires physical yard
inventory, including when reusing an existing gate entry permit. The focused
integration suite requires a dedicated local `nexusport_putdown_check` database.

Migrations 20261222_099, 20261222_100 and 20261222_101 support an explicit,
audited demo-yard reset. `yard_demo_container_policy` separates retired equipment
from E04/F01 density-only stock. These identities remain available in history but
are excluded from new manifest selections and cannot receive operational bookings
or restore yard occupancy. Freshly registered equipment is unrestricted. Legacy
replay cannot reopen retired bookings, trips or service orders. The migrations do
not perform a reset automatically and do not seed sample data. The authorized
reset retains immutable EIRs and verifies all protected E04/F01 master, visit,
position and slot data byte-for-byte before committing.


Migrations `20261222_097_pickup_location_truth.sql` and
`20261222_098_import_plan_location.sql` make the exact active pickup visit and
`container_positions` authoritative for pickup requests, live trips and import
manifest location projections. Unbooked import planning may use existing-yard
inventory only with one current position and one active visit; an existing booking
never falls back to another stay. Original manifest allocation is kept separately
as plannedYardSlot/plannedAutoYardSlot. Issued EIRs and completed requests retain
history. Completed yard tasks no longer establish live map occupancy. Request
creation, reservation writes and EIR issuance resolve live pickup coordinates.


`20261222_096_export_projection_lifecycle.sql` also handles tasks inserted as
Completed, yard-inspection EIRs issued from drafts, and customs decisions deferred
until the source export booking becomes eligible. Eligibility triggers run only
when business status or port acceptance changes, avoiding recursion on version
updates. `tests/export-auto-lifecycle.integration.test.js` covers both customs/
yard ordering, both receipt/task ordering, deferred acceptance, and one order with
multiple linked containers. Fixtures are connection-local and rolled back.


`20261222_095_export_receipt_projections.sql` projects a completed Unload task and
its exact issued yard-inspection EIR into actual inventory, regardless of their
arrival order. The existing exact visit, approved slot and occupancy checks still
apply. It also projects an explicit ePort Dispatcher/Admin customs decision from
the linked registration into the source export container. OCR alone cannot clear
cargo. `export_customs_verification_links` retains decision provenance; rejection
revokes clearance previously projected by this workflow. Replays add no duplicate
customs events. Existing receipts are reconciled explicitly, not backfilled.


`20261222_094_automatic_export_intake.sql` retains the exact source export booking,
ePort registration and yard visit in `export_transport_links`. Manifest/ePort sync
reuses that transport booking. A completed physical Gate In automatically records
the receipt in the source export occurrence even when the two immutable cargo
declarations have different IDs. It never grants customs clearance. At dropoff
completion, the issued yard inspection for the same booking, visit and approved
slot publishes the actual `container_positions` row in the same transaction.
Reservations alone remain planned locations. Existing receipts can be repaired
using these same idempotent functions after checking their exact sources; no
automatic historical data backfill is included in the migration.

When a Tiên Sa drawing/road graph changes while block geometry stays the same,
run `node database/scripts/sync-current-yard-plan.cjs` to inspect the upgrade,
then run it with `--apply` to synchronize the active map and block layout versions.
The runner verifies all existing slot bounds, checks driver progress and live road
restrictions, backs up affected state under `db-backups/`, and preserves every
current container placement. It refuses geometry changes that need a relocation
plan. It also checks schema prerequisites; the reviewed pending migration 085 is
applied before the map update. Snapshot `terminalPlan.version` must match
`node-core/src/shared/yard/tien-sa-plan.json` after synchronization.

Apply `20261206_085_complete_trip_on_gate_out.sql` with the trip UI/API update.
Completed physical Gate Out passages now complete the port trip and record the
completion time at exit. Legacy `Gate Out Completed` / `Vehicle Returned` trips
are closed with an additional audit entry; previous history remains intact.
There is no vehicle-return endpoint or driver confirmation after leaving port.

Apply `20261109_034_shipping_line_directory.sql` before deploying the shipping
line directory. Administrators maintain full and short names, unique BIC prefixes,
and links to existing Shipping Line accounts. Export booking still uses account
IDs. Existing accounts can be linked from the directory once the profile is set up.
Apply `20261109_035_container_equipment_specs.sql` after 034 before deploying
equipment registration and search. Legacy containers retain their type and history
with unknown technical values displayed as missing.
Apply `20261109_039_shipping_line_account_membership.sql` before deploying Node
Core. It moves account links to `shipping_line_accounts`, which is independent of
Express development sync on `users`. It preserves links from the old column when
available and recovers the five known import links if the column was removed.
Other missing assignments can be set again in the admin directory.

### Import five shipping lines and login accounts

Build Node Core first, then pass a text file with one container number per line.
The first command previews the import. Add `--allow-remote` only when targeting
the configured shared database. The apply command requires a new private path for
the initial passwords. Keep that file outside the repo and Swagger.

```powershell
npm --prefix node-core run build
node database/scripts/import-shipping-lines.cjs --containers <container-numbers.txt>
node database/scripts/import-shipping-lines.cjs --containers <container-numbers.txt> --apply --credentials-file <private-path> --report <new-report-path>
```

Each imported line gets one active Shipping Line account. The script preserves
existing credentials and aborts on conflicting profiles, prefixes or accounts.
It deduplicates and validates the supplied numbers. A verified number is linked
only when its physical record already exists with no assigned line. Other numbers
appear in the report. Registration still requires the technical equipment data.
Evergreen Line represents verified Evergreen member prefixes as a single operating
profile. See the [BIC register](https://www.bic-code.org/bic-codes/) and
[Evergreen joint service agreement](https://www2.fmc.gov/FMC.Agreements.Web/Public/Document/61650).
Express Swagger at `http://localhost:3001/api-docs` lists the five imported account
names and BIC prefixes under the default seed accounts. Node Core Swagger at
`http://localhost:4000/api-docs` documents the live
`GET /api/v1/containers/shipping-lines` directory.

Dispatcher-to-gate entry and simulated barrier commands use additive migration
`20261018_018_dispatch_gate_entry_orders.sql`, evidence migration 019 and single
entrance/exit map migration 020. Inspect missing prerequisites with
`node --env-file=node-core/.env database/scripts/apply-gate-entry-orders.cjs`.
Apply with `--apply` only after approval for the configured database. See
`docs/gate-entry-and-barrier-api.md` for the entry permission, command and physical
passage contracts. A simulated open command never creates a physical Gate In.

NXP-114 Smart Route uses additive migration
`20261017_017_smart_yard_routes.sql`. The runner checks `nexusport_schema_versions`
and applies all missing migrations through 017 in filename order:

```powershell
node --env-file=node-core/.env database/scripts/apply-smart-yard-routes.cjs
node --env-file=node-core/.env database/scripts/apply-smart-yard-routes.cjs --apply
```

`smart_yard_maps` stores a single active directed road graph. The initial schematic
uses the existing GATE-01/GATE-02 entrance lanes, GATE-03 exit, actual block/slot
directory and A-S1/A-S2 handover stops. Graph endpoints stay beside the stacks;
layout cells describe container positions rather than truck roads. The migration
does not create containers, alter occupancy or guess historical operation links.
New yard tasks can carry exact `booking_id` and `container_visit_id` links.
The initial coordinates and road lengths are schematic values based on the
provided yard drawing; replace them with surveyed Smart Yard geometry for
operational distance and travel-time accuracy.

`smart_yard_conditions` overlays dispatcher restrictions and congestion, with
source, observation time and optional expiry for future Smart Yard/IoT adapters.
`driver_route_progress` records arrival for an exact completed Gate In and its
booking container. Gate passage, yard operation completion, driver confirmation
and physical Gate Out remain separate records. The provider prefers
`SMART_ROUTE_MAP_PATH`, then the active DB graph, then an instruction's legacy
`smartYardMap` snapshot when no active DB graph exists. DB-backed layouts read
current slot status and container positions on every refresh.

After building Node Core, the guarded real HTTP integration test runs only on the
isolated local database described below and removes its fixture records afterward:

```powershell
$env:DATABASE_URL='postgresql://postgres@127.0.0.1:55438/nxp038_test'
node database/scripts/check-smart-route.cjs
```

Driver pre-gate coordination uses additive migration
20261017_015_booking_dispatch_arrivals.sql and 016 for truck changes. Apply with
node database/scripts/apply-booking-dispatch.cjs --apply after its prerequisites.
It stores arrival/readiness and dispatcher calls separately from booking/gate
status, with durable notifications and a transactional socket outbox.
See docs/booking-dispatch.md for the flow and validation commands.

Driver demo migration `20261017_014_driver_booking_feed.sql` adds an explicit optional `drivers.user_id` link (unique per login) and persisted driver booking notifications. Run `node database/scripts/apply-driver-booking-feed.cjs --apply` after all earlier migrations. Existing profiles/accounts are never matched by name automatically. Admin must select company and a driver profile in that company while creating/editing a Driver account or assigning the Driver role. Express reads booking cargo only from the exact linked declaration. The booking trigger records assignment, approval, cancellation/rejection and schedule changes for the linked driver, including changes made by the C# website.

Read `AGENTS.md`. Never modify an applied migration; every correction is additive.
Apply all missing migrations in filename order, including develop's 005/006 where
those modules are deployed. Never run `samples/` automatically.

The exact allowlisted deployment runner checks develop's missing 005/006 and this feature's 007 through 013:

```powershell
node --env-file=node-core/.env database/scripts/apply-yard-declarations.cjs
node --env-file=node-core/.env database/scripts/apply-yard-declarations.cjs --apply
```

009 backfills declarations from exact visit records and links only explicit
`container_visits.booking_id` relations. It never guesses a relation from the most
recent container row. 010 adds transactional schedule/lifecycle/snapshot guards.
011 preserves unknown legacy cargo and validates the final schedule transaction.
Legacy columns, physical records, booking IDs and EIR history are retained.

The legacy reconciliation panel/modal and its automatic request are removed from
the frontend. Old bookings and their history are retained; no linkage is guessed.
The restricted backend reconciliation API remains available for explicit maintenance.

Deploy Node/C# and FE together with the migrations; restart old running services
before testing the new UI. Do not run the old C# booking writer against the new
link contract.

## Verification

Build Node/FE/C#. PostgreSQL integration uses only the exact isolated target:

```powershell
$env:DATABASE_URL='postgresql://postgres@127.0.0.1:55438/nxp038_test'
$env:NXP038_INTEGRATION='1'
npm --prefix node-core test -- --runInBand
```

`database/scripts/check-container-journey-http.cjs` checks real HTTP against
isolated Node :5189, C# :5188 and that same guarded DB. It tests declaration to
Dropoff to linked Pickup, public identity, tenant spoofing/reads, and invalid
rescheduling. Fixtures never run against the configured remote database.

The frontend dev proxy routes `/api/v1` to C# :5000, `/node-api` to Node Core
:4000 and other `/api` paths to Express :3001. Keep `VITE_API_URL=/api` for this
same-origin setup. A production reverse proxy must provide the same routing.
Driver container confirmation requires both bookingId and containerId; a completed
yard event must be after that booking's actual gate entry. Gate window comparisons
normalize Npgsql legacy DateTimes to UTC. Successful physical GateOut also releases
the current yard slot in the same transaction.

Migration 013 keeps the TC prefix for new/private pickup codes. Existing planned/active code suffixes are retained, and the API accepts the former YARD prefix as an alias. The payload analysis panel remains visible in loading/missing-data/error states as well as after a successful result.

Declaration search also returns `bookings` summaries (ID/code/direction/status).
These are linked by the exact declaration or one of its explicit stay IDs and
filtered to the authenticated company's membership. Reusing a physical container
never attaches bookings from another stay. The declaration detail buttons open
`/booking?bookingId=...`; the existing Booking detail API rechecks tenant access.

Each declaration booking summary includes `isDeclarationBooking`: true for its
own snapshot link, false for the opposite booking of the same stay. Use this to
label the row; never guess Dropoff from a missing `bookingType` property. Existing
non-canceled Pickups open their detail instead of offering duplicate creation.

BookingRepository updates rely on EF property-level tracking of the entity loaded
by the repository. Do not call DbSet.Update on the entire graph for approval,
assignment or cancellation: with Npgsql legacy timestamp behavior this rewrites
unchanged local DateTimes through timestamp parameters and can shift appointments
by seven hours. Approval must preserve appointment_start/end and valid_from/to.
The isolated HTTP regression places a valid Pickup seven hours after Dropoff and
asserts approval succeeds without changing any stored schedule instant.

## Export bookings and shipping-line handoff

Migration `20261104_031_export_booking_workflow.sql` adds export reservations,
voyages/cutoffs, per-container VGM, SI/draft snapshots, gate links, outbox/inbox
receipts and manifests. It is additive and contains no accounts, schedules,
sample bookings or historical data backfill. Existing unlinked journeys retain
their behavior; newly created company export journeys require an accepted
shipping booking/container link. Observed seals are captured at the gate and
never auto-filled from declarations. See
[`docs/booking-export-workflow.md`](../docs/booking-export-workflow.md) for scope,
permissions, stages and deployment prerequisites.
