# HubDesk design

HubDesk is a small booking app for a fixed set of spaces. Version one is a desk venue with six pods. The same engine is meant to work for another station-based venue, such as a six-station studio, by changing settings rather than rewriting the rules.

This note covers who uses it, the journeys, the data model, the venue settings, and the three screens. The checks, the caps, and the edge cases are in [rules.md](rules.md).

Nothing here is a real tenant. Sample people are Member A to Member E. Sample spaces are pods D1 to D6.

## Who uses it

- **Flexi member.** Books day by day while the licence is live. Each person has their own baseline number of days per week (at least 2). Further days in that week are extra days, up to the cap in the rules.
- **Dedicated member.** Has one pod for the whole term and does not book day by day. Everyone else sees that pod as dedicated, then as held for the renewal month.
- **Trial day.** A new customer books one day in advance, if a pod is free. It can be a half day. It stays provisional until an admin confirms it.
- **Admin.** Sees the week, the holds, licences that are nearing the end of term, provisional and trial requests, and provisional days kept after a licence has lapsed.

## Journeys

**Flexi, within the baseline.** The member opens the week, picks a free pod or a free half day, and chooses Full day, Morning, or Afternoon. If the slot is free and the licence is live, it is confirmed. A full day counts as 1 towards the baseline and a half day counts as 0.5.

**Flexi, extra day.** Once the baseline for that Monday to Sunday week is used, further time is still booked straight away, if a slot is free and the week stays within the cap. It is marked Extra, not sent for approval. A full day counts as 1. A morning or an afternoon counts as 0.5. Two half days count as 1, on the same date or on different dates.

**Flexi, after the term end.** A day after the end date, but inside the following month, is saved as provisional. It does not use a baseline day. An admin can confirm or release it. See the rules for what happens when the licence then lapses.

**Dedicated.** The member does not pick days. The pod shows as Dedicated on every day of the term, and as Held for one month after the end date, unless an admin releases that hold.

**Trial.** The customer books one date. A half day leaves the other half of that pod free. The request waits on the admin screen until it is confirmed or declined.

**Admin.** Works through four lists: licences nearing the end of term, provisional days kept on lapsed licences, dedicated and renewal holds, and provisional or trial requests.

## Data model

Venue-specific facts live in one settings object. The rules and the screens read that object.

- **Venue.** Name, the word for a space, opening hours, which weekdays are open, the week start day, the demo date for this prototype, the renewal hold, how long to keep lapsed provisional days, the heads-up window, the flexi caps, and the slot presets.
- **Space.** One bookable unit. In the sample, D1 to D6.
- **Member.** A label such as Member A, and their licences. No contact details.
- **Licence type.** Dedicated, Flexi, or Trial day. The type says whether the person books day by day, whether they have a baseline, and whether the space is held.
- **Licence.** Member, type, start date, end date, baseline days per week (flexi only), and the space it holds (dedicated only).
- **Booking.** Member, space, date, `startTime`, `endTime`, a slot label, and a status. Status is confirmed, extra, provisional, or cancelled. The times are the source of truth for clashes. The slot label is there so a screen can say Morning or Full day without guessing.
- **Hold.** A space blocked over a date range. Nobody books a hold. The rules create it from a dedicated licence: the term itself, then the renewal month. An admin can release the renewal month early.

### Slots in version one

Opening hours are 08:00 to 18:00. The split is 12:30.

| Slot | Label | startTime | endTime |
|---|---|---|---|
| full | Full day | 08:00 | 18:00 |
| morning | Morning | 08:00 | 12:30 |
| afternoon | Afternoon | 12:30 | 18:00 |

Morning ends at 12:30 and afternoon starts at 12:30, so the two do not overlap. A pod booked for the morning still has the afternoon free, and the other way round. A full day blocks both.

The screen offers these three presets. The stored booking still has start and end times, so a later preset (for example a class at a six-station studio) can be added in settings without a new booking shape.

## Venue settings

The sample file is [data/sample-data.json](../data/sample-data.json). The fields that retarget the app:

