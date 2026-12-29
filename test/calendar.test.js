import test from 'node:test';
import assert from 'node:assert/strict';
import { clashes, clean, fromHash, lanes, load, onDay, save, toHash, toIcs } from '../src/calendar.js';

const ev = (o) => clean({ title: 'Plan', date: '2027-01-06', start: 600, end: 660, ...o });
const memory = (v) => { const m = new Map(v ? [['saywhen.v1', v]] : []); return { getItem: (k) => m.get(k) ?? null, setItem: (k, x) => m.set(k, x) }; };

test('storage survives a round trip and ignores damage', () => {
  const s = memory();
  assert.equal(save([ev()], s), true);
  assert.equal(load(s)[0].title, 'Plan');
  assert.deepEqual(load(memory('{broken')), []);
  assert.deepEqual(load(memory('[null,{"title":"x","date":"2027-02-30"},{"title":"","date":"2027-01-01"}]')), []);
  assert.equal(save([], { setItem() { throw new Error('full'); } }), false);
});

test('repeats land on their days and not before the first one', () => {
  const gym = ev({ repeat: { freq: 'weekly', days: [0, 2] } });
  assert.equal(onDay([gym], '2027-01-04').length, 0);
  assert.equal(onDay([gym], '2027-01-06').length, 1);
  assert.equal(onDay([gym], '2027-01-11').length, 1);
  assert.equal(onDay([gym], '2027-01-12').length, 0);
});

test('clashes need a real overlap', () => {
  assert.equal(clashes([ev()], ev({ start: 630, end: 700 })).length, 1);
  assert.equal(clashes([ev()], ev({ start: 660, end: 700 })).length, 0);
});

test('overlapping plans share the width of the day', () => {
  const got = lanes([ev({ start: 600, end: 700 }), ev({ start: 630, end: 660 }), ev({ start: 800, end: 860 })]);
  assert.deepEqual(got.map((g) => [g.lane, g.of]), [[0, 2], [1, 2], [0, 1]]);
});

test('ics is escaped, folded and keeps local time', () => {
  const ics = toIcs([
    ev({ id: 'a', title: '회의, 점심; 그리고 아주 긴 제목이 이어지는 일정이라서 줄을 나눠야 합니다', place: 'A\nB' }),
    ev({ id: 'b', kind: 'deadline', allDay: true, title: 'Essay' }),
    ev({ id: 'c', start: 1380, end: 1500, repeat: { freq: 'weekly', days: [2] } }),
  ], new Date('2027-01-05T00:00:00Z'));
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  const flat = ics.replaceAll('\r\n ', '');
  assert.match(flat, /SUMMARY:회의\\, 점심\\; /);
  assert.match(flat, /LOCATION:A\\nB/);
  assert.match(flat, /DTSTART:20270106T100000\r\n/);
  assert.match(flat, /SUMMARY:Due: Essay\r\nDTSTART;VALUE=DATE:20270106\r\nDTEND;VALUE=DATE:20270107/);
  assert.match(flat, /DTSTART:20270106T230000\r\nDTEND:20270107T010000\r\nRRULE:FREQ=WEEKLY;BYDAY=WE/);
});

test('share links round trip and reject junk', () => {
  const hash = toHash([ev({ title: '치과 🦷', place: 'Seoul' }), ev({ kind: 'deadline', allDay: true })]);
  assert.match(hash, /^#w=[\w-]+$/);
  assert.deepEqual(fromHash(hash).map((i) => [i.title, i.kind, i.start]), [['치과 🦷', 'event', 600], ['Plan', 'deadline', null]]);
  for (const bad of ['', '#w=', '#w=%%%', '#w=AAAA', `#w=${btoa('{}')}`, `#w=${btoa('[[1,2]]').replace(/=/g, '')}`]) assert.equal(fromHash(bad), null);
});
