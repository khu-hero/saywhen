import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as en from './parse/en.js';
import * as ko from './parse/ko.js';
import { addDays, weekStart } from './parse/dates.js';
import { looksKorean, openQuestion, parse, settle } from './parse/parse.js';
import { clashes, clean, fromHash, isPast, lanes, load, onDay, save, storageKey, toHash, toIcs, weekOf } from './calendar.js';
import { WORDS, clock, dayLabel, dayName } from './words.js';

const pad = (n) => String(n).padStart(2, '0');
const localNow = () => {
  const d = new Date();
  return { today: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, minute: d.getHours() * 60 + d.getMinutes() };
};
const toInput = (min) => (min === null ? '' : `${pad(Math.floor((min % 1440) / 60))}:${pad(min % 60)}`);
const fromInput = (v) => (/^\d\d:\d\d/.test(v) ? +v.slice(0, 2) * 60 + +v.slice(3, 5) : null);
const WD_ISO = weekOf('2027-01-04');

function useNow() {
  const [now, setNow] = useState(localNow);
  useEffect(() => {
    const t = setInterval(() => setNow(localNow()), 30000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function App() {
  const now = useNow();
  const [lang, setLang] = useState(() => {
    try { return localStorage.getItem('saywhen.lang') ?? (navigator.language?.startsWith('ko') ? 'ko' : 'en'); } catch { return 'en'; }
  });
  const w = WORDS[lang];
  const [items, setItems] = useState(() => load());
  const [kept, setKept] = useState(true);
  const [text, setText] = useState('');
  const [answers, setAnswers] = useState({});
  const [monday, setMonday] = useState(() => weekStart(localNow().today));
  const [notice, setNotice] = useState(null);
  const [editing, setEditing] = useState(null);
  const [shared, setShared] = useState(() => fromHash(location.hash));

  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem('saywhen.lang', lang); } catch { /* the choice lasts for this visit */ }
  }, [lang]);
  useEffect(() => {
    const other = (e) => { if (e.key === storageKey) setItems(load()); };
    const hash = () => setShared(fromHash(location.hash));
    addEventListener('storage', other);
    addEventListener('hashchange', hash);
    return () => { removeEventListener('storage', other); removeEventListener('hashchange', hash); };
  }, []);
  useEffect(() => {
    if (!notice || notice.stay) return undefined;
    const t = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(t);
  }, [notice]);

  const commit = (next, message) => {
    const before = items;
    setItems(next);
    setKept(save(next));
    setNotice({ message, undo: () => { setItems(before); setKept(save(before)); setNotice(null); } });
  };

  const drafts = useMemo(() => {
    const found = text.trim() ? parse(text, { today: now.today, lang: looksKorean(text) ? ko : en }) : [];
    const seen = {};
    return found.map((d) => {
      // An answer belongs to the words it was given for, so typing on does not lose it.
      const raw = text.slice(d.source.start, d.source.end).trim();
      seen[raw] = (seen[raw] ?? 0) + 1;
      const key = `${raw}#${seen[raw]}`;
      const a = answers[key] ?? {};
      const merged = { ...d, key };
      if (a.title) merged.title = a.title;
      if (a.date) merged.dateOptions = [a.date];
      if (a.time !== undefined) {
        merged.allDay = a.time === null;
        merged.timeOptions = a.time === null ? [] : [a.time];
      }
      const ask = openQuestion(merged);
      return { ...merged, ask, asked: { date: d.dateOptions.length !== 1, time: !d.allDay && d.timeOptions.length !== 1 }, item: ask ? null : settle(merged) };
    });
  }, [text, answers, now.today]);

  const ready = drafts.filter((d) => d.item);
  const answer = (key, part) => setAnswers((all) => ({ ...all, [key]: { ...all[key], ...part } }));
  const addReady = () => {
    const fresh = ready.map((d) => clean({ ...d.item, id: crypto.randomUUID() }));
    commit([...items, ...fresh], w.added(fresh.length));
    const left = drafts.filter((d) => !d.item).map((d) => text.slice(d.source.start, d.source.end).trim());
    setText(left.join('\n'));
    if (!left.length) setAnswers({});
    setMonday(weekStart(fresh[0].date));
  };

  const week = weekOf(monday);
  const weekItems = items.filter((i) => week.some((d) => onDay([i], d).length));
  const copyLink = async () => {
    const url = `${location.origin}${location.pathname}${toHash(weekItems)}`;
    try { await navigator.clipboard.writeText(url); setNotice({ message: w.copied }); } catch { setNotice({ message: w.copyFail, link: url, stay: true }); }
  };
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toIcs(items)], { type: 'text/calendar' }));
    a.download = 'saywhen.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const closeShared = () => { history.replaceState(null, '', location.pathname + location.search); setShared(null); };

  return (
    <>
      <header class="top">
        <h1 class="mark">Saywhen</h1>
        <div class="langs" role="group" aria-label="Language">
          {[['en', 'English'], ['ko', '한국어']].map(([id, name]) => (
            <button key={id} type="button" aria-pressed={lang === id} onClick={() => setLang(id)}>{name}</button>
          ))}
        </div>
      </header>

      <main>
        {shared && (
          <section class="shared" aria-label={w.shared}>
            <h2>{w.shared}</h2>
            <ul>{shared.map((i) => <li key={i.id}><b>{i.title}</b> <span>{when(i, lang, w)}</span></li>)}</ul>
            <div class="row">
              <button type="button" class="primary" onClick={() => { commit([...items, ...shared], w.added(shared.length)); setMonday(weekStart(shared[0].date)); closeShared(); }}>{w.sharedAdd}</button>
              <button type="button" class="quiet" onClick={closeShared}>{w.sharedClose}</button>
            </div>
          </section>
        )}

        <Composer {...{ text, setText, drafts, lang, w }} onEnter={() => ready.length && addReady()} />

        {!text && items.length === 0 && (
          <div class="start">
            <p>{w.lead}</p>
            <h2>{w.try}</h2>
            <ul>{w.examples.map((x) => <li key={x}><button type="button" onClick={() => setText(x)}>{x}</button></li>)}</ul>
          </div>
        )}

        {drafts.length > 0 && (
          <section class="drafts" aria-live="polite">
            {drafts.map((d) => <Draft key={d.key} {...{ d, w, lang, now, items }} answer={(part) => answer(d.key, part)} />)}
            <div class="row end">
              {drafts.length > ready.length && <span class="waiting">{w.waiting(drafts.length - ready.length)}</span>}
              <button type="button" class="primary" disabled={!ready.length} onClick={addReady}>{w.add(Math.max(1, ready.length))}</button>
            </div>
          </section>
        )}

        {(items.length > 0 || drafts.length > 0) && (
          <Week {...{ week, items, now, lang, w, setMonday, ghosts: drafts, onOpen: setEditing }} />
        )}
        {items.length > 0 && (
          <div class="row tools">
            <button type="button" class="quiet" onClick={download}>{w.ics}</button>
            <button type="button" class="quiet" disabled={!weekItems.length} onClick={copyLink}>{w.share}</button>
          </div>
        )}
        {!kept && <p class="warn" role="alert">{w.notKept}</p>}
      </main>
      <footer>{w.foot}</footer>

      {editing && (
        <Editor item={editing} {...{ w }} onClose={() => setEditing(null)}
          onSave={(next) => { commit(items.map((i) => (i.id === next.id ? next : i)), w.save); setEditing(null); setMonday(weekStart(next.date)); }}
          onDelete={() => { commit(items.filter((i) => i.id !== editing.id), w.removed); setEditing(null); }} />
      )}
      <div class="notice" role="status">
        {notice && (
          <p>
            {notice.message}
            {notice.link && <input readOnly value={notice.link} onFocus={(e) => e.currentTarget.select()} aria-label={w.share} />}
            {notice.undo && <button type="button" onClick={notice.undo}>{w.undo}</button>}
          </p>
        )}
      </div>
    </>
  );
}

