# HubDesk roadmap

Now, next, and later. The detail sits in [docs/design.md](docs/design.md) and [docs/rules.md](docs/rules.md). The prototype uses fictional sample data only.

## Now

In the first prototype:

- A week grid for six pods, Monday to Sunday, with morning and afternoon split at 12:30.
- Click a free day or a free half day to book. The rules engine explains each result in plain words.
- Flexi baseline days and extra days, counted as 1 for a full day and 0.5 for a half day, with a refusal past the weekly cap of 7.
- Dedicated pods, plus a one-month renewal hold after the term end.
- My week: licence type, baseline, term dates, a heads-up or lapsed banner, weekly usage, and cancel.
- Admin: licences nearing the end of term, the lapsed-licence provisional report, dedicated and renewal holds, and provisional or trial requests.
- Venue settings in `data/sample-data.json`, so names, hours, slots, the week start, and the limits are data.

## Next

- Let an admin add, renew, and end licences, and show clashes before a new dedicated licence is saved.
- Let a member move a booking as well as cancel it.
- Publish the static prototype with GitHub Pages from the repository root, so `docs/` stays the written notes and the demo is served from `prototype/`.
- Decide whether days before today should be locked. The prototype leaves them open so the sample week can be clicked through.

## Later

- Link a confirmed booking to door access.
- Add another bookable space, such as a meeting room.
- Reuse the same engine for a six-station studio. Change the venue settings (the word for a space, the list of stations, and the slot times) and keep the rules.
