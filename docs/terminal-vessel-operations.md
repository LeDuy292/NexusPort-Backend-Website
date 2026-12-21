# Dispatcher vessel and yard operations

Apply `20261211_086_terminal_vessel_operations.sql` through the existing Node Core
migration runner before starting the new API. It adds actual terminal call
milestones and an audit/replay ledger; it does not seed or backfill business rows.

## API

All routes are under `/api/v1/terminal-operations` on Node Core (gateway:
`/api/node-api/terminal-operations`). JWT authentication verifies the active user's
current DB role. Only Dispatcher, Administrator and Admin have access.

- `GET /overview?date=YYYY-MM-DD`: Vietnam calendar day, planned ETA/ETD at this
  terminal plus actual arrivals/departures on the selected day; totals, arrival
  cards, departure cards and calls with no schedule. Export destination ETA is
  deliberately excluded from terminal arrivals.
- `GET /calls/:key`: the exact call, import/export container lists, readiness
  reasons, current operation version and the latest 30 confirmations.
- `POST /actions`: `{requestId, callKey, expectedVersion, action, containerIds,
  reason}`. Actions: `arrive`, `load`, `exclude`, `depart`. `containerIds` are
  **export_booking_containers.id**, not physical equipment IDs. Up to 500 per
  action. Exclusion needs a reason. Arrival/departure take no container IDs.

The first successful request is saved atomically with its result. Exact retries
return that result. Reusing a request ID with changed content or a different actor
is rejected. Stale versions and invalid mixed batches cause a complete rollback.

## Sources and operational contract

The overview projects persisted `shipping_line_documents` voyages, submitted
`shipping_manifests`, `export_voyages` and `export_booking_containers`. It does not
use browser localStorage or in-code sample voyages as authority. Matching uses
vessel name **and** voyage number, attaches sources only when unambiguous, and
uses the canonical export voyage UUID where one exists. Equal voyage numbers on
different ships remain separate. Different inbound/outbound voyage identifiers
are not silently assumed to be the same port call: this needs an explicit shared
call identifier in the source system before they can be merged safely.

Readiness requires official accepted export records, Gate In, customs release,
positive VGM, seal, an active exact yard visit linked through export_gate_links
and booking_containers, current physical position placed after Gate In, physical
state in_yard, and vessel arrival. A declaration or a reserved slot alone cannot
prove physical readiness. GateIn remains the existing export status; readiness
is derived rather than writing unsupported READY_FOR_LOADING into that column.

Bulk loading updates the existing export lifecycle, ends only the linked active
visits/current positions, releases the corresponding slot reservations and
matching persistent map allocations, completes linked yard tasks, and records
export history/outbox events. Historical and future visits remain intact.
Exclusion releases commercial preparation reservations, keeps physical positions
and active visits, and records a reason. Booking status is reconciled when the
last remaining box is either loaded or excluded, retaining the existing B/L flow.

Departure requires actual arrival and no unresolved export boxes or unfinished
import discharge in the same call. Only loaded boxes depart with the voyage;
excluded boxes stay in the yard. Milestones are synchronized to the matching
shipping-line voyage documents and manifests, while container history remains
per occurrence. A source indicating an already berthed vessel without an ATA
does not cause a fictional historical arrival timestamp to be created.

## Frontend and discharge preservation

`/dispatcher/terminal-operations` is the sidebar entry. Its loading/discharge
details live beneath `/loading/:callKey` and `/discharge/:callKey`. Date, search
and progress filters survive the back link. The diagram shows daily flow counts
and links to the existing yard map; it is a schematic, not a surveyed yard map.

The original `/dispatcher/yard-discharge` remains reachable. Its component keeps
its tally, putdown, allocation and override workflows. Scoped details reuse the
overview's import list and refresh only those manifest IDs in parallel. They
never fall back to every vessel and do not fetch the global yard-task list.
Import/export manifest IDs are separate. An export-only call stays on its
arrival page for explicit arrival confirmation and links to loading. An
import-only call appears in departures after arrival and completed discharge,
even without an ETD or export booking; its loading page offers manual departure
confirmation instead of an empty export table. Submitted manifests remain
available after archival, and loaded inactive export rows remain visible after
departure. All unfinished calls carry forward until actual departure. Arrival
cards fall back to terminal ETD when local ETA is absent; export destination ETA
remains excluded. Planned schedules are retained.

At most five calls can be berthed at once, across all operating dates. A shared
transaction advisory lock serializes arrival/departure capacity changes across
different calls. Finishing cargo alone does not release a berth: an explicit
departure confirmation is required. The overview reports current global berth
occupancy even when viewing a historical date.

Each vessel list shows five calls per page. Both cargo lists show ten containers
per page. Export selection survives pagination, while select-all operates on the
current page. Navigation reuses the selected overview call in a session-scoped
memory cache, preloads detail code on hover/focus, and refreshes server data in
the background. Every mutation still validates fresh transactional state.

Overview reads share a bounded three-second server cache, including concurrent
requests. Vessel actions clear it before and after the transaction. Snapshot
queries omit transport appointments and duplicate metadata that the vessel
projection does not use. Authorization still runs for each request.

Cards prioritize arrival calls with import cargo fully allocated and an assigned
berth, or departure calls with all exports reconciled and imports discharged.
Waiting calls follow; departed calls appear last. This priority concerns yard
operations, and does not introduce a separate marine clearance workflow.

The yard map stores block, module, row, tier and size in query parameters so F5
restores the same view. Embedded map selectors keep their state locally.

## Validation

Run `npm run build` in Node Core and frontend. In Node Core:

```powershell
npm test -- --runInBand terminal.model.test.ts terminal.controller.test.ts
$env:RUN_TERMINAL_DB_TESTS='1'
npm test -- --runInBand terminal.integration.test.ts
```

The opt-in PostgreSQL integration test shadows **all** used business tables with
connection-local TEMP tables. It tests arrival, atomic rejection, bulk loading,
replay, stale version, exclusion, physical yard retention, departure and audit
history. It inserts no shared business test rows. The connection discards its
temporary fixtures at the end.