const when = (i, lang, w) => {
  const days = i.repeat?.freq === 'weekly' ? w.every.weekly(i.repeat.days.map((d) => dayName(WD_ISO[d], lang)).join(', ')) : i.repeat ? w.every.daily : dayLabel(i.date, lang);
  if (i.start === null) return days;
  return `${days} · ${clock(i.start, lang)}${i.end === null ? '' : ` – ${clock(i.end, lang)}`}`;
};

function Composer({ text, setText, drafts, lang, w, onEnter }) {
  const area = useRef(null);
  const speech = useRef(null);
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState('');
  const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;

  useLayoutEffect(() => {
    const el = area.current;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text, lang]);
  useEffect(() => () => speech.current?.abort(), []);

  const toggle = () => {
    if (listening) { speech.current?.stop(); return; }
    const r = new Recognition();
    const before = text.trim();
    r.lang = lang === 'ko' ? 'ko-KR' : 'en-US';
    r.interimResults = true;
    r.onresult = (e) => setText([before, Array.from(e.results, (x) => x[0].transcript).join('').trim()].filter(Boolean).join('\n'));
    r.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') setMicNote(w.micFail); };
    r.onend = () => { setListening(false); area.current?.focus(); };
    speech.current = r;
    setMicNote(w.micNote);
    try { r.start(); setListening(true); } catch { setMicNote(w.micFail); }
  };

  const marks = drafts.flatMap((d) => d.spans.map((s) => ({ ...s, unsure: (s.field === 'date' && d.ask === 'date') || (s.field === 'time' && (d.ask === 'time' || (d.ask === 'date' && d.timeOptions.length > 1))) })));
  const pieces = [];
  let at = 0;
  for (const m of marks) {
    pieces.push(text.slice(at, m.start), <mark key={m.start} class={`${m.field}${m.unsure ? ' unsure' : ''}`}>{text.slice(m.start, m.end)}</mark>);
    at = m.end;
  }
  pieces.push(text.slice(at), '\u200b');

  return (
    <section class="composer">
      <label for="plan">{w.tagline}</label>
      <div class="field">
        <div class="under" aria-hidden="true">{pieces}</div>
        <textarea id="plan" ref={area} rows={1} value={text} placeholder={w.placeholder} spellcheck={false} autocomplete="off" maxLength={4000}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); onEnter(); } }} />
      </div>
      <div class="row">
        {Recognition && <button type="button" class={`mic${listening ? ' on' : ''}`} aria-pressed={listening} onClick={toggle}>{listening ? w.stop : w.speak}</button>}
        <span class="hint">{listening ? w.listening : marks.some((m) => m.unsure) ? w.legend : micNote}</span>
      </div>
    </section>
  );
}

