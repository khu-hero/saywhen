// Saved plans: storage, repeats, clashes, .ics export and share links. No network anywhere.

import { addDays, diffDays, toIso, weekday } from './parse/dates.js';

const KEY = 'saywhen.v1';
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const minute = (v) => (Number.isInteger(v) && v >= 0 && v <= 2880 ? v : null);

/** Anything read from storage or from a link goes through here first. */
export function clean(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.date);
  const date = m && toIso(+m[1], +m[2], +m[3]);
  const title = text(raw.title, 200).trim();
  if (!date || !title) return null;
  const kind = raw.kind === 'deadline' ? 'deadline' : 'event';
  const start = raw.allDay ? null : minute(raw.start);
  const allDay = start === null || start >= 1440;
  let end = allDay || kind === 'deadline' ? null : minute(raw.end);
  if (end !== null && end <= start) end = start + 60;
  let repeat = null;
  if (raw.repeat?.freq === 'daily') repeat = { freq: 'daily' };
  else if (raw.repeat?.freq === 'weekly' && Array.isArray(raw.repeat.days)) {
    const days = [...new Set(raw.repeat.days.filter((d) => Number.isInteger(d) && d >= 0 && d < 7))].sort();
    if (days.length) repeat = { freq: 'weekly', days };
  }
  return { id: text(raw.id, 60) || crypto.randomUUID(), title, place: text(raw.place, 200), kind, date, start: allDay ? null : start, end, allDay, repeat };
}

export function load(storage = localStorage) {
  try {
    const list = JSON.parse(storage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.map(clean).filter(Boolean) : [];
  } catch { return []; }
}
/** Returns false when the browser refused to keep the plans, so the screen can say so. */
export function save(items, storage = localStorage) {
  try { storage.setItem(KEY, JSON.stringify(items)); return true; } catch { return false; }
}
export const storageKey = KEY;

export const fallsOn = (item, date) => {
  if (!item.repeat || date < item.date) return item.date === date;
  return item.repeat.freq === 'daily' || item.repeat.days.includes(weekday(date));
};
export const onDay = (items, date) => items.filter((i) => fallsOn(i, date))
  .sort((a, b) => (a.start ?? -1) - (b.start ?? -1) || a.title.localeCompare(b.title));

export const clashes = (items, draft) => (draft.start === null || draft.end === null ? [] : onDay(items, draft.date)
  .filter((i) => i.id !== draft.id && i.start !== null && i.end !== null && i.start < draft.end && draft.start < i.end));

/** Puts overlapping events of one day side by side. */
export function lanes(list) {
  const out = [];
  let group = [];
  let until = -1;
  const close = () => { const n = Math.max(0, ...group.map((g) => g.lane + 1)); group.forEach((g) => { g.of = n; }); group = []; };
  for (const item of list.filter((i) => i.start !== null)) {
    const end = item.end ?? item.start + 30;
    if (item.start >= until) close();
    const used = new Set(group.filter((g) => g.end > item.start).map((g) => g.lane));
    let lane = 0;
    while (used.has(lane)) lane += 1;
    const placed = { item, lane, end, of: 1 };
    group.push(placed);
    out.push(placed);
    until = Math.max(until, end);
  }
  close();
  return out;
}

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const fold = (line) => {
  const enc = new TextEncoder();
  let out = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 74) { out += '\r\n '; size = 1; }
    out += ch;
    size += n;
  }
  return out;
};
const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

export function toIcs(items, stamp = new Date()) {
  const day = (iso) => iso.replaceAll('-', '');
  // Local "floating" time: 3 pm stays 3 pm in whatever calendar opens the file.
  const at = (iso, min) => `${day(addDays(iso, Math.floor(min / 1440)))}T${String(Math.floor((min % 1440) / 60)).padStart(2, '0')}${String(min % 60).padStart(2, '0')}00`;
  const now = stamp.toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Saywhen//Web//EN', 'CALSCALE:GREGORIAN'];
  for (const i of items) {
    lines.push('BEGIN:VEVENT', `UID:${i.id}@saywhen`, `DTSTAMP:${now}`, `SUMMARY:${esc(i.kind === 'deadline' ? `Due: ${i.title}` : i.title)}`);
    if (i.start === null) lines.push(`DTSTART;VALUE=DATE:${day(i.date)}`, `DTEND;VALUE=DATE:${day(addDays(i.date, 1))}`);
    else {
      lines.push(`DTSTART:${at(i.date, i.start)}`);
      if (i.end !== null) lines.push(`DTEND:${at(i.date, i.end)}`);
    }
    if (i.place) lines.push(`LOCATION:${esc(i.place)}`);
    if (i.repeat) lines.push(i.repeat.freq === 'daily' ? 'RRULE:FREQ=DAILY' : `RRULE:FREQ=WEEKLY;BYDAY=${i.repeat.days.map((d) => BYDAY[d]).join(',')}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

// The plans sit after the #, which browsers never send to a server.
export function toHash(items) {
  const small = items.map((i) => [i.title, i.date, i.start, i.end, i.kind === 'deadline' ? 1 : 0, i.place, i.repeat]);
  const bytes = new TextEncoder().encode(JSON.stringify(small));
  return `#w=${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}
export function fromHash(hash) {
  const m = /^#w=([\w-]{1,60000})$/.exec(hash);
  if (!m) return null;
  try {
    const bin = atob(m[1].replaceAll('-', '+').replaceAll('_', '/'));
    const list = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    const items = list.slice(0, 200).map(([title, date, start, end, due, place, repeat]) => clean({ title, date, start, end, kind: due ? 'deadline' : 'event', place, repeat })).filter(Boolean);
    return items.length ? items : null;
  } catch { return null; }
}

export const weekOf = (monday) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
export const isPast = (item, today, nowMin) => !item.repeat && (diffDays(today, item.date) < 0 || (item.date === today && item.start !== null && item.start < nowMin));
