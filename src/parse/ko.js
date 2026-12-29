// Korean dates and times, with the same contract as en.js: spans, and every reading.

import { addDays, nextDayOfMonth, nextMonthDay, toIso, weekday, weekStart } from './dates.js';

const WD = '월화수목금토일';
const HOURS = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열두: 12, 열한: 11, 열: 10 };
const HW = '열두|열한|다섯|여섯|일곱|여덟|아홉|한|두|세|네|열';
const hourOf = (s) => HOURS[s] ?? Number(s);
const uniq = (a) => [...new Set(a)].sort();

function collect(text, rules) {
  const out = [];
  let rest = text;
  for (const [re, make] of rules) {
    for (const m of rest.matchAll(re)) {
      const got = make(m);
      const end = m.index + m[0].length;
      if (!got || rest.slice(m.index, end).includes('\u0001')) continue;
      out.push({ start: m.index, end, ...got });
      rest = rest.slice(0, m.index) + '\u0001'.repeat(end - m.index) + rest.slice(end);
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

export function findDates(text, today) {
  const one = (iso) => (iso ? { options: [iso] } : null);
  const coming = (d) => addDays(today, (d - weekday(today) + 7) % 7);
  return collect(text, [
    [/(?:매주|매 주)\s*([월화수목금토일](?:요일)?(?:\s*[,·과와]?\s*[월화수목금토일](?:요일|(?=[\s,·]|$)))*)/g, (m) => {
      const days = uniq([...m[1].replace(/요일/g, '').matchAll(/[월화수목금토일]/g)].map((x) => WD.indexOf(x[0])));
      return { options: [uniq(days.map(coming))[0]], repeat: { freq: 'weekly', days } };
    }],
    [/매일/g, () => ({ options: [today], repeat: { freq: 'daily' } })],
    [/평일마다|매 ?평일/g, () => {
      let first = today;
      while (weekday(first) > 4) first = addDays(first, 1);
      return { options: [first], repeat: { freq: 'weekly', days: [0, 1, 2, 3, 4] } };
    }],
    [/(\d{4})[-.]\s?(\d{1,2})[-.]\s?(\d{1,2})\.?/g, (m) => one(toIso(+m[1], +m[2], +m[3]))],
    [/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일(?:\s*\(?[월화수목금토일](?:요일)?\)?(?=\s|$))?/g, (m) => one(m[1] ? toIso(+m[1], +m[2], +m[3]) : nextMonthDay(today, +m[2], +m[3]))],
    [/(\d{1,2})\/(\d{1,2})(?!\d)/g, (m) => one(+m[1] <= 12 ? nextMonthDay(today, +m[1], +m[2]) : null)],
    [/내일모레|모레/g, () => one(addDays(today, 2))],
    [/글피/g, () => one(addDays(today, 3))],
    [/오늘/g, () => one(today)],
    [/내일/g, () => one(addDays(today, 1))],
    [/(\d{1,3})\s*(일|주)\s*(?:뒤|후)/g, (m) => one(addDays(today, +m[1] * (m[2] === '주' ? 7 : 1)))],
    [/(?:일주일|한\s*주)\s*(?:뒤|후)/g, () => one(addDays(today, 7))],
    [/(다다음|다음|담|이번)\s*주?\s*([월화수목금토일])요일/g, (m) => {
      const weeks = { 다다음: 2, 다음: 1, 담: 1, 이번: 0 }[m[1]];
      const exact = addDays(weekStart(today), weeks * 7 + WD.indexOf(m[2]));
      // "다음 금요일" without 주 can mean the coming one.
      if (m[1] !== '이번' && !/주/.test(m[0]) && weeks === 1) return { options: uniq([coming(WD.indexOf(m[2])), exact].filter((d) => d > today)) };
      return one(exact);
    }],
    [/(이번\s*주|다음\s*주)?\s*주말/g, (m) => {
      const sat = addDays(weekStart(today), 5 + (/다음/.test(m[0]) ? 7 : 0));
      return { options: [sat, addDays(sat, 1)].filter((d) => d >= today) };
    }],
    [/([월화수목금토일])요일/g, (m) => {
      const d = coming(WD.indexOf(m[1]));
      return { options: d === today ? [d, addDays(d, 7)] : [d] };
    }],
    [/다음\s*주/g, () => ({ options: [0, 1, 2, 3, 4].map((n) => addDays(weekStart(today), 7 + n)) })],
    [/(?<![\d월])(\d{1,2})일(?!\s*(?:동안|간|차|째|치|정))/g, (m) => one(+m[1] >= 1 && +m[1] <= 31 ? nextDayOfMonth(today, +m[1]) : null)],
  ]);
}

const PART = '(오전|오후|아침|점심|낮|저녁|밤|새벽)';
const CLOCK = `(?:${PART}\\s*)?(?:(\\d{1,2})\\s*:\\s*(\\d{2})|(\\d{1,2}|${HW})\\s*시(?!간)(?:\\s*(?:(반)|(\\d{1,2})\\s*분))?)`;

function readings(part, h, m, colon) {
  if (!(h >= 0 && h <= 24) || !(m >= 0 && m < 60)) return [];
  const am = (h % 12) * 60 + m;
  const pm = am + 720;
  if (h > 12 || h === 0 || (colon && /^0/.test(colon))) return [h * 60 + m];
  switch (part) {
    case '오전': case '아침': return [am];
    case '새벽': return [am];
    case '오후': case '저녁': return [pm];
    case '낮': case '점심': return [h === 11 ? am : pm];
    // "내일 밤 1시" is said for both the night before and the night after.
    case '밤': return h === 12 ? [am + 1440] : h <= 4 ? [am, am + 1440] : [pm];
    default: return [am, pm];
  }
}
const read = (g) => readings(g[0], hourOf(g[1] ?? g[3]), g[2] ? +g[2] : g[4] ? 30 : +(g[5] ?? 0), g[1]);

export function findTimes(text) {
  const opt = (list) => (list.length ? { options: list.map((start) => ({ start, end: null })) } : null);
  const found = collect(text, [
    [new RegExp(`${CLOCK}\\s*(?:부터|에서|~|-|–)\\s*${CLOCK}(?:\\s*까지)?`, 'g'), (m) => {
      const a = m.slice(1, 7);
      const b = m.slice(7, 13);
      let starts = read(a);
      let ends = read(b);
      // "오후 3시부터 5시까지": the later clock follows the earlier one.
      if (!b[0] && ends.length > 1 && starts.length === 1) ends = [ends.concat(ends.map((e) => e + 1440)).filter((e) => e > starts[0]).sort((x, y) => x - y)[0]];
      if (!starts.length || !ends.length) return null;
      return { options: starts.map((s) => ({ start: s, end: ends.concat(ends.map((e) => e + 1440)).filter((e) => e > s).sort((x, y) => x - y)[0] })), range: true };
    }],
    [/정오/g, () => opt([720])],
    [/자정/g, () => opt([0, 1440])],
    [new RegExp(CLOCK, 'g'), (m) => opt(read(m.slice(1, 7)))],
  ]);
  const loose = [...text.matchAll(/(?<=(?:오늘|내일|모레|요일|일)\s*)(오전|오후|아침|저녁|밤|새벽)(?=에|\s|$)/g)]
    .map((m) => ({ start: m.index, end: m.index + m[0].length, hint: m[1], options: [] }))
    .filter((h) => !found.some((f) => f.start < h.end && f.end > h.start));
  return [...found, ...loose].sort((a, b) => a.start - b.start);
}

export function findDurations(text) {
  return collect(text, [
    [new RegExp(`(\\d{1,2}|${HW})\\s*시간(?:\\s*(반)|\\s*(\\d{1,2})\\s*분)?(?:\\s*(?:동안|정도))?`, 'g'), (m) => ({ minutes: hourOf(m[1]) * 60 + (m[2] ? 30 : +(m[3] ?? 0)) })],
    [/(\d{1,3})\s*분\s*(?:동안|간|짜리|정도)/g, (m) => ({ minutes: +m[1] })],
  ]).filter((d) => d.minutes > 0 && d.minutes <= 1440);
}

export const findPlace = (masked, raw) => {
  const m = masked.match(/([가-힣A-Za-z0-9]+(?:\s?(?:역|점|관|호|층|카페|학교|병원))?)에서(?=\s|$)/);
  return m ? { start: m.index, end: m.index + m[0].length, value: raw.slice(m.index, m.index + m[1].length) } : null;
};

export const isDeadline = (seg) => /까지|마감|제출|데드라인/.test(seg);
export const STRONG = /[\n;!?]+|\.(?=\s|$)/g;
export const WEAK = /\s*,\s*(?:그리고\s+)?|\s+(?:그리고|그 ?다음에?|또)\s+|(?<=[가-힣]{2})(?:하고|이고|고)\s+/g;

export function cleanTitle(s) {
  let t = s.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4; i += 1) {
    t = t.replace(/^(?:에는|에|은|는|까지|부터|쯤|정도|그리고|나|저|제가|내가|[,·:\-])(?=\s|$)\s*/, '')
      .replace(/\s*(?:[,.:]|(?:있어요?|있습니다|있음|있다|잡아 ?줘|추가해 ?줘|등록해 ?줘|넣어 ?줘|해야 ?(?:돼|해|함|된다|한다)요?|가야 ?(?:돼|해|함)요?|하기로 했어요?|예정(?:이야|이에요)?|까지|에))$/, '');
  }
  return t.replace(/(?<=\s)(?:에는|에|까지|쯤)(?=\s)/g, '').replace(/([가-힣]{2,})(?:을|를|이|가)$/, '$1').replace(/\s{2,}/g, ' ').trim();
}