function Draft({ d, w, lang, now, items, answer }) {
  const hits = d.item ? clashes(items, d.item) : [];
  const day = d.dateOptions.length === 1 ? d.dateOptions[0] : null;
  const label = (iso) => (iso === now.today ? `${w.today} · ${dayLabel(iso, lang)}` : iso === addDays(now.today, 1) ? `${w.tomorrow} · ${dayLabel(iso, lang)}` : dayLabel(iso, lang));
  return (
    <article class={`draft${d.ask ? ' asking' : ''}`}>
      <div class="what">
        <h3>{d.kind === 'deadline' && <span class="due">{w.due}</span>}{d.title || w.titlePh}</h3>
        <p>
          {d.item ? when(d.item, lang, w) : [day && label(day), d.timeOptions.length === 1 && clock(d.timeOptions[0].start, lang)].filter(Boolean).join(' · ')}
          {d.place && <span class="at">{d.place}</span>}
        </p>
        {hits.length > 0 && <p class="flag">{w.overlaps(hits[0].title)}</p>}
        {d.item && isPast(d.item, now.today, now.minute) && <p class="flag">{w.past}</p>}
        {d.item && (d.asked.date || d.asked.time) && <button type="button" class="link" onClick={() => answer({ date: undefined, time: undefined, title: undefined })}>{w.change}</button>}
      </div>
      {d.ask && (
        <fieldset class="ask">
          <legend>{d.ask === 'time' ? (d.timeOptions.length ? w.which.time(dayLabel(day, lang)) : w.which.timeOpen) : w.which[d.ask]}</legend>
          {d.ask === 'title' && <TitleAnswer w={w} answer={answer} />}
          {d.ask === 'date' && (
            <div class="choices">
              {(d.dateOptions.length ? d.dateOptions : [now.today, addDays(now.today, 1)]).map((iso) => <button key={iso} type="button" onClick={() => answer({ date: iso })}>{label(iso)}</button>)}
              <input type="date" aria-label={w.which.date} min={now.today} onChange={(e) => e.currentTarget.value && answer({ date: e.currentTarget.value })} />
            </div>
          )}
          {d.ask === 'time' && (d.timeOptions.length
            ? <DayRuler {...{ d, day, items, lang }} pick={(t) => answer({ time: t })} />
            : <TimeAnswer {...{ w, d }} answer={answer} />)}
        </fieldset>
      )}
    </article>
  );
}