| Field | Sample | Role |
|---|---|---|
| name | Sample Venue | Shown in the header |
| spaceWord | pod | Used in sentences |
| openingHours | 08:00 to 18:00 | Bookings must sit inside this |
| openDays | Monday to Sunday | A closed weekday cannot be booked |
| weekStart | monday | The grid and the quota week |
| renewalHold | 1 month | Dedicated pod stays held this long after the term |
| lapsedProvisionalRetention | 1 month | How long provisional days are kept after a flexi term ends |
| nearingEndOfTermDays | 35 | Heads-up window for a live flexi or dedicated licence |
| usage.minBaselineDaysPerWeek | 2 | Smallest baseline a flexi licence should have |
| usage.maxExtraDaysPerWeek | 5 | Extra days above that person's baseline |
| usage.maxDaysPerWeek | 7 | Weekly cap, including baseline and extra |
| usage.halfDayCountsAs | 0.5 | A half day counts as 0.5; a full day counts as 1 |
| slotPresets | full, morning, afternoon | The choices in the booking panel |
| demoDate | 2026-12-11 | The prototype's "today", so the sample story stays still |
| sampleWeek | 2026-12-14 | The week the prototype opens on |

A six-station studio uses the same file shape. Set the space word to "station", list six stations, and keep or replace the slot presets. Bookings already store a start time, an end time, and a slot label. Version one of the screen only offers the three presets above. No real studio is named or configured here.

## Screens

The prototype has three tabs. Colours are backed up by words, so status is not colour alone.

| Status | Word on the cell | Colour |
|---|---|---|
| Free | Free | Green |
| Confirmed | Confirmed | Blue |
| Extra | Extra | Teal |
| Provisional | Provisional | Amber |
| Dedicated | Dedicated | Grey |
| Held | Held | Lilac, with a light stripe |

### Week grid

Six spaces by seven days, Monday to Sunday, with previous and next week. Each day cell is either one block (full day, dedicated, or held) or two halves (morning and afternoon).

Clicking a free day or a free half opens a booking panel for the member selected at the top. The panel offers Full day, Morning (08:00 to 12:30), and Afternoon (12:30 to 18:00). It runs the rules and explains a block or a status in plain words before anything is saved.

Sketch of the sample week (Monday 14 December 2026). "A extra" is a confirmed extra day. "E prov" is a provisional day kept after a lapsed licence. "D AM" is a provisional trial morning; the afternoon of that pod is free.

```
         Mon 14   Tue 15    Wed 16   Thu 17    Fri 18        Sat 19    Sun 20
D1       free     A conf    free     free      free          free      free
D2       free     free      free     A conf    free          free      free
D3       Dedicated to Member B all week (renewal hold starts 1 Apr 2027)
D4       free     free      E prov   free      A extra       free      free
D5       free     C conf    free     C conf    free          C conf    free
D6       free     free      free     free      D AM / PM free  free    free
```

### My week

For the selected member and the week on screen:

- Licence type, baseline days per week, term start and end.
- A banner when the licence is nearing its end, has lapsed, is a trial, or is dedicated.
- Usage for the week: baseline against the personal number, extra days, and the total out of 7.
- Bookings, with Cancel. Cancelling a confirmed booking can bring a later extra booking back into the baseline when the whole of that booking fits in the space left. Adding a booking does not change the status of bookings already saved.

### Admin

Four lists, not limited to the week on screen:

1. **Licences nearing the end of term.** A heads-up. The member can still book up to the end date.
2. **Lapsed-licence provisional bookings.** Provisional days in the month after the term end. They are not dropped automatically. Each row has Confirm and Release.
3. **Dedicated holds and renewal holds.** The term, the hold dates, and Release on the renewal hold.
4. **Provisional and trial requests.** Trial days, and provisional days placed after the term while the licence is still live. Confirm or Decline.

## Prototype

The clickable version is static HTML, CSS, and JavaScript in [prototype/](../prototype/), with no build step. It reads [data/sample-data.json](../data/sample-data.json). **Reset demo data** puts the sample back.

Serve the repository over HTTP and open `prototype/index.html`. The page treats 11 December 2026 as today, and opens on the week of 14 December 2026.

Sample data only. It can sit on a public static host, including GitHub Pages from the repository root. That keeps `docs/` as written notes and serves the prototype from `prototype/`. Turning that host on is a repository setting and is not part of this prototype.
