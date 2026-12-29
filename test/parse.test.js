import test from 'node:test';
import assert from 'node:assert/strict';
import * as en from '../src/parse/en.js';
import * as ko from '../src/parse/ko.js';
import { openQuestion, parse, settle } from '../src/parse/parse.js';

const TUE = '2027-01-05'; // a Tuesday
const read = (text, lang = en, today = TUE) => parse(text, { today, lang });
const brief = (d) => `${d.title}|${d.dateOptions.map((x) => x.slice(5)).join('/')}|${d.timeOptions.map((t) => hm(t.start) + (t.end ? `-${hm(t.end)}` : '')).join('/')}|${d.kind}`;
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const table = (lang, rows) => {
  for (const [text, ...want] of rows) test(text, () => assert.deepEqual(read(text, lang).map(brief), want));
};

table(en, [
  ['Dentist tomorrow at 3', 'Dentist|01-06|03:00/15:00|event'],
  ['Dentist tomorrow at 3pm', 'Dentist|01-06|15:00|event'],
  ['Dentist tomorrow at 3 p.m.', 'Dentist|01-06|15:00|event'],
  ['Lunch with Ann and Bob tomorrow at noon', 'Lunch with Ann and Bob|01-06|12:00|event'],
  ['I have a team standup on Friday at 9:30 in the morning', 'Team standup|01-08|09:30|event'],
  ['call mom at 7 this evening', 'Call mom||19:00|event'],
  ['Dinner tonight at 7', 'Dinner|01-05|19:00|event'],
  ['history essay due Friday', 'History essay|01-08||deadline'],
  ['Submit the tax form by Friday 5pm', 'Submit the tax form|01-08|17:00|deadline'],
  ['Study group from 3 to 5pm on Thursday', 'Study group|01-07|15:00-17:00|event'],
  ['Study group Thursday 11-1pm', 'Study group|01-07|11:00-13:00|event'],
  ['Study group Thursday from 3 to 5', 'Study group|01-07|03:00-05:00/15:00-17:00|event'],
  ['Yoga on Saturday at 10am for 90 minutes', 'Yoga|01-09|10:00-11:30|event'],
  ['Trip planning next Friday at 2pm', 'Trip planning|01-08/01-15|14:00|event'],
  ['Trip planning Friday next week at 2pm', 'Trip planning|01-15|14:00|event'],
  ['Checkup on 3/4 at 11am', 'Checkup|03-04/04-03|11:00|event'],
  ['Checkup on 3/14 at 11am', 'Checkup|03-14|11:00|event'],
  ['Flight on January 21st at 14:20', 'Flight|01-21|14:20|event'],
  ['Flight on Jan 3 at 14:20', 'Flight|01-03|14:20|event'],
  ['Release party Friday at midnight', 'Release party|01-08|00:00/24:00|event'],
  ['Meet Sam Thursday or Friday at 4pm', 'Meet Sam|01-07/01-08|16:00|event'],
  ['quarter past four pm tomorrow coffee', 'Coffee|01-06|16:15|event'],
  ['Coffee tomorrow at half past two in the afternoon', 'Coffee|01-06|14:30|event'],
  ['book club at three thirty tomorrow afternoon', 'Book club|01-06|15:30|event'],
  ['Wait at gate for 2 people', 'Wait at gate for 2 people|||event'],
  ['Standup Monday 10am, dentist Tuesday at 3 and report due Friday',
    'Standup|01-11|10:00|event', 'Dentist|01-05/01-12|03:00/15:00|event', 'Report|01-08||deadline'],
  ['Tomorrow gym at 7am then lunch with Kim at 12:30pm',
    'Gym|01-06|07:00|event', 'Lunch with Kim|01-06|12:30|event'],
  ['Mon and Wed at 10am gym', 'Gym|01-11|10:00|event', 'Gym|01-06|10:00|event'],
]);

table(ko, [
  ['내일 3시 치과', '치과|01-06|03:00/15:00|event'],
  ['내일 오후 3시에 치과', '치과|01-06|15:00|event'],
  ['다음 주 금요일 오후 2시 반 회의', '회의|01-15|14:30|event'],
  ['다음 금요일 오후 2시 회의', '회의|01-08/01-15|14:00|event'],
  ['목요일 오후 3시부터 5시까지 스터디', '스터디|01-07|15:00-17:00|event'],
  ['금요일까지 역사 과제 제출', '역사 과제 제출|01-08||deadline'],
  ['1월 21일 14:20 비행기', '비행기|01-21|14:20|event'],
  ['내일 두 시간 동안 저녁 7시 운동', '운동|01-06|19:00-21:00|event'],
  ['오늘 밤 12시 배포', '배포|01-05|24:00|event'],
  ['내일 오전 10시 회의, 오후 2시 치과', '회의|01-06|10:00|event', '치과|01-06|14:00|event'],
  ['내일 점심 12시 민수랑 밥 그리고 금요일까지 보고서', '민수랑 밥|01-06|12:00|event', '보고서|01-08||deadline'],
]);

test('places are kept apart from the title', () => {
  const [d] = read('Coffee with Mina tomorrow at 4pm at Blue Bottle');
  assert.equal(d.title, 'Coffee with Mina');
  assert.equal(d.place, 'Blue Bottle');
  const [k] = read('내일 오후 4시 강남역에서 민아 만나기', ko);
  assert.equal(k.place, '강남역');
  assert.equal(k.title, '민아 만나기');
});

test('repeats are recognised', () => {
  assert.deepEqual(read('Gym every Mon and Wed at 7am')[0].repeat, { freq: 'weekly', days: [0, 2] });
  assert.deepEqual(read('매주 월요일 오전 7시 헬스', ko)[0].repeat, { freq: 'weekly', days: [0] });
  assert.equal(read('Vitamins every day at 8am')[0].repeat.freq, 'daily');
});

test('questions come one at a time and nothing unclear can be saved', () => {
  const [d] = read('Trip next Friday at 2');
  assert.equal(openQuestion(d), 'date');
  assert.throws(() => settle(d));
  d.dateOptions = ['2027-01-15'];
  assert.equal(openQuestion(d), 'time');
  d.timeOptions = [d.timeOptions[1]];
  assert.equal(openQuestion(d), null);
  assert.deepEqual(settle(d), { title: 'Trip', place: '', kind: 'event', repeat: null, allDay: false, date: '2027-01-15', start: 840, end: 900 });
});

test('the midnight that ends a day lands on the next date', () => {
  const [d] = read('Launch Friday at midnight');
  d.timeOptions = [d.timeOptions[1]];
  assert.equal(settle(d).date, '2027-01-09');
  assert.equal(settle(d).start, 0);
});

test('spans point back at the words they came from', () => {
  const text = 'Standup Monday 10am, dentist Friday at 3';
  const [, d] = read(text);
  assert.deepEqual(d.spans.map((s) => `${s.field}:${text.slice(s.start, s.end)}`), ['date:Friday', 'time:at 3']);
});

test('odd input never throws', () => {
  for (const t of ['', '   ', '???', '99:99', '32/45', 'at at at', '24시간', 'a'.repeat(5000), '이번 주', 'may I sit at 5', '1월 32일 회의']) {
    assert.doesNotThrow(() => { read(t, en); read(t, ko); });
  }
});
