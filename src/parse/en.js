// English dates and times. Every finder returns spans of the original text with ALL
// readings of the words, never a favourite one: "at 3" is [180, 900].

import { addDays, nextDayOfMonth, nextMonthDay, toIso, weekday, weekStart } from './dates.js';

const WD = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
const WDR = '(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONR = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const ONES = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const TEENS = { ten: 10, fifteen: 15, twenty: 20, 'twenty-five': 25, 'twenty five': 25, thirty: 30, 'thirty-five': 35, 'thirty five': 35, forty: 40, 'forty-five': 45, 'forty five': 45, fifty: 50, 'fifty-five': 55, 'fifty five': 55 };
const ORD = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, 'twenty-first': 21, 'twenty first': 21, 'twenty-second': 22,
  'twenty second': 22, 'twenty-third': 23, 'twenty third': 23, 'twenty-fourth': 24, 'twenty fourth': 24,
  'twenty-fifth': 25, 'twenty fifth': 25, 'twenty-sixth': 26, 'twenty sixth': 26, 'twenty-seventh': 27,
  'twenty seventh': 27, 'twenty-eighth': 28, 'twenty eighth': 28, 'twenty-ninth': 29, 'twenty ninth': 29,
  thirtieth: 30, 'thirty-first': 31, 'thirty first': 31,
};
const words = (o) => Object.keys(o).sort((a, b) => b.length - a.length).join('|');
const HW = words(ONES);
const MW = words(TEENS);
const ORDW = words(ORD);
const DAYR = `(?:\\d{1,2}(?:st|nd|rd|th)?|${ORDW})`;
const num = (s) => (s == null ? NaN : (ONES[s.toLowerCase()] ?? TEENS[s.toLowerCase()] ?? Number(s)));
const dayNum = (s) => ORD[s.toLowerCase()] ?? parseInt(s, 10);
const wd = (s) => WD[s.slice(0, 3).toLowerCase()];
const uniq = (a) => [...new Set(a)].sort((x, y) => (x < y ? -1 : 1));

