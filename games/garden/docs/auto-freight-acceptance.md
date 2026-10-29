# Automatic freight acceptance (DUET-13)

## Authority and routing

The October 18 layout-D comment on DUET-13 supersedes the older warehouse-first paragraph.
Resource vessels unload at `industrial-port`, backed by `railway.depot` and the existing
`shared:depot:rail-factory` account. This is a physical stock buffer, independent of
`shared:warehouse`. The existing train is the only link to the manor. Airport, volcanic
and snow routes can use the same trusted two-leg scheduler when their features install
real facilities; this change does not fabricate those unlocks or sources.

A missing-input factory order is unpaid demand (`awaitingInputs`), excluded from balance
observations, completion and loading. Inputs are transferred to its factory account only
when all of them are present in the port buffer. Production starts then, in workshop FIFO
order. Ready goods remain in the bounded workshop queue until a train can reserve manor
space. The legacy one-minute supply/collection path remains disabled while rail is enabled.

The train automatically allocates only unmet order demand plus explicit factory safety
stock. Port stock, station allocations and all inbound reservations count against that
demand. Outstanding construction requirements are protected at the manor; already donated
materials are excluded. Return trains carry finished goods and raw materials still needed
by the current construction site. No default speculative safety stock sweeps the manor.
Older clients can still allocate cargo manually through their validated existing action.

## Storage, clocks and compatibility

- The common SP table and keyed inbound reservations apply to boats and both train directions.
  Partial loads depart immediately. Empty positioning occurs only when the other end has
  fitting cargo. A full destination pauses; residual cargo after a capacity reduction remains
  in transit with its reservation and can unload later without loss.
- The port's provisional 160-SP buffer is independent of the 16/32/64-SP train and the
  beach port/boat upgrades. These remain test parameters, not final economic tuning.
- A trusted freight-line `paused` flag stops new trips, including positioning. Trips already
  underway finish first. Lighthouse outages retain the same DUET-51 semantics; fixed rail and
  cable routes do not depend on fuel. Unknown historical weather never invents accident loss.
- Freight state version 2 changes only future port accounting. Departed version-1 port trips
  retain their physical route and finish the original manor reservation using `legacyWarehouse`.
  Existing manor stock, paid jobs, accidents and sequence IDs are retained. Normalization does
  not create or transfer inventory. Legacy factory-bound rail cargo gains its missing reservation.
- The server's shared event clock, not a loaded scene or animation frame, advances production,
  arrivals and departures. Deterministic event IDs flow through the existing DUET-23 atomic CAS
  recorder. Failed optimistic attempts discard their buffered events.

## Checks and reproduction

Run `npm test`, `npm run typecheck`, and `npm run build` at the repository root.
The existing freight, resource-island and railway suites include seven-day/irregular/online
comparison, exact event IDs and times, unpaid-order accounting, construction protection,
competing reservations, mixed partial unloading, shutdown/restart, fuel and weather loss.
CAS tests replay a missing-input order from two devices and credit port arrivals once.
A balance-observation check reconciles emitted transfers/conversions with actual account stock.

For the local UI flow, build and run `npm run dev:garden:local`, then run
`python3 games/garden/scripts/capture-auto-freight.py`. It uses only the local in-memory API:
queue a missing-input order, change a safety target, advance through receipt/production/return,
and assert the displayed response and balances. Captures include desktop/390px, default/close,
and day/night. PNGs and the request/error report stay in ignored `work/bd231-captures/`;
review images belong in Linear attachments or PR comments. Software rendering is not a
physical-device frame-rate measurement. There are no added runtime models or startup loads.

## Unmerged PR #109

DUET-6 PR #109 also edits `src/lighthouse-freight.ts` and `src/changelog.ts`. Keep its
`deliveredRoutes` history alongside version-2 migration and residual reservations. Its
`rememberDelivery` predicate must accept successful `industrial-port` arrivals explicitly:
`intoWarehouse` now means only the manor, so retaining the old predicate would lose durable
visual-upgrade evidence once the voyage cache is trimmed. Keep both public changelog entries.
The PRs are independent branches from main; this work does not merge PR #109 or its models.

The local flow passed with 10 successful API responses and no browser script errors.
An independent reviewer inspected all nine desktop/mobile and day/night captures: no
blocking readability, clipping, overlay or budget issue. These captures validate the
current UI; they are not a before/after model-quality comparison or a real-device benchmark.
