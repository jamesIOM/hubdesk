# HubDesk rules

How a booking is accepted, refused, or saved as provisional. The screens are described in [design.md](design.md). The sample venue is configured in [data/sample-data.json](../data/sample-data.json).

These decisions close the open questions in the 9 December 2026 draft. Where that draft differs, this note wins.

## Decisions

1. **Flexi baseline and extra days.** Each flexi member has their own baseline days per week. The baseline is at least 2 (the sample uses 2 and 3). Days inside the term, up to that baseline, are confirmed. Further days in the same Monday to Sunday week can be booked freely, subject to availability. They are confirmed extra days. They do not wait for an admin. The member may add up to 5 extra days in the week, and cannot pass 7 days in the week in total. A request past either limit is refused. It is not saved as provisional.

2. **Week, renewal hold, and term dates.** The week runs Monday to Sunday. A dedicated licence blocks its pod for the whole term, then for a further one calendar month (the renewal hold). The app stores the term start and the term end. When a live flexi or dedicated licence ends within the venue heads-up window (35 days in the sample), My week shows a banner and Admin lists it. Booking is still allowed on and before the end date.

3. **Lapsed licences.** Once the term end is in the past, the member cannot make a new booking. Provisional days that fall in the month after the end date are kept. They are not released automatically. Admin lists them, and can confirm or release each one.

4. **Half days, from version one.** The day splits at 12:30.
   - Full day: 08:00 to 18:00
   - Morning: 08:00 to 12:30
   - Afternoon: 12:30 to 18:00

   A booking stores `startTime`, `endTime`, and the slot label. Clashes use the times, so the same check works for another slot length later. A morning booking does not block the afternoon of that pod. Overlapping times on the same pod are refused.

5. **Hosting of the prototype.** The front end is static files in `prototype/`, with no build step, so a static host can serve it. See the design note.

The 9 December draft asked whether the weekly number was a cap, and whether extra days needed approval. It is a baseline, not a hard stop. Extra days inside the cap are confirmed immediately. The draft also released provisional days automatically when a licence lapsed. That is reversed: the following month is kept for an admin to confirm or release.

## What counts as a day

The usage rule in the sample is `one-day`.

- A full day counts as one day.
- A morning or an afternoon counts as one day.
- Morning and afternoon on the same date count as one day, even if they are on different pods, as long as the times do not overlap.
- The two halves cannot overlap in time for the same member either. A full day already covers the afternoon, so a second pod that afternoon is refused.
- Saturday and Sunday count when the venue is open. This sample is open seven days, and the weekly maximum is 7, so a member can fill the whole week and no further day exists to book.
- Provisional days count towards the weekly maximum of 7. They do not count as baseline days or as extra days.

The weekly maximum and the extra-day maximum both apply. For a baseline of 2, five extra days reach exactly 7. For a baseline of 3, the weekly maximum of 7 is reached after four extra days, so the fifth extra day is still refused.

## Check order

Each request is one member, one space, one date, and one slot preset. The engine checks in this order and stops at the first refusal.

1. **The slot is valid.** It is one of the venue presets, and the times sit inside opening hours.
2. **The venue is open that weekday.**
3. **The member and the space exist, and the member has a licence.**
4. **A dedicated member does not book day by day.** Their own pod is already theirs. Another pod is not part of that licence.
5. **The space is not dedicated or held that day.** A dedicated term blocks every slot. A renewal hold blocks every slot unless an admin has released it.
6. **The pod is free for those times.** Any other booking that overlaps, including a provisional one, blocks the request. A morning left by someone else does not block the afternoon.
7. **The member is not already booked across those times,** including on another pod.
8. **The licence covers the date, or the date is a provisional hold in the following month.**
   - On or between the start and end dates: the licence is live that day. Continue to the quota check.
   - After the end date, but on or before the end of the following month, and the licence has not yet lapsed: save as provisional. Do not treat it as a baseline or extra day. The weekly maximum of 7 still applies.
   - After the end date once the licence has lapsed: refuse. Do not add a new day. Existing provisional days in that month stay where they are.
   - Before the start date, or after the following month: refuse.
9. **A trial is a single date.** A second date is refused. The other half of the same date is allowed and stays on the same status. A new trial booking is provisional until an admin confirms it.
10. **Flexi quota, for a new date inside the term.**
    - Count distinct dates already booked that week.
    - If this date is already one of them (the other half), keep the same status and do not use another day.
    - If the week would pass 7 days, refuse.
    - If the extra days would pass 5 above the baseline, refuse.
    - If the in-term days so far are under the baseline, confirm.
    - Otherwise confirm as an extra day.

Adding the other half of a day the member already has does not change the counts, and it keeps that day's status. A new day does not change the status of days already booked. Confirmed days fill the baseline. Further days are extra. If you cancel a confirmed day and that week still has an extra day, the earliest extra day becomes confirmed. Provisional and trial rows are left as they are. A provisional day an admin has confirmed, on a date outside the term, stays confirmed and does not fill the baseline.

## Statuses

