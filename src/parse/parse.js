// Turns free text into drafts. A draft keeps every reading of an unclear word, and
// `openQuestion` says what still has to be asked before it may be saved.

import { addDays } from './dates.js';

const mask = (s, spans) => spans.reduce((t, { start, end }) => t.slice(0, start) + '\u0001'.repeat(end - start) + t.slice(end), s);

function segments(text, taken, lang) {
  const masked = mask(text, taken);
  const cuts = [];
  for (const m of masked.matchAll(lang.STRONG)) cuts.push({ start: m.index, end: m.index + m[0].length, strong: true });
  for (const m of masked.matchAll(lang.WEAK)) {
    if (!cuts.some((c) => c.start < m.index + m[0].length && c.end > m.index)) cuts.push({ start: m.index, end: m.index + m[0].length, strong: false });
  }
  cuts.sort((a, b) => a.start - b.start);
  const hasWhen = (a, b) => taken.some((t) => t.when && t.start >= a && t.end <= b);
  const out = [];
  let from = 0;
  cuts.forEach((cut, i) => {
    const next = cuts[i + 1]?.start ?? text.length;
    if (cut.strong || (hasWhen(from, cut.start) && hasWhen(cut.end, next))) {
      out.push([from, cut.start]);
      from = cut.end;
    }
  });
  out.push([from, text.length]);
  return out.filter(([a, b]) => text.slice(a, b).trim());
}

const union = (lists) => {
  const seen = new Map();
  for (const x of lists.flat()) seen.set(typeof x === 'string' ? x : `${x.start}-${x.end}`, x);
  return [...seen.values()].sort((a, b) => (typeof a === 'string' ? (a < b ? -1 : 1) : a.start - b.start));
};

export function parse(text, { today, lang }) {
  const dates = lang.findDates(text, today);
  const afterDates = mask(text, dates);
  const durations = lang.findDurations(afterDates);
  const times = lang.findTimes(mask(text, [...durations]))
    .filter((t) => !dates.some((d) => d.start < t.end && d.end > t.start));
  const taken = [
    ...dates.map((d) => ({ ...d, field: 'date', when: true })),
    ...times.map((t) => ({ ...t, field: 'time', when: true })),
    ...durations.map((d) => ({ ...d, field: 'length' })),
  ].sort((a, b) => a.start - b.start);

  let lastDate = null;
  const drafts = segments(text, taken, lang).map(([a, b]) => {
    const own = taken.filter((t) => t.start >= a && t.end <= b);
    const ds = own.filter((t) => t.field === 'date');
    const ts = own.filter((t) => t.field === 'time');
    const minutes = own.find((t) => t.field === 'length')?.minutes ?? null;
    const raw = text.slice(a, b);
    const local = own.map((t) => ({ ...t, start: t.start - a, end: t.end - a }));
    const masked = mask(raw, local);
    const place = lang.findPlace(masked, raw);
    const range = ts.some((t) => t.range);
    const deadline = !range && lang.isDeadline(raw);
    const spans = [...own.map(({ start, end, field }) => ({ start, end, field }))];
    if (place) spans.push({ start: a + place.start, end: a + place.end, field: 'place' });
    const title = lang.cleanTitle(mask(masked, place ? [place] : []).replace(/\u0001+/g, ' '));

    let dateOptions = union(ds.map((d) => d.options));
    const inherited = !dateOptions.length && lastDate !== null && ts.length > 0;
    if (inherited) dateOptions = lastDate;
    if (dateOptions.length) lastDate = dateOptions;

    const timeOptions = union(ts.map((t) => t.options)).map((o) => ({
      start: o.start,
      end: deadline ? null : o.end ?? (minutes ? o.start + minutes : null),
    }));
    return {
      title,
      place: place?.value ?? '',
      kind: deadline ? 'deadline' : 'event',
      dateOptions,
      timeOptions,
      // A day without a clock time is fine for a deadline; for an event we ask.
      allDay: deadline && timeOptions.length === 0,
      timeHint: ts.find((t) => t.hint)?.hint ?? null,
      repeat: ds.find((d) => d.repeat)?.repeat ?? null,
      minutes,
      inherited,
      source: { start: a, end: b },
      spans: spans.sort((x, y) => x.start - y.start),
    };
  });

  // "Monday and Wednesday at 10 gym" is one plan on two days.
  for (let i = drafts.length - 2; i >= 0; i -= 1) {
    const d = drafts[i];
    const next = drafts[i + 1];
    if (!d.title && d.dateOptions.length && !d.timeOptions.length && next.title) {
      Object.assign(d, { title: next.title, place: d.place || next.place, kind: next.kind, timeOptions: next.timeOptions, allDay: next.allDay, minutes: next.minutes });
    }
  }
  return drafts.filter((d) => d.title || d.spans.length);
}

/** The one thing to ask next, or null when the draft can be saved. */
export function openQuestion(d) {
  if (!d.title) return 'title';
  if (d.dateOptions.length !== 1) return 'date';
  if (!d.allDay && d.timeOptions.length !== 1) return 'time';
  return null;
}

/** A settled draft as a calendar item. Minutes past 24:00 roll into the next day. */
export function settle(d) {
  if (openQuestion(d)) throw new Error('This draft still has an open question.');
  const base = { title: d.title, place: d.place, kind: d.kind, repeat: d.repeat, allDay: d.allDay };
  if (d.allDay) return { ...base, date: d.dateOptions[0], start: null, end: null };
  const [{ start, end }] = d.timeOptions;
  const shift = Math.floor(start / 1440);
  return {
    ...base,
    date: addDays(d.dateOptions[0], shift),
    start: start - shift * 1440,
    end: d.kind === 'deadline' ? null : (end ?? start + 60) - shift * 1440,
  };
}

export const looksKorean = (text) => /[가-힣]/.test(text);