function TitleAnswer({ w, answer }) {
  const [v, setV] = useState('');
  return (
    <form class="choices" onSubmit={(e) => { e.preventDefault(); if (v.trim()) answer({ title: v.trim() }); }}>
      <input value={v} maxLength={200} placeholder={w.titlePh} aria-label={w.which.title} onInput={(e) => setV(e.currentTarget.value)} />
      <button type="submit" disabled={!v.trim()}>{w.set}</button>
    </form>
  );
}

function TimeAnswer({ w, d, answer }) {
  const [v, setV] = useState('');
  const start = fromInput(v);
  return (
    <form class="choices" onSubmit={(e) => { e.preventDefault(); if (start !== null) answer({ time: { start, end: d.minutes ? start + d.minutes : null } }); }}>
      <input type="time" value={v} aria-label={w.which.timeOpen} onInput={(e) => setV(e.currentTarget.value)} />
      <button type="submit" disabled={start === null}>{w.set}</button>
      <button type="button" onClick={() => answer({ time: null })}>{w.allDay}</button>
    </form>
  );
}

/** Both readings of "at 3", drawn where they would land on that day. */
function DayRuler({ d, day, items, lang, pick }) {
  const last = Math.max(1440, ...d.timeOptions.map((t) => (t.end ?? t.start + 60)));
  const pct = (m) => `${(m / last) * 100}%`;
  return (
    <div class="ruler">
      <div class="busy">
        {onDay(items, day).filter((i) => i.start !== null).map((i) => <span key={i.id} style={{ left: pct(i.start), width: pct((i.end ?? i.start + 20) - i.start) }} title={i.title}>{i.title}</span>)}
      </div>
      <div class="spots">
        {d.timeOptions.map((t) => {
          const width = Math.max(t.end ? t.end - t.start : 60, 60);
          const right = t.start > last / 2;
          return (
            <button key={`${t.start}-${t.end}`} type="button" class={right ? 'right' : ''} style={right ? { right: pct(last - Math.min(last, t.start + width)) } : { left: pct(t.start) }} onClick={() => pick(t)}>
              {clock(t.start, lang)}{t.end ? ` – ${clock(t.end, lang)}` : ''}
              {t.start >= 1440 && <small>{dayLabel(addDays(day, 1), lang)}</small>}
              {d.timeOptions.some((o) => o.start >= 1440) && t.start < 1440 && <small>{dayLabel(day, lang)}</small>}
            </button>
          );
        })}
      </div>
      <div class="ticks" aria-hidden="true">{[0, 6, 12, 18].map((h) => <span key={h} style={{ left: pct(h * 60) }}>{clock(h * 60, lang).replace(':00', '')}</span>)}</div>
    </div>
  );
}

