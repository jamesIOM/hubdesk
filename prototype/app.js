"use strict";

/*
 * HubDesk prototype. Reads venue settings and runs the booking rules.
 * No build step. Sample data only.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_KEYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function parts(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d, utc: new Date(Date.UTC(y, m - 1, d)) };
}

function isoFromDate(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(iso, days) {
  const p = parts(iso);
  return isoFromDate(new Date(Date.UTC(p.y, p.m - 1, p.d + days)));
}

function addMonths(iso, months) {
  const p = parts(iso);
  const index = p.m - 1 + months;
  const year = p.y + Math.floor(index / 12);
  const month = ((index % 12) + 12) % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(p.d, last);
  return isoFromDate(new Date(Date.UTC(year, month, day)));
}

function daysBetween(a, b) {
  const ms = Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z");
  return Math.round(ms / 86400000);
}

function dayKey(iso) {
  return DAY_KEYS[parts(iso).utc.getUTCDay()];
}

function startOfWeek(iso, weekStart) {
  const want = weekStart === "sunday" ? 0 : 1;
  const day = parts(iso).utc.getUTCDay();
  const delta = (day - want + 7) % 7;
  return addDays(iso, -delta);
}

function weekDates(weekStart) {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

function fmt(iso) {
  const p = parts(iso);
  return p.d + " " + MONTHS[p.m - 1] + " " + p.y;
}

function fmtLong(iso) {
  const p = parts(iso);
  return WEEKDAYS[p.utc.getUTCDay()] + " " + p.d + " " + MONTHS[p.m - 1] + " " + p.y;
}

function fmtShort(iso) {
  const p = parts(iso);
  return WEEKDAYS_SHORT[p.utc.getUTCDay()] + " " + p.d + " " + MONTHS_SHORT[p.m - 1];
}

function toMin(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function overlaps(aStart, aEnd, bStart, bEnd) {
  return toMin(aStart) < toMin(bEnd) && toMin(bStart) < toMin(aEnd);
}

function countNoun(n, singular, plural) {
  return n + " " + (n === 1 ? singular : plural);
}

function byId(list, id) {
  return list.find((item) => item.id === id) || null;
}

function memberById(data, id) {
  return byId(data.members, id);
}

function spaceById(data, id) {
  return byId(data.spaces, id);
}

function licenceType(data, id) {
  return byId(data.licenceTypes, id);
}

function isWithinTerm(licence, date) {
  return date >= licence.startDate && date <= licence.endDate;
}

function periodEnd(endDate, period) {
  if (!period || !period.length) return endDate;
  if (period.unit === "day") return addDays(endDate, period.length);
  return addMonths(endDate, period.length);
}

function retentionWindow(data, licence) {
  if (licence.type !== "flexi") return null;
  const period = data.venue.lapsedProvisionalRetention;
  return { start: addDays(licence.endDate, 1), end: periodEnd(licence.endDate, period) };
}

function renewalWindow(data, licence) {
  if (licence.type !== "dedicated" || licence.renewalHoldReleased) return null;
  const type = licenceType(data, licence.type);
  if (!type || !type.renewalHold) return null;
  const period = data.venue.renewalHold;
  if (!period || !period.length) return null;
  return {
    start: addDays(licence.endDate, 1),
    end: periodEnd(licence.endDate, period),
    spaceId: licence.spaceId
  };
}

function licenceForMember(data, memberId, date) {
  const list = data.licences.filter((l) => l.memberId === memberId);
  if (!list.length) return null;
  if (date) {
    const covering = list.find((l) => isWithinTerm(l, date));
    if (covering) return covering;
    const follow = list.find((l) => {
      const window = retentionWindow(data, l);
      return window && date >= window.start && date <= window.end;
    });
    if (follow) return follow;
  }
  return list.slice().sort((a, b) => b.endDate.localeCompare(a.endDate))[0];
}

function licenceForWeek(data, memberId, weekStart) {
  const list = data.licences.filter((l) => l.memberId === memberId);
  if (!list.length) return null;
  const weekEnd = addDays(weekStart, 6);
  const overlap = list.find((l) => l.startDate <= weekEnd && l.endDate >= weekStart);
  return overlap || list.slice().sort((a, b) => b.endDate.localeCompare(a.endDate))[0];
}

function phaseOf(data, licence) {
  const demo = data.venue.demoDate;
  if (demo < licence.startDate) return "upcoming";
  if (demo > licence.endDate) return "lapsed";
  if (licence.type !== "trial" && daysBetween(demo, licence.endDate) <= data.venue.nearingEndOfTermDays) {
    return "nearing";
  }
  return "active";
}

function activeBookings(data) {
  return data.bookings.filter((b) => b.status !== "cancelled");
}

function activeForMember(data, memberId) {
  return activeBookings(data).filter((b) => b.memberId === memberId);
}

function activeOn(data, spaceId, date) {
  return activeBookings(data).filter((b) => b.spaceId === spaceId && b.date === date);
}

function blockForSpace(data, spaceId, date) {
  for (const licence of data.licences) {
    if (licence.type !== "dedicated" || licence.spaceId !== spaceId) continue;
    if (isWithinTerm(licence, date)) return { kind: "dedicated", licence };
    const window = renewalWindow(data, licence);
    if (window && date >= window.start && date <= window.end) {
      return { kind: "held", licence, window };
    }
  }
  return null;
}

function partPresets(venue) {
  const open = venue.openingHours;
  return venue.slotPresets.filter((p) => !(p.startTime === open.start && p.endTime === open.end));
}

function slotLabel(data, booking) {
  const preset = data.venue.slotPresets.find((p) => p.id === booking.slot);
  return preset ? preset.label : booking.startTime + " to " + booking.endTime;
}

function shortSlot(preset) {
  if (preset.id === "morning") return "AM";
  if (preset.id === "afternoon") return "PM";
  return preset.label;
}

function statusWord(status) {
  if (status === "confirmed") return "Confirmed";
  if (status === "extra") return "Extra";
  if (status === "provisional") return "Provisional";
  if (status === "dedicated") return "Dedicated";
  if (status === "held") return "Held";
  return "Free";
}

function fail(code, title, detail) {
  return {
    ok: false,
    status: null,
    code,
    title,
    detail,
    preview: detail,
    resultTitle: title,
    resultDetail: detail
  };
}

function pass(spec) {
  return Object.assign({ ok: true, preview: spec.detail }, spec);
}

function freeParts(data, spaceId, date) {
  const bookings = activeOn(data, spaceId, date);
  return partPresets(data.venue).filter((part) => {
    return !bookings.some((b) => overlaps(b.startTime, b.endTime, part.startTime, part.endTime));
  });
}

function toHalves(days) {
  return Math.round(Number(days) * 2);
}

function formatDays(halves) {
  const n = Math.trunc(halves);
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 2);
  const text = abs % 2 ? whole + ".5" : String(whole);
  return n < 0 ? "-" + text : text;
}

function daysPhrase(halves) {
  const text = formatDays(halves);
  return text === "1" ? "1 day" : text + " days";
}

function presetHalves(data, preset) {
  const open = data.venue.openingHours;
  if (preset && preset.startTime === open.start && preset.endTime === open.end) return 2;
  return 1;
}

function bookingHalves(data, booking) {
  const preset = data.venue.slotPresets.find((p) => p.id === booking.slot);
  if (preset) return presetHalves(data, preset);
  if (booking.slot === "morning" || booking.slot === "afternoon") return 1;
  return 2;
}

function sumHalves(data, bookings) {
  return bookings.reduce((total, booking) => total + bookingHalves(data, booking), 0);
}

function slotSizePhrase(preset) {
  if (preset.id === "morning") return "morning";
  if (preset.id === "afternoon") return "afternoon";
  return "full day";
}

function weekSnapshot(data, memberId, date) {
  const weekStart = startOfWeek(date, data.venue.weekStart);
  const weekEnd = addDays(weekStart, 6);
  const licence = licenceForMember(data, memberId, date);
  const mine = activeForMember(data, memberId).filter((b) => b.date >= weekStart && b.date <= weekEnd);
  const inTerm = mine.filter((b) => {
    return licence && isWithinTerm(licence, b.date) && (b.status === "confirmed" || b.status === "extra");
  });
  return {
    weekStart,
    weekEnd,
    licence,
    mine,
    inTerm,
    capH: sumHalves(data, mine),
    inH: sumHalves(data, inTerm)
  };
}

function assess(data, request) {
  const venue = data.venue;
  const preset = venue.slotPresets.find((p) => p.id === request.slotId);
  if (!preset) return fail("unknown-slot", "Unknown slot", "Choose a full day, a morning, or an afternoon.");
  const open = venue.openingHours;
  if (toMin(preset.startTime) < toMin(open.start) || toMin(preset.endTime) > toMin(open.end) || toMin(preset.startTime) >= toMin(preset.endTime)) {
    return fail("outside-hours", "Outside opening hours", "That slot sits outside opening hours, " + open.start + " to " + open.end + ".");
  }

  const date = request.date;
  if (!venue.openDays.includes(dayKey(date))) {
    return fail("closed", "Venue closed", "The venue is closed on " + fmtLong(date) + ".");
  }

  const member = memberById(data, request.memberId);
  if (!member) return fail("no-member", "No member", "Choose a member first.");
  const space = spaceById(data, request.spaceId);
  if (!space) return fail("no-space", "No pod", "That " + (venue.spaceWord || "space") + " is not on the list.");

  const licence = licenceForMember(data, member.id, date);
  if (!licence) return fail("no-licence", "No licence", member.name + " has no licence on file.");

  if (licence.type === "dedicated") {
    const ownerSpace = spaceById(data, licence.spaceId);
    const hold = renewalWindow(data, licence);
    const holdText = hold
      ? " After the term it stays held until " + fmt(hold.end) + " unless an admin releases the hold."
      : " The renewal hold has been released, so days after the term are no longer held.";
    if (licence.spaceId === space.id) {
      return fail(
        "dedicated-own",
        "This pod is already yours",
        space.name + " is your dedicated pod from " + fmt(licence.startDate) + " to " + fmt(licence.endDate) + ". You do not book it day by day." + holdText
      );
    }
    return fail(
      "dedicated-other",
      "Dedicated licence",
      "Your licence holds " + (ownerSpace ? ownerSpace.name : licence.spaceId) + " for the whole term, so you do not book other " + venue.spaceWordPlural + " day by day."
    );
  }

  const block = blockForSpace(data, space.id, date);
  if (block) {
    const owner = memberById(data, block.licence.memberId);
    if (block.kind === "dedicated") {
      return fail(
        "space-dedicated",
        "Pod dedicated",
        space.name + " is dedicated to " + owner.name + " until " + fmt(block.licence.endDate) + ". It is not open for day bookings."
      );
    }
    return fail(
      "space-held",
      "Renewal hold",
      space.name + " is in a renewal hold for " + owner.name + " until " + fmt(block.window.end) + ". It stays blocked in case that licence is renewed."
    );
  }

  const podClash = activeOn(data, space.id, date).find((b) => overlaps(b.startTime, b.endTime, preset.startTime, preset.endTime));
  if (podClash) {
    const who = memberById(data, podClash.memberId);
    const label = slotLabel(data, podClash).toLowerCase();
    if (podClash.memberId === member.id) {
      return fail(
        "overlap-self",
        "You already have this time",
        "You already have the " + label + " on " + space.name + " (" + podClash.startTime + " to " + podClash.endTime + "). Cancel it first if you want a different slot."
      );
    }
    const free = freeParts(data, space.id, date);
    let detail = who.name + " has the " + label + " on " + space.name + " (" + podClash.startTime + " to " + podClash.endTime + ").";
    if (free.length) {
      detail += " Still free: " + free.map((p) => p.label.toLowerCase() + " (" + p.startTime + " to " + p.endTime + ")").join(", ") + ".";
    }
    return fail("overlap", "That time is taken", detail);
  }

  if (licence.type === "flexi" && !(venue.demoDate > licence.endDate)) {
    const capBlock = weekCapFailure(data, member, date, preset);
    if (capBlock) return capBlock;
  }

  const ownClash = activeForMember(data, member.id).find((b) => b.date === date && overlaps(b.startTime, b.endTime, preset.startTime, preset.endTime));
  if (ownClash) {
    const where = spaceById(data, ownClash.spaceId);
    return fail(
      "member-overlap",
      "You already have this time",
      "You already have the " + slotLabel(data, ownClash).toLowerCase() + " on " + where.name + " (" + ownClash.startTime + " to " + ownClash.endTime + "). That covers this request."
    );
  }

  const lapsed = venue.demoDate > licence.endDate;
  const inTerm = isWithinTerm(licence, date);
  const window = retentionWindow(data, licence);
  const sameDay = activeForMember(data, member.id).filter((b) => b.date === date);

  if (licence.type === "flexi" && lapsed) {
    const until = window ? fmt(window.end) : fmt(licence.endDate);
    return fail(
      "lapsed",
      "Licence ended",
      "This licence ended on " + fmt(licence.endDate) + ". New days cannot be booked. Provisional days already held until " + until + " stay on the admin report until they are confirmed or released."
    );
  }

  if (!inTerm) {
    if (licence.type === "trial") {
      return fail("trial-date", "Outside the trial day", "A trial day can only be used on " + fmtLong(licence.startDate) + ".");
    }
    if (window && date >= window.start && date <= window.end && !lapsed) {
      return decideQuota(data, member, licence, space, date, preset, { postTerm: true });
    }
    if (date < licence.startDate) {
      return fail("too-early", "Licence not started", "This licence starts on " + fmt(licence.startDate) + ", so this day is too early.");
    }
    const until = window ? fmt(window.end) : fmt(licence.endDate);
    return fail(
      "after-window",
      "Outside the following month",
      "This licence runs to " + fmt(licence.endDate) + ". A day after that can only be held as provisional until " + until + "."
    );
  }

  if (licence.type === "trial") {
    return decideTrial(data, member, licence, space, date, preset, sameDay);
  }

  return decideQuota(data, member, licence, space, date, preset, { postTerm: false });
}

function decideTrial(data, member, licence, space, date, preset, sameDay) {
  const type = licenceType(data, licence.type);
  const maxDates = type && type.maxDays ? type.maxDays : 1;
  const mine = activeForMember(data, member.id).filter((b) => b.licenceId === licence.id);
  const dates = [...new Set(mine.map((b) => b.date))];
  const others = dates.filter((d) => d !== date);
  if (others.length >= maxDates || (!dates.includes(date) && dates.length >= maxDates)) {
    return fail("trial-used", "Trial already used", "A trial covers one day, and you already have " + fmtLong(others[0] || dates[0]) + ".");
  }
  if (sameDay.length) {
    const status = sameDay[0].status;
    return pass({
      status,
      code: "trial-same-day",
      title: "Same trial day",
      detail: "This is the other half of your trial day, so it is still the one trial date. It stays " + statusWord(status).toLowerCase() + ".",
      resultTitle: "Trial day updated",
      resultDetail: "The other half of the trial on " + space.name + " for " + fmtLong(date) + " is saved as " + statusWord(status).toLowerCase() + "."
    });
  }
  return pass({
    status: "provisional",
    code: "trial",
    title: "Trial day",
    detail: "This trial day will stay provisional until an admin confirms it. A morning or an afternoon still leaves the other half of the pod free.",
    resultTitle: "Trial day saved",
    resultDetail: "Trial day saved on " + space.name + " for " + fmtLong(date) + ", " + preset.label.toLowerCase() + " (" + preset.startTime + " to " + preset.endTime + "). It stays provisional until an admin confirms it."
  });
}

function weekCapFailure(data, member, date, preset) {
  const maxH = toHalves(data.venue.usage.maxDaysPerWeek);
  const add = presetHalves(data, preset);
  const snap = weekSnapshot(data, member.id, date);
  const nextCap = snap.capH + add;
  if (nextCap <= maxH) return null;
  let detail = "You have " + daysPhrase(snap.capH) + " booked in the week of " + fmt(snap.weekStart) + ". The maximum is " + formatDays(maxH) + ". This " + slotSizePhrase(preset) + " would make " + formatDays(nextCap) + ", which is over the limit.";
  if (add > 1 && snap.capH + 1 <= maxH) {
    detail += " A morning or an afternoon is 0.5 and would still fit.";
  }
  return fail("week-cap", "Weekly maximum reached", detail);
}

function decideQuota(data, member, licence, space, date, preset, opts) {
  const usage = data.venue.usage;
  const maxH = toHalves(usage.maxDaysPerWeek);
  const maxExtraH = toHalves(usage.maxExtraDaysPerWeek);
  const baselineH = toHalves(licence.baselineDaysPerWeek || 0);
  const add = presetHalves(data, preset);
  const snap = weekSnapshot(data, member.id, date);
  const nextCap = snap.capH + add;
  const size = slotSizePhrase(preset);
  const capped = weekCapFailure(data, member, date, preset);
  if (capped) return capped;

  if (opts.postTerm) {
    const window = retentionWindow(data, licence);
    const total = formatDays(nextCap) + " of " + formatDays(maxH);
    return pass({
      status: "provisional",
      code: "post-term",
      title: "Provisional, after the term",
      detail: fmt(date) + " is after the term end (" + fmt(licence.endDate) + "). This " + size + " will be saved as provisional until " + fmt(window.end) + ". It does not use a baseline day. You would be at " + total + " days this week.",
      resultTitle: "Provisional day saved",
      resultDetail: "Saved as provisional on " + space.name + " for " + fmtLong(date) + ". The day is after the term end (" + fmt(licence.endDate) + ") and is held until " + fmt(window.end) + ". You are at " + total + " days this week."
    });
  }

  const nextIn = snap.inH + add;
  const room = Math.max(0, baselineH - snap.inH);
  const nextExtra = Math.max(0, nextIn - baselineH);
  if (nextExtra > maxExtraH) {
    let detail = "You can add up to " + daysPhrase(maxExtraH) + " on top of your baseline of " + formatDays(baselineH) + ". This " + size + " would make " + formatDays(nextExtra) + " extra, which is over that limit.";
    const halfExtra = Math.max(0, snap.inH + 1 - baselineH);
    if (add > 1 && halfExtra <= maxExtraH && snap.capH + 1 <= maxH) {
      detail += " A morning or an afternoon is 0.5 and would still fit.";
    }
    detail += " This day was not saved.";
    return fail("extra-cap", "Extra day limit reached", detail);
  }

  const baseUsed = Math.min(baselineH, nextIn);
  const basePhrase = formatDays(baseUsed) + " of " + formatDays(baselineH);
  const totalPhrase = formatDays(nextCap) + " of " + formatDays(maxH);
  const where = space.name + " for " + fmtLong(date);

  if (room > 0 && add <= room) {
    return pass({
      status: "confirmed",
      code: "baseline",
      title: "Confirmed",
      detail: "This " + size + " is " + daysPhrase(add) + ". It is within your baseline of " + formatDays(baselineH) + ", so it will be confirmed. You would be at " + basePhrase + " baseline days, and " + totalPhrase + " days this week.",
      resultTitle: "Day confirmed",
      resultDetail: "Confirmed on " + where + ". This " + size + " is within your baseline of " + formatDays(baselineH) + ". You are at " + basePhrase + " baseline days, and " + totalPhrase + " days this week."
    });
  }

  if (room > 0 && add > room) {
    return pass({
      status: "extra",
      code: "extra",
      title: "Extra day",
      detail: "This " + size + " is " + daysPhrase(add) + ". It finishes your baseline of " + formatDays(baselineH) + " and adds " + formatDays(add - room) + " as an extra day. You would be at " + basePhrase + " baseline days, " + formatDays(nextExtra) + " extra, and " + totalPhrase + " days this week.",
      resultTitle: "Extra day booked",
      resultDetail: "Extra day booked on " + where + ". It finishes your baseline of " + formatDays(baselineH) + " and adds " + formatDays(add - room) + " as an extra day. You are at " + basePhrase + " baseline days, " + formatDays(nextExtra) + " extra, and " + totalPhrase + " days this week."
    });
  }

  return pass({
    status: "extra",
    code: "extra",
    title: "Extra day",
    detail: "Your baseline of " + formatDays(baselineH) + " days is already used. This " + size + " is " + daysPhrase(add) + " of extra time, and it is confirmed straight away. You would be at " + formatDays(nextExtra) + " extra, and " + totalPhrase + " days this week.",
    resultTitle: "Extra day booked",
    resultDetail: "Extra day booked on " + where + ". Your baseline of " + formatDays(baselineH) + " was already used, so this " + size + " is confirmed as extra. You are at " + formatDays(nextExtra) + " extra, and " + totalPhrase + " days this week."
  });
}

function byBookedOrder(a, b) {
  return a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.id.localeCompare(b.id);
}

function normalise(data) {
  for (const licence of data.licences) {
    if (licence.type !== "flexi") continue;
    const baselineH = toHalves(licence.baselineDaysPerWeek || 0);
    const rows = data.bookings.filter((b) => {
      return b.licenceId === licence.id && (b.status === "confirmed" || b.status === "extra") && isWithinTerm(licence, b.date);
    });
    const groups = new Map();
    for (const booking of rows) {
      const key = startOfWeek(booking.date, data.venue.weekStart);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(booking);
    }
    for (const group of groups.values()) {
      const confirmed = group.filter((b) => b.status === "confirmed").sort(byBookedOrder);
      const extra = group.filter((b) => b.status !== "confirmed").sort(byBookedOrder);
      const confirmedHalves = () => sumHalves(data, confirmed);
      while (confirmed.length && confirmedHalves() > baselineH) {
        const latest = confirmed.pop();
        latest.status = "extra";
        extra.push(latest);
      }
      extra.sort(byBookedOrder);
      while (extra.length && confirmedHalves() + bookingHalves(data, extra[0]) <= baselineH) {
        const next = extra.shift();
        next.status = "confirmed";
        confirmed.push(next);
      }
    }
  }
  return data;
}

function nextBookingId(data) {
  const ids = new Set(data.bookings.map((b) => b.id));
  let n = data.bookings.length + 1;
  let id = "bkg-" + n;
  while (ids.has(id)) {
    n += 1;
    id = "bkg-" + n;
  }
  return id;
}

function commitBooking(data, request) {
  const assessment = assess(data, request);
  if (!assessment.ok) return assessment;
  const preset = data.venue.slotPresets.find((p) => p.id === request.slotId);
  const licence = licenceForMember(data, request.memberId, request.date);
  data.bookings.push({
    id: nextBookingId(data),
    memberId: request.memberId,
    licenceId: licence.id,
    spaceId: request.spaceId,
    date: request.date,
    startTime: preset.startTime,
    endTime: preset.endTime,
    slot: preset.id,
    status: assessment.status
  });
  normalise(data);
  return assessment;
}

function cancelBooking(data, id) {
  const booking = byId(data.bookings, id);
  if (!booking || booking.status === "cancelled") return null;
  booking.status = "cancelled";
  normalise(data);
  return booking;
}

function confirmBooking(data, id) {
  const booking = byId(data.bookings, id);
  if (!booking || booking.status !== "provisional") return null;
  booking.status = "confirmed";
  normalise(data);
  return booking;
}

function lapsedProvisionals(data) {
  const demo = data.venue.demoDate;
  const rows = [];
  for (const booking of data.bookings) {
    if (booking.status !== "provisional") continue;
    const licence = byId(data.licences, booking.licenceId);
    if (!licence || licence.type === "trial") continue;
    if (demo <= licence.endDate) continue;
    const window = retentionWindow(data, licence);
    if (!window || booking.date < window.start || booking.date > window.end) continue;
    rows.push({ booking, licence, window });
  }
  rows.sort((a, b) => a.booking.date.localeCompare(b.booking.date) || a.booking.spaceId.localeCompare(b.booking.spaceId));
  return rows;
}

function openRequests(data) {
  const lapsedIds = new Set(lapsedProvisionals(data).map((row) => row.booking.id));
  return data.bookings
    .filter((b) => b.status === "provisional" && !lapsedIds.has(b.id))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.spaceId.localeCompare(b.spaceId));
}

function nearingLicences(data) {
  return data.licences
    .filter((licence) => phaseOf(data, licence) === "nearing")
    .slice()
    .sort((a, b) => a.endDate.localeCompare(b.endDate));
}

function usageFor(data, memberId, weekStart) {
  const licence = licenceForWeek(data, memberId, weekStart);
  const weekEnd = addDays(weekStart, 6);
  const mine = activeForMember(data, memberId).filter((b) => b.date >= weekStart && b.date <= weekEnd);
  const inTerm = mine.filter((b) => {
    return licence && isWithinTerm(licence, b.date) && (b.status === "confirmed" || b.status === "extra");
  });
  const inH = sumHalves(data, inTerm);
  const totalH = sumHalves(data, mine);
  const baselineH = toHalves(licence && licence.baselineDaysPerWeek ? licence.baselineDaysPerWeek : 0);
  const maxH = toHalves(data.venue.usage.maxDaysPerWeek);
  const maxExtraH = toHalves(data.venue.usage.maxExtraDaysPerWeek);
  return {
    licence,
    total: formatDays(totalH),
    maxDays: formatDays(maxH),
    baseline: formatDays(baselineH),
    baselineUsed: formatDays(Math.min(baselineH, inH)),
    extraUsed: formatDays(Math.max(0, inH - baselineH)),
    maxExtra: formatDays(maxExtraH),
    provisional: formatDays(Math.max(0, totalH - inH))
  };
}

function explainOccupancy(data, spaceId, date, memberId) {
  const block = blockForSpace(data, spaceId, date);
  if (!block) return null;
  const space = spaceById(data, spaceId);
  const owner = memberById(data, block.licence.memberId);
  if (block.kind === "dedicated") {
    if (owner.id === memberId) {
      return {
        title: "This pod is already yours",
        detail: space.name + " is your dedicated pod from " + fmt(block.licence.startDate) + " to " + fmt(block.licence.endDate) + ". You do not book it day by day."
      };
    }
    return {
      title: "Pod dedicated",
      detail: space.name + " is dedicated to " + owner.name + " until " + fmt(block.licence.endDate) + ". It is not open for day bookings."
    };
  }
  return {
    title: "Renewal hold",
    detail: space.name + " is in a renewal hold for " + owner.name + " until " + fmt(block.window.end) + ". It stays blocked in case that licence is renewed."
  };
}

const api = {
  addDays,
  addMonths,
  daysBetween,
  startOfWeek,
  overlaps,
  toMin,
  assess,
  normalise,
  commitBooking,
  cancelBooking,
  confirmBooking,
  blockForSpace,
  renewalWindow,
  retentionWindow,
  lapsedProvisionals,
  openRequests,
  nearingLicences,
  usageFor,
  phaseOf,
  licenceForMember,
  fmt,
  fmtLong,
  formatDays
};

const state = {
  data: null,
  original: null,
  tab: "grid",
  memberId: "member-a",
  weekStart: "2026-12-14",
  notice: "",
  pendingCancelId: null,
  modal: null
};

function el(tag, props, children) {
  const node = document.createElement(tag);
  if (props) {
    Object.keys(props).forEach((key) => {
      const value = props[key];
      if (value == null || value === false) return;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key === "hidden") node.hidden = !!value;
      else if (key === "checked") node.checked = value === true || value === "checked";
      else node.setAttribute(key, value);
    });
  }
  const list = Array.isArray(children) ? children : children == null ? [] : [children];
  list.forEach((child) => {
    if (child == null || child === false) return;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  });
  return node;
}

function setNotice(text) {
  state.notice = text || "";
  const node = document.getElementById("notice");
  if (!node) return;
  node.textContent = state.notice;
  node.hidden = !state.notice;
}

function render() {
  const app = document.getElementById("app");
  app.replaceChildren();
  document.querySelectorAll(".tab").forEach((tab) => {
    const on = tab.dataset.tab === state.tab;
    tab.classList.toggle("is-active", on);
    tab.setAttribute("aria-selected", on ? "true" : "false");
  });
  setNotice(state.notice);
  if (state.tab === "grid") app.append(renderGrid());
  else if (state.tab === "mine") app.append(renderMine());
  else app.append(renderAdmin());
  renderModal();
}

function renderGrid() {
  const data = state.data;
  const wrap = el("section");
  const days = weekDates(state.weekStart);
  const end = days[6];
  wrap.append(el("div", { class: "week-head" }, [
    el("div", {}, [
      el("h2", { text: fmtLong(state.weekStart) + " to " + fmtLong(end) })
    ]),
    el("div", { class: "week-nav" }, [
      el("button", { type: "button", class: "btn btn-line", "data-action": "prev-week", text: "Previous week" }),
      el("button", { type: "button", class: "btn btn-line", "data-action": "next-week", text: "Next week" }),
      el("button", { type: "button", class: "btn btn-line", "data-action": "sample-week", text: "Sample week" }),
      el("div", { class: "jump" }, [
        el("label", { for: "week-date", text: "Jump to" }),
        el("input", { id: "week-date", type: "date", value: state.weekStart })
      ])
    ])
  ]));
  wrap.append(el("p", { class: "usage-strip", text: usageSentence(data, state.memberId, state.weekStart) }));

  const legend = el("ul", { class: "legend" });
  [
    ["slot-free", "Free"],
    ["slot-confirmed", "Full day confirmed"],
    ["slot-extra", "Extra day"],
    ["slot-provisional", "Provisional"],
    ["slot-dedicated", "Dedicated"],
    ["slot-held", "Held"]
  ].forEach(([cls, label]) => {
    legend.append(el("li", {}, [el("span", { class: "swatch " + cls }), label]));
  });
  wrap.append(legend);
  const morning = data.venue.slotPresets.find((p) => p.id === "morning");
  const afternoon = data.venue.slotPresets.find((p) => p.id === "afternoon");
  wrap.append(el("p", {
    class: "lede",
    text: "Morning is " + morning.startTime + " to " + morning.endTime + ". Afternoon is " + afternoon.startTime + " to " + afternoon.endTime + ". Each half counts as 0.5 of a day. A booked morning leaves the afternoon free."
  }));

  const table = el("table", { class: "week-table" });
  const caption = el("caption", { class: "sr-only", text: "Pods by day for the week of " + fmtLong(state.weekStart) });
  caption.style.position = "absolute";
  caption.style.width = "1px";
  caption.style.height = "1px";
  caption.style.overflow = "hidden";
  caption.style.clip = "rect(0 0 0 0)";
  table.append(caption);

  const head = el("thead");
  const headRow = el("tr");
  headRow.append(el("th", { class: "pod", scope: "col", text: "Pod" }));
  days.forEach((date) => {
    const demo = date === data.venue.demoDate;
    const cell = el("th", { scope: "col", class: demo ? "is-demo" : "" });
    cell.append(el("span", { class: "dow", text: WEEKDAYS_SHORT[parts(date).utc.getUTCDay()] }));
    cell.append(document.createTextNode(parts(date).d + " " + MONTHS_SHORT[parts(date).m - 1]));
    headRow.append(cell);
  });
  head.append(headRow);
  table.append(head);

  const body = el("tbody");
  data.spaces.forEach((space) => {
    const row = el("tr");
    row.append(el("th", { class: "pod-name", scope: "row", text: space.name }));
    days.forEach((date) => row.append(renderCell(data, space, date)));
    body.append(row);
  });
  table.append(body);
  wrap.append(el("div", { class: "week-scroll" }, table));
  return wrap;
}

function usageSentence(data, memberId, weekStart) {
  const member = memberById(data, memberId);
  const usage = usageFor(data, memberId, weekStart);
  const licence = usage.licence;
  if (!licence) return member.name + " has no licence.";
  const type = licenceType(data, licence.type);
  if (licence.type === "dedicated") {
    const space = spaceById(data, licence.spaceId);
    return member.name + ", " + type.label + " on " + space.name + ". No day-by-day booking. Term " + fmt(licence.startDate) + " to " + fmt(licence.endDate) + ".";
  }
  if (licence.type === "trial") {
    return member.name + ", trial day on " + fmtLong(licence.startDate) + ". One day only, provisional until an admin confirms it.";
  }
  return member.name + ", " + type.label + ", baseline " + licence.baselineDaysPerWeek + ". This week: baseline " + usage.baselineUsed + " of " + usage.baseline + ", extra " + usage.extraUsed + ", total " + usage.total + " of " + usage.maxDays + ".";
}

function renderCell(data, space, date) {
  const td = el("td");
  const block = blockForSpace(data, space.id, date);
  if (block) {
    const owner = memberById(data, block.licence.memberId);
    const kind = block.kind === "held" ? "held" : "dedicated";
    const word = kind === "held" ? "Held" : "Dedicated";
    td.append(slotButton({
      single: true,
      cls: "slot-" + kind,
      action: "inspect-block",
      spaceId: space.id,
      date,
      label: word + " " + owner.name,
      lines: [word, owner.name],
      aria: space.name + ", " + fmtLong(date) + ", full day, " + word.toLowerCase() + " for " + owner.name
    }));
    return td;
  }

  const bookings = activeOn(data, space.id, date);
  const partsOnly = partPresets(data.venue);
  const spanning = bookings.find((b) => partsOnly.every((p) => overlaps(b.startTime, b.endTime, p.startTime, p.endTime)));
  if (spanning || bookings.some((b) => b.slot === "full")) {
    const booking = spanning || bookings.find((b) => b.slot === "full");
    td.append(bookingButton(data, space, date, booking, true));
    return td;
  }

  const halves = el("div", { class: "halves" });
  partsOnly.forEach((part) => {
    const booking = bookings.find((b) => overlaps(b.startTime, b.endTime, part.startTime, part.endTime));
    if (booking) halves.append(bookingButton(data, space, date, booking, false, part));
    else {
      halves.append(slotButton({
        cls: "slot-free",
        action: "open-book",
        spaceId: space.id,
        date,
        slotId: part.id,
        lines: [shortSlot(part) + " free"],
        aria: space.name + ", " + fmtLong(date) + ", " + part.label.toLowerCase() + ", free"
      }));
    }
  });
  td.append(halves);
  return td;
}

function bookingButton(data, space, date, booking, single, part) {
  const who = memberById(data, booking.memberId);
  const word = statusWord(booking.status);
  const lines = part
    ? [shortSlot(part) + " " + who.name, word]
    : [who.name, word];
  const ariaPart = part ? part.label.toLowerCase() : "full day";
  return slotButton({
    single,
    cls: "slot-" + booking.status,
    action: "inspect-booking",
    bookingId: booking.id,
    lines,
    aria: space.name + ", " + fmtLong(date) + ", " + ariaPart + ", " + who.name + ", " + word.toLowerCase()
  });
}

function slotButton(opts) {
  const button = el("button", {
    type: "button",
    class: "slot " + opts.cls + (opts.single ? " single" : ""),
    "data-action": opts.action,
    "data-space": opts.spaceId || "",
    "data-date": opts.date || "",
    "data-slot": opts.slotId || "",
    "data-id": opts.bookingId || "",
    "aria-label": opts.aria
  });
  opts.lines.forEach((line, index) => {
    button.append(el("span", { class: index === 0 ? "who" : "state", text: line }));
  });
  return button;
}

function renderMine() {
  const data = state.data;
  const member = memberById(data, state.memberId);
  const usage = usageFor(data, state.memberId, state.weekStart);
  const licence = usage.licence;
  const type = licence ? licenceType(data, licence.type) : null;
  const panel = el("section", { class: "panel" });
  panel.append(el("h2", { text: "My week" }));
  panel.append(el("p", { class: "lede", text: member.name + ", " + fmtLong(state.weekStart) + " to " + fmtLong(addDays(state.weekStart, 6)) }));

  if (!licence) {
    panel.append(el("p", { text: "No licence on file." }));
    return panel;
  }

  const facts = [type.label];
  if (licence.type === "flexi") facts.push("Baseline " + licence.baselineDaysPerWeek + " days a week");
  if (licence.type === "dedicated") facts.push("Pod " + licence.spaceId);
  facts.push("Term " + fmt(licence.startDate) + " to " + fmt(licence.endDate));
  panel.append(el("p", { text: facts.join(". ") + "." }));
  const banner = bannerFor(data, licence, member);
  if (banner) panel.append(banner);

  if (licence.type === "flexi") {
    const stats = el("div", { class: "stats" });
    stats.append(stat(usage.baselineUsed + " of " + usage.baseline, "Baseline days"));
    stats.append(stat(String(usage.extraUsed), "Extra days (up to " + usage.maxExtra + ")"));
    stats.append(stat(usage.total + " of " + usage.maxDays, "Days this week"));
    panel.append(stats);
    let hint = "A morning or an afternoon counts as 0.5 of a day. Two half days count as 1, on the same date or on different dates. The week cannot pass " + usage.maxDays + " days.";
    if (usage.provisional !== "0") hint += " Provisional time this week: " + usage.provisional + " days. That counts towards the weekly maximum, not towards the baseline.";
    panel.append(el("p", { class: "hint", text: hint }));
  } else if (licence.type === "dedicated") {
    const hold = renewalWindow(data, licence);
    const holdEnd = hold ? fmt(hold.end) : "released";
    panel.append(el("p", { class: "hint", text: "This pod is not booked day by day. Renewal hold: " + holdEnd + "." }));
  }

  const weekEnd = addDays(state.weekStart, 6);
  const mine = activeForMember(data, member.id)
    .filter((b) => b.date >= state.weekStart && b.date <= weekEnd)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  panel.append(el("h3", { text: "Bookings this week" }));
  panel.append(bookingList(data, mine, "Nothing booked this week. Use the week grid to book a free day or a free half day."));

  const outside = activeForMember(data, member.id)
    .filter((b) => b.status === "provisional" && (b.date < state.weekStart || b.date > weekEnd))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  if (outside.length) {
    panel.append(el("h3", { text: "Other provisional days", style: "margin-top:1rem" }));
    panel.append(bookingList(data, outside, ""));
  }
  return panel;
}

function stat(value, label) {
  return el("div", { class: "stat" }, [el("b", { text: value }), el("span", { class: "hint", text: label })]);
}

function bannerFor(data, licence, member) {
  const phase = phaseOf(data, licence);
  if (licence.type === "trial") {
    return el("div", { class: "banner banner-info", text: "Trial day on " + fmtLong(licence.startDate) + ". It stays provisional until an admin confirms it." });
  }
  if (phase === "nearing") {
    const left = daysBetween(data.venue.demoDate, licence.endDate);
    return el("div", {
      class: "banner banner-nearing",
      text: "Heads-up: this licence ends on " + fmt(licence.endDate) + " (" + countNoun(left, "day", "days") + " from the demo date). Days up to the end date can still be booked."
    });
  }
  if (phase === "lapsed") {
    const window = retentionWindow(data, licence);
    const until = window ? fmt(window.end) : fmt(licence.endDate);
    return el("div", {
      class: "banner banner-lapsed",
      text: "This licence ended on " + fmt(licence.endDate) + ". New bookings are blocked. Provisional days in the following month are kept until " + until + " for an admin to confirm or release."
    });
  }
  if (licence.type === "dedicated") {
    return el("div", { class: "banner banner-info", text: member.name + " holds " + licence.spaceId + " from " + fmt(licence.startDate) + " to " + fmt(licence.endDate) + "." });
  }
  if (phase === "upcoming") {
    return el("div", { class: "banner banner-info", text: "This licence starts on " + fmt(licence.startDate) + "." });
  }
  return null;
}

function bookingList(data, bookings, emptyText) {
  if (!bookings.length) return el("p", { class: "empty", text: emptyText });
  const list = el("ul", { class: "booking-list" });
  bookings.forEach((booking) => {
    const space = spaceById(data, booking.spaceId);
    const item = el("li");
    const text = el("div");
    text.append(el("strong", { text: fmtLong(booking.date) }));
    text.append(el("div", { class: "hint", text: space.name + ", " + slotLabel(data, booking) + ", " + booking.startTime + " to " + booking.endTime }));
    item.append(text);
    const actions = el("div", { class: "row-actions" });
    actions.append(el("span", { class: "tag tag-" + booking.status, text: statusWord(booking.status) }));
    if (state.pendingCancelId === booking.id) {
      const ask = el("div", { class: "confirm-line" });
      ask.append(el("span", { text: "Cancel this booking?" }));
      ask.append(el("button", { type: "button", class: "btn btn-small btn-danger", "data-action": "do-cancel", "data-id": booking.id, text: "Yes, cancel" }));
      ask.append(el("button", { type: "button", class: "btn btn-small btn-line", "data-action": "keep-booking", text: "Keep" }));
      actions.append(ask);
    } else {
      actions.append(el("button", { type: "button", class: "btn btn-small btn-danger", "data-action": "ask-cancel", "data-id": booking.id, text: "Cancel" }));
    }
    item.append(actions);
    list.append(item);
  });
  return list;
}

function renderAdmin() {
  const data = state.data;
  const stack = el("div", { class: "stack" });
  stack.append(renderNearing(data));
  stack.append(renderLapsed(data));
  stack.append(renderHolds(data));
  stack.append(renderRequests(data));
  return stack;
}

function renderNearing(data) {
  const panel = el("section", { class: "panel" });
  panel.append(el("h2", { text: "Licences nearing the end of term" }));
  panel.append(el("p", { class: "lede", text: "Heads-up only. The window is " + data.venue.nearingEndOfTermDays + " days from the demo date, " + fmt(data.venue.demoDate) + ". Booking stays open up to the end date." }));
  const rows = nearingLicences(data);
  if (!rows.length) {
    panel.append(el("p", { class: "empty", text: "No licences are nearing the end of their term." }));
    return panel;
  }
  const list = el("ul", { class: "plain-list" });
  rows.forEach((licence) => {
    const member = memberById(data, licence.memberId);
    const type = licenceType(data, licence.type);
    const left = daysBetween(data.venue.demoDate, licence.endDate);
    const item = el("li");
    const text = el("div");
    text.append(el("strong", { text: member.name }));
    let detail = type.label + ", ends " + fmt(licence.endDate) + " (" + countNoun(left, "day", "days") + " left)";
    if (licence.baselineDaysPerWeek) detail += ". Baseline " + licence.baselineDaysPerWeek + " days a week";
    if (licence.spaceId) detail += ". Pod " + licence.spaceId;
    text.append(el("div", { class: "hint", text: detail }));
    item.append(text);
    list.append(item);
  });
  panel.append(list);
  return panel;
}

function renderLapsed(data) {
  const panel = el("section", { class: "panel" });
  panel.append(el("h2", { text: "Lapsed licences: provisional days kept" }));
  panel.append(el("p", { class: "lede", text: "These days were not released when the licence ended. Confirm keeps the day. Release frees the pod." }));
  const rows = lapsedProvisionals(data);
  if (!rows.length) {
    panel.append(el("p", { class: "empty", text: "No provisional days are waiting on lapsed licences." }));
    return panel;
  }
  const list = el("ul", { class: "plain-list" });
  rows.forEach((row) => {
    list.append(requestRow(data, row.booking, "Licence ended " + fmt(row.licence.endDate) + ". Kept until " + fmt(row.window.end) + ".", true));
  });
  panel.append(list);
  return panel;
}

function renderHolds(data) {
  const panel = el("section", { class: "panel" });
  panel.append(el("h2", { text: "Dedicated holds and renewal holds" }));
  panel.append(el("p", { class: "lede", text: "A dedicated pod is blocked for the term, then held for one month unless you release that hold." }));
  const list = el("ul", { class: "plain-list" });
  data.licences.filter((l) => l.type === "dedicated").forEach((licence) => {
    const member = memberById(data, licence.memberId);
    const space = spaceById(data, licence.spaceId);
    const window = renewalWindow(data, licence);
    const item = el("li");
    const text = el("div");
    text.append(el("strong", { text: space.name + ", " + member.name }));
    text.append(el("div", { class: "hint", text: "Dedicated " + fmt(licence.startDate) + " to " + fmt(licence.endDate) + "." }));
    if (window) {
      text.append(el("div", { class: "hint", text: "Renewal hold " + fmt(window.start) + " to " + fmt(window.end) + "." }));
    } else if (licence.renewalHoldReleased) {
      text.append(el("div", { class: "hint", text: "Renewal hold released. Days after " + fmt(licence.endDate) + " are bookable." }));
    }
    item.append(text);
    if (window) {
      item.append(el("button", {
        type: "button",
        class: "btn btn-small btn-line",
        "data-action": "release-hold",
        "data-id": licence.id,
        text: "Release renewal hold"
      }));
    }
    list.append(item);
  });
  panel.append(list);
  return panel;
}

function renderRequests(data) {
  const panel = el("section", { class: "panel" });
  panel.append(el("h2", { text: "Provisional and trial requests" }));
  panel.append(el("p", { class: "lede", text: "Trial days, and provisional days placed after a term that is still live. Confirm or decline each one." }));
  const rows = openRequests(data);
  if (!rows.length) {
    panel.append(el("p", { class: "empty", text: "Nothing is waiting." }));
    return panel;
  }
  const list = el("ul", { class: "plain-list" });
  rows.forEach((booking) => {
    const licence = byId(data.licences, booking.licenceId);
    const why = licence && licence.type === "trial" ? "Trial day, waiting for confirmation." : "Provisional day after the term.";
    list.append(requestRow(data, booking, why, false));
  });
  panel.append(list);
  return panel;
}

function requestRow(data, booking, why, releaseLabel) {
  const member = memberById(data, booking.memberId);
  const space = spaceById(data, booking.spaceId);
  const item = el("li");
  const text = el("div");
  text.append(el("strong", { text: member.name + ", " + fmtLong(booking.date) }));
  text.append(el("div", { class: "hint", text: space.name + ", " + slotLabel(data, booking) + " " + booking.startTime + " to " + booking.endTime + ". " + why }));
  item.append(text);
  const actions = el("div", { class: "row-actions" });
  actions.append(el("button", { type: "button", class: "btn btn-small", "data-action": "confirm-booking", "data-id": booking.id, text: "Confirm" }));
  actions.append(el("button", {
    type: "button",
    class: "btn btn-small btn-line",
    "data-action": "release-booking",
    "data-id": booking.id,
    text: releaseLabel ? "Release" : "Decline"
  }));
  item.append(actions);
  return item;
}

function renderModal() {
  const root = document.getElementById("modal-root");
  root.replaceChildren();
  if (!state.modal) return;
  const modal = state.modal;
  let body;
  let title = "Booking";
  if (modal.mode === "book") body = bookForm();
  else if (modal.mode === "booking") {
    title = "Booking";
    body = bookingDetail();
  } else {
    title = modal.title || "Not open to book";
    body = el("div", {}, [
      el("h2", { id: "dialog-title", text: modal.title }),
      el("p", { text: modal.detail }),
      el("div", { class: "choice-actions" }, [
        el("button", { type: "button", class: "btn btn-line", "data-action": "close-modal", text: "Close" })
      ])
    ]);
  }
  const dialog = el("div", { class: "dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "dialog-title" }, body);
  root.append(el("div", { class: "backdrop", "data-action": "close-modal" }, dialog));
  const focus = root.querySelector("input[name='slot']:checked") || root.querySelector("[data-action='close-modal']");
  if (focus && document.activeElement && document.activeElement.closest && document.activeElement.closest("#modal-root")) {
    focus.focus();
  } else if (focus && modal.justOpened) {
    focus.focus();
    modal.justOpened = false;
  }
}

function bookForm() {
  const data = state.data;
  const modal = state.modal;
  const space = spaceById(data, modal.spaceId);
  const member = memberById(data, state.memberId);
  const choices = data.venue.slotPresets.map((preset) => ({
    preset,
    assessment: assess(data, { memberId: state.memberId, spaceId: modal.spaceId, date: modal.date, slotId: preset.id })
  }));
  if (!choices.some((c) => c.preset.id === modal.slotId)) modal.slotId = choices[0].preset.id;
  const current = choices.find((c) => c.preset.id === modal.slotId) || choices[0];
  const form = el("form", { "data-action": "commit-book" });
  form.append(el("h2", { id: "dialog-title", text: "Book " + space.name }));
  form.append(el("p", { class: "lede", text: fmtLong(modal.date) + ". Booking as " + member.name + "." }));
  const list = el("div", { class: "choices" });
  choices.forEach((choice) => {
    const id = "slot-" + choice.preset.id;
    const label = el("label", { class: "choice", for: id });
    label.append(el("input", {
      id,
      type: "radio",
      name: "slot",
      value: choice.preset.id,
      checked: choice.preset.id === current.preset.id ? "checked" : null
    }));
    const text = el("span");
    text.append(el("strong", { text: choice.preset.label }));
    text.append(el("span", { class: "when", text: " " + choice.preset.startTime + " to " + choice.preset.endTime }));
    text.append(el("span", { class: "hint", text: choice.assessment.title }));
    label.append(text);
    list.append(label);
  });
  form.append(list);
  const explain = el("div", { class: "explain" });
  explain.append(el("h3", { text: current.assessment.title }));
  explain.append(el("p", { text: current.assessment.preview || current.assessment.detail }));
  form.append(explain);
  const actions = el("div", { class: "choice-actions" });
  actions.append(el("button", { type: "button", class: "btn btn-line", "data-action": "close-modal", text: "Close" }));
  if (current.assessment.ok) {
    const verb = current.assessment.status === "extra"
      ? "Book extra day"
      : current.assessment.status === "provisional"
        ? "Save as provisional"
        : "Book " + current.preset.label.toLowerCase();
    actions.append(el("button", { type: "submit", class: "btn", text: verb }));
  }
  form.append(actions);
  return form;
}

function bookingDetail() {
  const data = state.data;
  const booking = byId(data.bookings, state.modal.bookingId);
  const wrap = el("div");
  if (!booking || booking.status === "cancelled") {
    wrap.append(el("h2", { id: "dialog-title", text: "Booking" }));
    wrap.append(el("p", { text: "That booking is no longer active." }));
  } else {
    const member = memberById(data, booking.memberId);
    const space = spaceById(data, booking.spaceId);
    wrap.append(el("h2", { id: "dialog-title", text: member.name + " on " + space.name }));
    wrap.append(el("p", { text: fmtLong(booking.date) + ", " + slotLabel(data, booking) + ", " + booking.startTime + " to " + booking.endTime + ". Status: " + statusWord(booking.status) + "." }));
  }
  const actions = el("div", { class: "choice-actions" });
  actions.append(el("button", { type: "button", class: "btn btn-line", "data-action": "close-modal", text: "Close" }));
  if (booking && booking.status !== "cancelled" && booking.memberId === state.memberId) {
    actions.append(el("button", { type: "button", class: "btn btn-danger", "data-action": "do-cancel", "data-id": booking.id, text: "Cancel booking" }));
  }
  wrap.append(actions);
  return wrap;
}

function onClick(event) {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  if (action === "close-modal") {
    if (target.classList.contains("backdrop") && event.target.closest(".dialog")) return;
    state.modal = null;
    render();
    return;
  }
  if (action === "prev-week") {
    state.weekStart = addDays(state.weekStart, -7);
    state.pendingCancelId = null;
    render();
    return;
  }
  if (action === "next-week") {
    state.weekStart = addDays(state.weekStart, 7);
    state.pendingCancelId = null;
    render();
    return;
  }
  if (action === "sample-week") {
    state.weekStart = startOfWeek(state.data.venue.sampleWeek, state.data.venue.weekStart);
    render();
    return;
  }
  if (action === "open-book") {
    state.modal = { mode: "book", spaceId: target.dataset.space, date: target.dataset.date, slotId: target.dataset.slot, justOpened: true };
    render();
    return;
  }
  if (action === "inspect-block") {
    const info = explainOccupancy(state.data, target.dataset.space, target.dataset.date, state.memberId);
    state.modal = { mode: "block", title: info.title, detail: info.detail, justOpened: true };
    render();
    return;
  }
  if (action === "inspect-booking") {
    state.modal = { mode: "booking", bookingId: target.dataset.id, justOpened: true };
    render();
    return;
  }
  if (action === "ask-cancel") {
    state.pendingCancelId = target.dataset.id;
    render();
    return;
  }
  if (action === "keep-booking") {
    state.pendingCancelId = null;
    render();
    return;
  }
  if (action === "do-cancel") {
    const booking = cancelBooking(state.data, target.dataset.id);
    state.pendingCancelId = null;
    state.modal = null;
    if (booking) {
      const space = spaceById(state.data, booking.spaceId);
      setNotice("Cancelled " + fmtLong(booking.date) + " on " + space.name + ". That time is free again.");
    }
    render();
    return;
  }
  if (action === "confirm-booking") {
    const booking = confirmBooking(state.data, target.dataset.id);
    if (booking) {
      const member = memberById(state.data, booking.memberId);
      const space = spaceById(state.data, booking.spaceId);
      setNotice("Confirmed " + member.name + " on " + space.name + " for " + fmtLong(booking.date) + ".");
    }
    render();
    return;
  }
  if (action === "release-booking") {
    const booking = byId(state.data.bookings, target.dataset.id);
    const member = booking ? memberById(state.data, booking.memberId) : null;
    const space = booking ? spaceById(state.data, booking.spaceId) : null;
    const date = booking ? booking.date : "";
    const wasTrial = booking && byId(state.data.licences, booking.licenceId).type === "trial";
    cancelBooking(state.data, target.dataset.id);
    const verb = wasTrial ? "Declined" : "Released";
    if (member) setNotice(verb + " " + member.name + " on " + space.name + " for " + fmtLong(date) + ". The pod is free for that time.");
    render();
    return;
  }
  if (action === "release-hold") {
    const licence = byId(state.data.licences, target.dataset.id);
    if (licence) {
      licence.renewalHoldReleased = true;
      const member = memberById(state.data, licence.memberId);
      setNotice("Renewal hold released for " + member.name + " on " + licence.spaceId + ". The term itself stays dedicated.");
    }
    render();
  }
}

function onSubmit(event) {
  const form = event.target.closest("form[data-action='commit-book']");
  if (!form) return;
  event.preventDefault();
  const slotId = new FormData(form).get("slot");
  const modal = state.modal;
  const result = commitBooking(state.data, {
    memberId: state.memberId,
    spaceId: modal.spaceId,
    date: modal.date,
    slotId
  });
    if (result.ok) {
    state.modal = null;
    setNotice(result.resultDetail);
  } else {
    modal.slotId = slotId;
    setNotice(result.title + ". " + result.detail);
  }
  render();
}

function onChange(event) {
  if (event.target.id === "week-date" && event.target.value) {
    state.weekStart = startOfWeek(event.target.value, state.data.venue.weekStart);
    render();
    return;
  }
  if (event.target.name === "slot" && state.modal && state.modal.mode === "book") {
    state.modal.slotId = event.target.value;
    state.modal.justOpened = false;
    render();
  }
}

function boot(json) {
  state.original = json;
  state.data = normalise(structuredClone(json));
  state.weekStart = startOfWeek(json.venue.sampleWeek, json.venue.weekStart);
  if (!memberById(state.data, state.memberId)) state.memberId = state.data.members[0].id;
  document.getElementById("venue-name").textContent = json.venue.name;
  const open = json.venue.openingHours;
  document.getElementById("venue-meta").textContent = "Open " + open.start + " to " + open.end + ", seven days. Demo date: " + fmtLong(json.venue.demoDate) + ".";
  document.getElementById("footnote").textContent = "Fictional sample only. Pods D1 to D6 and Member A to Member E are not real tenants. Reset demo data puts the sample week back.";
  const select = document.getElementById("member-select");
  select.replaceChildren();
  state.data.members.forEach((member) => {
    const option = el("option", { value: member.id, text: member.name });
    if (member.id === state.memberId) option.selected = true;
    select.append(option);
  });
  render();
}

function showFatal(message) {
  const app = document.getElementById("app");
  app.replaceChildren(el("section", { class: "panel" }, [
    el("h2", { text: "Sample data did not load" }),
    el("p", { text: message })
  ]));
}

function start() {
  const url = new URL("../data/sample-data.json", window.location.href);
  fetch(url, { cache: "no-store" })
    .then((res) => {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .then(boot)
    .catch(() => {
      showFatal("Serve the repository over HTTP and open prototype/index.html so this page can read ../data/sample-data.json.");
    });

  document.body.addEventListener("click", onClick);
  document.body.addEventListener("submit", onSubmit);
  document.body.addEventListener("change", onChange);
  document.getElementById("member-select").addEventListener("change", (event) => {
    state.memberId = event.target.value;
    state.pendingCancelId = null;
    render();
  });
  document.getElementById("reset-data").addEventListener("click", () => {
    state.data = normalise(structuredClone(state.original));
    state.modal = null;
    state.pendingCancelId = null;
    state.tab = state.tab || "grid";
    setNotice("Demo data restored.");
    render();
  });
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.tab = tab.dataset.tab;
      state.pendingCancelId = null;
      render();
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.modal) {
      state.modal = null;
      render();
    }
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = api;
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  window.HubDesk = api;
  window.HubDesk.state = state;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
}