/** Collects matches in rule order; an earlier rule keeps the text it took. */
function collect(text, rules) {
  const out = [];
  let rest = text;
  for (const [re, make] of rules) {
    for (const m of rest.matchAll(re)) {
      const got = make(m);
      if (!got) continue;
      const lead = got.skip ?? 0;
      const start = m.index + lead;
      const end = m.index + m[0].length;
      if (rest.slice(start, end).includes('\u0001')) continue;
      const { skip, ...value } = got;
      out.push({ start, end, ...value });
      rest = rest.slice(0, start) + '\u0001'.repeat(end - start) + rest.slice(end);
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

export function findDates(text, today) {
  const comingWeekday = (d) => addDays(today, (d - weekday(today) + 7) % 7);
  const i = 'gi';
  return collect(text, [
    [new RegExp(`\\b(?:every|each)\\s+(${WDR}s?(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+|\\s*&\\s*)${WDR}s?)*)\\b`, i), (m) => {
      const days = uniq([...m[1].matchAll(new RegExp(WDR, 'gi'))].map((x) => wd(x[0])));
      return { options: [uniq(days.map(comingWeekday))[0]], repeat: { freq: 'weekly', days } };
    }],
    [/\b(?:every\s*day|everyday|daily|each day)\b/gi, () => ({ options: [today], repeat: { freq: 'daily' } })],
    [/\b(?:every\s+weekday|weekdays)\b/gi, () => {
      let first = today;
      while (weekday(first) > 4) first = addDays(first, 1);
      return { options: [first], repeat: { freq: 'weekly', days: [0, 1, 2, 3, 4] } };
    }],
    [/\b(?:on\s+)?(\d{4})-(\d{2})-(\d{2})\b/gi, (m) => one(toIso(+m[1], +m[2], +m[3]))],
    [/\b(?:the\s+)?day after tomorrow\b/gi, () => one(addDays(today, 2))],
    [/\b(?:today|tonight)\b/gi, () => one(today)],
    [/\b(?:tomorrow|tmrw|tmr)\b/gi, () => one(addDays(today, 1))],
    [new RegExp(`\\b(?:in|after)\\s+(\\d{1,3}|an?|${HW})\\s+(day|week)s?\\b`, i), (m) => {
      const n = /^an?$/i.test(m[1]) ? 1 : num(m[1]);
      return one(addDays(today, n * (m[2].toLowerCase() === 'week' ? 7 : 1)));
    }],
    [new RegExp(`\\b(?:on\\s+)?(?:${WDR},?\\s+)?(${MONR})\\.?\\s+(?:the\\s+)?(${DAYR})(?:,?\\s+(\\d{4}))?\\b(?!:)`, i), (m) => monthDay(m[1], m[2], m[3])],
    [new RegExp(`\\b(?:on\\s+)?(?:${WDR},?\\s+)?(?:the\\s+)?(${DAYR})\\s+(?:of\\s+)?(${MONR})(?:,?\\s+(\\d{4}))?\\b`, i), (m) => monthDay(m[2], m[1], m[3])],
    [/\b(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?\b/gi, (m) => {
      const [a, b] = [+m[1], +m[2]];
      const read = (mo, d) => (m[3] ? toIso(m[3].length === 2 ? 2000 + +m[3] : +m[3], mo, d) : nextMonthDay(today, mo, d));
      const options = uniq([a <= 12 ? read(a, b) : null, b <= 12 ? read(b, a) : null].filter(Boolean));
      return options.length ? { options } : null;
    }],
    [new RegExp(`\\b(?:on\\s+)?(this|next|coming)\\s+(${WDR})\\b`, i), (m) => {
      const coming = comingWeekday(wd(m[2]));
      if (m[1].toLowerCase() !== 'next') return one(coming);
      // People split on whether "next Friday" said on Tuesday is in 3 days or in 10.
      const following = addDays(weekStart(today), 7 + wd(m[2]));
      return { options: uniq(coming === today ? [following] : [coming, following]) };
    }],
    [new RegExp(`\\b(${WDR})\\s+(?:next\\s+week)\\b`, i), (m) => one(addDays(weekStart(today), 7 + wd(m[1])))],
    [new RegExp(`\\bnext\\s+week\\s+(?:on\\s+)?(${WDR})\\b`, i), (m) => one(addDays(weekStart(today), 7 + wd(m[1])))],
    [new RegExp(`\\b(?:on\\s+)?(${WDR})\\b(?!')`, i), (m) => {
      // "sun", "sat", "wed" and "mon" are also ordinary words; only take them capitalised.
      if (/^(?:on\s+)?(?:sun|sat|wed|mon|fri|tue|thu)$/i.test(m[0]) && !/[A-Z]/.test(m[1][0]) && !/^on\s/i.test(m[0])) return null;
      const coming = comingWeekday(wd(m[1]));
      return { options: coming === today ? [coming, addDays(coming, 7)] : [coming] };
    }],
    [/\b(?:this|the|next)\s+weekend\b/gi, (m) => {
      const sat = addDays(weekStart(today), 5 + (/next/i.test(m[0]) ? 7 : 0));
      return { options: [sat, addDays(sat, 1)].filter((d) => d >= today) };
    }],
    [/\bnext week\b/gi, () => ({ options: [0, 1, 2, 3, 4].map((n) => addDays(weekStart(today), 7 + n)) })],
    [new RegExp(`\\b(?:on\\s+)?the\\s+(\\d{1,2}(?:st|nd|rd|th)|${ORDW})\\b(?!\\s+(?:time|floor|one|half|draft|round|chapter|grade|week|meeting|day))`, i), (m) => one(nextDayOfMonth(today, dayNum(m[1])))],
  ]);

  function one(iso) { return iso ? { options: [iso] } : null; }
  function monthDay(mo, d, y) {
    const month = MON.indexOf(mo.slice(0, 3).toLowerCase()) + 1;
    return one(y ? toIso(+y, month, dayNum(d)) : nextMonthDay(today, month, dayNum(d)));
  }
}

const MER = '(a\\.?\\s?m\\b\\.?|p\\.?\\s?m\\b\\.?)';
const HOUR = `(\\d{1,2}|${HW})`;
const MINS = `(?::(\\d{2})|\\s+(${MW}|oh\\s+five))?`;
const CLOCK = `${HOUR}${MINS}(?:\\s*o'?\\s?clock)?(?:\\s*${MER})?`;
const LATER = '(?!\\s*(?:st|nd|rd|th|people|persons?|guests?|min|mins|minutes?|hours?|hrs?|days?|weeks?|months?|years?|%|dollars|percent|miles|km|pages?|times)\\b)(?![\\d/:.]\\d)';

/** All minute-of-day readings of one spoken clock time. */
function readings(h, m, mer, raw) {
  if (!(h >= 0 && h <= 24) || !(m >= 0 && m < 60)) return [];
  if (mer) {
    if (h < 1 || h > 12) return h > 12 && /^p/i.test(mer) ? [h * 60 + m] : [];
    return [(h % 12 + (/^p/i.test(mer) ? 12 : 0)) * 60 + m];
  }
  if (h === 0 || h > 12 || /^0\d:/.test(raw)) return [h * 60 + m];
  return [(h % 12) * 60 + m, (h % 12 + 12) * 60 + m];
}

/** "in the afternoon" settles which of the readings was meant. */
function narrow(options, hint) {
  if (!hint || options.length < 2) return options;
  if (hint === 'night') {
    // Twelve at night is the end of that day, and one to four at night is before dawn.
    return options.map((o) => (o === 0 ? 1440 : o)).filter((o) => o === 1440 || o >= 17 * 60 || o < 5 * 60)
      .filter((o, _i, all) => !(o < 5 * 60 && all.some((x) => x >= 17 * 60 && x < 1440)));
  }
  const want = hint === 'morning' ? (o) => o < 720 : (o) => o >= 720;
  const kept = options.filter(want);
  return kept.length ? kept : options;
}

export function findTimes(text) {
  const hints = [...text.matchAll(/\b(?:(?:in|at)\s+(?:the\s+)?|this\s+)?(morning|afternoon|evening|tonight|night)\b/gi)]
    .map((m) => ({ start: m.index, end: m.index + m[0].length, bare: m[0].length === m[1].length, hint: m[1].toLowerCase().replace('tonight', 'night') }));
  const nearest = (m) => {
    const at = m.index;
    const hit = hints.filter((h) => h.start < at + 60 && h.end > at - 60)
      .filter((h) => !/[\n.;,]|\b(?:and|then)\b/i.test(text.slice(Math.min(h.end, at), Math.max(h.start, at)).replace(/[ap]\.m\./gi, '')))
      .sort((a, b) => Math.abs(a.start - at) - Math.abs(b.start - at))[0];
    return hit?.hint;
  };
  const make = (h, d, w, mer, raw, m) => narrow(readings(num(h), d ? +d : w ? (/^oh/i.test(w) ? 5 : num(w)) : 0, mer, raw), mer ? null : nearest(m));

  const found = collect(text, [
    [new RegExp(`(?:\\b(from|between|at|around)\\s+)?\\b${CLOCK}\\s*(?:-|–|—|\\bto\\b|\\buntil\\b|\\btill\\b|\\band\\b)\\s*${CLOCK}${LATER}`, 'gi'), (m) => {
      const [, lead, h1, d1, w1, mer1, h2, d2, w2, mer2] = m;
      if (/\band\b/i.test(m[0]) && !/between/i.test(lead || '')) return null;
      if (!lead && !mer1 && !mer2 && !(d1 && d2)) return null;
      const ends = make(h2, d2, w2, mer2, m[0], m);
      let starts = make(h1, d1, w1, mer1, `${h1}:`, m);
      // "3-5pm" is 3pm, "11-1pm" is 11am: the start is the last reading before the end.
      if (!mer1 && mer2 && starts.length > 1) starts = [Math.max(...starts.filter((s) => s < ends[0]), Math.min(...starts))];
      if (!starts.length || !ends.length) return null;
      return { options: starts.map((s) => ({ start: s, end: ends.concat(ends.map((e) => e + 1440)).filter((e) => e > s).sort((a, b) => a - b)[0] })), range: true };
    }],
    [new RegExp(`(?:\\b(?:at|by|around|from|before)\\s+)?\\b(half|quarter|a quarter)\\s+(past|after|to|til)\\s+${HOUR}(?:\\s*${MER})?\\b`, 'gi'), (m) => {
      const back = /^(to|til)/i.test(m[2]);
      const mins = /half/i.test(m[1]) ? 30 : 15;
      return opt(make(m[3], null, null, m[4], m[0], m).map((t) => (t + (back ? -mins : mins) + 1440) % 1440));
    }],
    [/(?:\b(?:at|by|around|from|before)\s+)?\b(?:(?:12\s+)?noon|midday)\b/gi, () => opt([720])],
    // The midnight that starts a day and the one that ends it are 24 hours apart.
    [/(?:\b(?:at|by|around|before)\s+)?\bmidnight\b/gi, () => opt(/\b(?:tonight|night)\b/i.test(text) ? [1440] : [0, 1440])],
    [new RegExp(`(?:(?:\\b(?:at|by|around|from|before|until|till)|@)\\s*)?\\b${CLOCK}${LATER}`, 'gi'), (m) => {
      const led = /^(?:at|by|around|from|before|until|till|@)/i.test(m[0]);
      const [, h, d, w, mer] = m;
      const sure = mer || d || /clock/i.test(m[0]) || led || (w && /[a-z]/i.test(h));
      if (!sure) return null;
      return opt(make(h, d, w, mer, m[0].replace(/^\D+/, ''), m));
    }],
  ]);
  // Words such as "in the morning" belong to the time only when they are not part of a name.
  const loose = hints.filter((h) => !h.bare || /\b(?:today|tomorrow|yesterday|day)\s+$/i.test(text.slice(0, h.start)))
    .filter((h) => !found.some((f) => f.start < h.end && f.end > h.start))
    .map((h) => ({ start: h.start, end: h.end, hint: h.hint, options: [] }));
  return [...found, ...loose].sort((a, b) => a.start - b.start);

  function opt(list) { return list.length ? { options: list.map((start) => ({ start, end: null })) } : null; }
}

export function findDurations(text) {
  return collect(text, [
    [new RegExp(`\\bfor\\s+(?:about\\s+)?(?:(half an hour)|(an hour and a half)|(?:(\\d+(?:\\.\\d+)?|an?|${HW})\\s*(hours?|hrs?|h|minutes?|mins?|m)\\b(\\s+and\\s+a\\s+half)?))`, 'gi'), (m) => {
      if (m[1]) return { minutes: 30 };
      if (m[2]) return { minutes: 90 };
      const n = /^an?$/i.test(m[3]) ? 1 : num(m[3]);
      const minutes = Math.round((n + (m[5] ? 0.5 : 0)) * (/^h/i.test(m[4]) ? 60 : 1));
      return minutes > 0 && minutes <= 1440 ? { minutes } : null;
    }],
  ]);
}

export const findPlace = (masked, raw) => {
  const m = masked.match(/\b(?:at|in)\s+((?:the\s+)?[A-Z0-9][\w'&-]*(?:\s+(?:[A-Z0-9][\w'&-]*|of|de))*|the\s+[a-z]+(?:\s+(?!with\b|for\b|and\b|to\b|on\b)[a-z]+)?|(?:room|building|gate|hall)\s+[A-Z0-9]\w*)/);
  if (!m) return null;
  const start = m.index + m[0].length - m[1].length;
  return { start: m.index, end: m.index + m[0].length, value: raw.slice(start, m.index + m[0].length).trim() };
};

export const isDeadline = (seg) => /\b(?:due|deadline|submit|hand in|turn in|by)\b/i.test(seg) && !/\b(?:stop|drop|swing)\s+by\b/i.test(seg);
export const isRange = () => false;
export const STRONG = /[\n;!?]+|\.(?=\s|$)(?<!\b(?:Dr|Mr|Ms|Mrs|St|No|vs)\.)/g;
export const WEAK = /\s*,\s*(?:and\s+|then\s+)?|\s+(?:and\s+then|and|then|also|plus)\s+/gi;

export function cleanTitle(s) {
  let t = s.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4; i += 1) {
    t = t.replace(/^(?:[,\-–:]|(?:and|then|also|so|ok(?:ay)?|hey|please|um|uh|well|there(?:'s| is)(?: an?)?|i(?:'ve| have)(?: got)?(?: to)?(?: an?)?|i(?:'m| am)(?: going to)?|i need to|i want to|i(?:'d| would) like to|i gotta|we have(?: an?)?|can you|could you|remind me(?: to| about)?|remember to|don't forget(?: to)?|add(?: an?)?|schedule(?: an?)?|book me(?: an?)?|put(?: an?)?|set up(?: an?)?|my|the|is|it's|an?)\b)\s*/i, '')
      .replace(/\s*(?:[,\-–:.]|\b(?:at|on|by|from|for|in|due|is|are|the|and|until|till|before|around|to|with|this|deadline|of|or|starting)\b)\s*$/i, '');
  }
  t = t.replace(/\s+\b(?:on|at|by|due)\b\s+(?=(?:on|at|by|due|with)\b)/gi, ' ').replace(/\s+(?:is|are)\s+due\b/i, '').replace(/\s{2,}/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}