function Week({ week, items, now, lang, w, setMonday, ghosts, onOpen }) {
  const maybe = ghosts.flatMap((d) => {
    if (d.item) return week.includes(d.item.date) ? [{ ...d.item, id: d.key, ghost: 'sure' }] : [];
    if (d.dateOptions.length > 3 || !d.timeOptions.length) return [];
    return d.dateOptions.flatMap((date) => d.timeOptions.filter((t) => t.start < 1440).map((t) => ({ id: `${d.key}${date}${t.start}`, title: d.title, kind: d.kind, date, start: t.start, end: t.end ?? t.start + 60, ghost: 'unsure' })))
      .filter((g) => week.includes(g.date));
  });
  const all = [...items, ...maybe];
  const timed = week.flatMap((day) => onDay(all, day).filter((i) => i.start !== null));
  const first = Math.min(8 * 60, ...timed.map((i) => Math.floor(i.start / 60) * 60));
  const last = Math.max(20 * 60, ...timed.map((i) => Math.min(1440, Math.ceil((i.end ?? i.start + 30) / 60) * 60)));
  const hours = Array.from({ length: (last - first) / 60 }, (_, i) => first + i * 60);
  const rem = (m) => `${(m / 60) * 2.9}rem`;
  const monthLabel = `${dayLabel(week[0], lang)} – ${dayLabel(week[6], lang)}`;
  return (
    <section class="week" aria-label={w.week}>
      <div class="row weekbar">
        <h2>{monthLabel}</h2>
        <div class="steps">
          <button type="button" aria-label={w.prev} onClick={() => setMonday(addDays(week[0], -7))}>←</button>
          <button type="button" disabled={week.includes(now.today)} onClick={() => setMonday(weekStart(now.today))}>{w.thisWeek}</button>
          <button type="button" aria-label={w.next} onClick={() => setMonday(addDays(week[0], 7))}>→</button>
        </div>
      </div>
      <div class="grid">
        <div class="hours" aria-hidden="true" style={{ height: rem(last - first) }}>{hours.map((h) => <span key={h} style={{ top: rem(h - first) }}>{clock(h, lang).replace(':00', '')}</span>)}</div>
        {week.map((day) => {
          const list = onDay(all, day);
          return (
            <div key={day} class={`day${day === now.today ? ' today' : ''}${list.length ? '' : ' free'}`}>
              <h3><span>{dayName(day, lang)}</span> <b>{+day.slice(8)}</b></h3>
              <ul class="flags">{list.filter((i) => i.start === null).map((i) => <li key={i.id}><Block {...{ i, lang, w, onOpen }} /></li>)}</ul>
              <ul class="times" style={{ height: rem(last - first), '--row': rem(60) }}>
                {lanes(list).map(({ item: i, lane, of, end }) => (
                  <li key={i.id} style={{ top: rem(i.start - first), height: rem(Math.min(end, 1440) - i.start), left: `${(lane / of) * 100}%`, width: `${100 / of}%` }}><Block {...{ i, lang, w, onOpen }} /></li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {!weekHas(all, week) && <p class="empty">{w.empty}</p>}
    </section>
  );
}
const weekHas = (all, week) => week.some((d) => onDay(all, d).length);

function Block({ i, lang, w, onOpen }) {
  const inner = (
    <>
      <b>{i.kind === 'deadline' && <span class="due">{w.due}</span>}{i.title}</b>
      {i.start !== null && <span>{clock(i.start, lang)}</span>}
      {i.place && <span>{i.place}</span>}
    </>
  );
  const kind = `block ${i.kind}${i.ghost ? ` ghost ${i.ghost}` : ''}`;
  return i.ghost ? <div class={kind}>{inner}</div> : <button type="button" class={kind} onClick={() => onOpen(i)}>{inner}</button>;
}

function Editor({ item, w, onClose, onSave, onDelete }) {
  const ref = useRef(null);
  const [f, setF] = useState({ title: item.title, date: item.date, start: toInput(item.start), end: toInput(item.end), place: item.place });
  const [bad, setBad] = useState(false);
  useEffect(() => { ref.current.showModal(); }, []);
  const set = (k) => (e) => { setBad(false); setF({ ...f, [k]: e.currentTarget.value }); };
  const submit = (e) => {
    e.preventDefault();
    const start = fromInput(f.start);
    let end = fromInput(f.end);
    // An event that ran past midnight keeps doing so when only its name changes.
    if (end !== null && item.end > 1440 && f.end === toInput(item.end)) end = item.end;
    if (start !== null && end !== null && end <= start) { setBad(true); return; }
    onSave(clean({ ...item, title: f.title, date: f.date, start, end: end ?? (start === null || item.kind === 'deadline' ? null : start + 60), allDay: start === null, place: f.place }));
  };
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="edit-h">
      <form onSubmit={submit}>
        <h2 id="edit-h">{w.edit}</h2>
        {item.repeat && <p class="hint">{w.repeats}</p>}
        <label>{w.title}<input required pattern=".*\S.*" maxLength={200} value={f.title} onInput={set('title')} /></label>
        <label>{w.date}<input type="date" required value={f.date} onInput={set('date')} /></label>
        <div class="pair">
          <label>{w.from}<input type="time" value={f.start} onInput={set('start')} /></label>
          {item.kind !== 'deadline' && <label>{w.to}<input type="time" value={f.end} onInput={set('end')} aria-invalid={bad} /></label>}
        </div>
        {bad && <p class="flag" role="alert">{w.endsAfter}</p>}
        <label>{w.place}<input maxLength={200} value={f.place} onInput={set('place')} /></label>
        <div class="row">
          <button type="submit" class="primary">{w.save}</button>
          <button type="button" class="quiet" onClick={() => ref.current.close()}>{w.cancel}</button>
          <button type="button" class="danger" onClick={onDelete}>{w.del}</button>
        </div>
      </form>
    </dialog>
  );
}
