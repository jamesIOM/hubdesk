# Changelog

## 2026-12-11

- Half days count as 0.5 towards the weekly total, and a full day counts as 1. Two half days count as 1. A booking that would pass 7 days is refused. At 6.5, a half day still fits and a full day does not.
- Added `docs/design.md` and `docs/rules.md`: who the app is for, the data model, the venue settings, and the booking rules. That includes flexi baseline and extra days, half days, the renewal hold, and lapsed licences.
- Added `data/sample-data.json` with fictional members A to E, pods D1 to D6, and bookings around the week of 14 December 2026.
- Added a static prototype in `prototype/` with a week grid, a member week, and an admin view. It runs the rules on the sample data.
- Added `ROADMAP.md` and this changelog.