| Status | Meaning |
|---|---|
| confirmed | Inside the term, within the baseline, or a trial or provisional day an admin has confirmed |
| extra | Inside the term, above the baseline, within both caps. Firm, no approval |
| provisional | A trial waiting on the admin, or a day in the month after the term end |
| cancelled | Cancelled by the member, or released or declined by the admin. The slot is free |
| Dedicated | Not a booking. The pod is inside a dedicated term |
| Held | Not a booking. The pod is inside a renewal hold |

## Worked example

Demo date: Friday 11 December 2026. Week on screen: Monday 14 December to Sunday 20 December 2026.

**Member A.** Flexi, baseline 2, term 1 December 2026 to 28 February 2027.

- Tuesday 15 December, D1, full day: confirmed (baseline day 1).
- Thursday 17 December, D2, full day: confirmed (baseline day 2).
- Friday 18 December, D4, full day: extra. The pod is free, the licence is live, and the week would be at 3 of 7 with 1 extra day, so it is confirmed straight away.

The December draft would have saved Friday as provisional. That is not the rule now.

**Member B.** Dedicated on D3, term 1 October 2026 to 31 March 2027. For the sample week, D3 is Dedicated on every day. The renewal hold is 1 April 2027 to 30 April 2027 (the day after the term through one calendar month after 31 March, which is 30 April). In that month the pod is Held. From 1 May 2027 it is free, unless the licence is renewed.

**Member C.** Flexi, baseline 3, term 14 October 2026 to 13 January 2027. From the demo date, 13 January is 33 days away, inside the 35-day heads-up. The licence is still live, so Member C can book up to and including 13 January. Tuesday, Thursday, and Saturday of the sample week are confirmed on D5 (3 of 3 baseline days).

**Member D.** Trial on Friday 18 December 2026 only. Morning on D6, 08:00 to 12:30, provisional. Afternoon on D6, 12:30 to 18:00, is free for someone else.

**Member E.** Flexi, baseline 2, term 1 September 2026 to 30 November 2026. The licence has lapsed. Two provisional full days were kept: Wednesday 16 December on D4, and Wednesday 23 December on D1. Both fall in the following month, 1 December to 30 December 2026. They still occupy the pod. Member E cannot book anything new. Admin can confirm or release each day.

## Edge cases

| Case | What happens |
|---|---|
| Licence ends mid-week (Member C ends Wednesday 13 January 2027) | The Monday to Sunday week still has the full baseline. Only dates on or before 13 January can be confirmed or extra. Thursday 14 January through 13 February can be provisional. After 13 February the date is refused. |
| Short first or last week | The quota is still the full baseline. The week is always Monday to Sunday, even if the term covers only part of it. |
| Half day, other half free | The other half stays bookable. The cell shows the two halves separately. |
| Same member, morning then afternoon | Allowed when the times do not overlap. Usage stays at one day. |
| Full day already booked that date | The afternoon overlaps, on the same pod or another. Refused. |
| Two people want the same slot | The first booking holds it, even if it is provisional. The second request is refused. There is nothing for an admin to pick between, because the overlap never lands. |
| Extra day past 5, or week past 7 | Refused, with the limit in plain words. Not saved as provisional. |
| Provisional day when the licence lapses | Kept if the date is in the month after the end. Listed for the admin with Confirm and Release. Not dropped on its own. |
| New booking after lapse | Refused, including the other half of a day that is already provisional. |
| Confirmed day after the end date | The member cannot create one. An admin can confirm a kept provisional day. That confirmation is deliberate, and the row then shows as confirmed. |
| Dedicated renewal hold | Day after the end date, through the same day-of-month one calendar month later. If that month is shorter, the hold ends on its last day. 31 March ends the term, so the hold runs to 30 April. |
| Admin releases the renewal hold | The days after the term become bookable. The term itself stays dedicated. |
| New dedicated licence where flexi days already exist | Not in this prototype yet. The rule is to show those clashes and wait. Do not move or cancel them in silence. |
| Heads-up | Live flexi or dedicated licence, end date within `nearingEndOfTermDays`, end date not yet past. A one-day trial is not listed. The banner does not block booking. |
| Past dates | The prototype does not lock them, so the sample can be used from the grid. A later version can refuse dates before today. |
| Demo date | The prototype reads `venue.demoDate` (11 December 2026) instead of the clock, so "lapsed" and "nearing the end" do not drift as the calendar moves. |

## Worked refusals

Plain wording the prototype uses, in short:

- D3 on 15 December: "D3 is dedicated to Member B until 31 March 2027."
- D3 on 15 April 2027: "D3 is in a renewal hold for Member B until 30 April 2027."
- Full day on D6 on 18 December: "Member D has the morning on D6 (08:00 to 12:30). The afternoon is still free."
- Member A booking the afternoon of 18 December on another pod: "You already have a full day on D4 that covers this time."
- Member E booking anything new: "This licence ended on 30 November 2026. New days cannot be booked."
- A third day for Member A in that week: it is not a refusal. It is an extra day, confirmed, and the text says how many days of 7 are now used.

## Not in this prototype

- No logins, and no real member data.
- No prices.
- An admin cannot yet add or end a licence in the screen. The clash rule above is still the rule for when that exists.
- Door access is out of scope.
- The only slot choices on screen are Full day, Morning, and Afternoon. The data model is already ready for other start and end times.
