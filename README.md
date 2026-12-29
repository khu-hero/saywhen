# Saywhen

Write a plan the way you would say it, in English or Korean. It becomes a calendar, and **it asks when you were not clear**.

> Dentist tomorrow at 3, and the history essay is due Friday

Saywhen underlines what it understood and turns the unclear part, "at 3", yellow. Then it draws 3 AM and 3 PM on that day and waits for you to tap one. The essay goes in as a deadline, not as an hour-long event.

## What it does

- Reads several plans from one sentence: days, times, ranges, lengths, places, deadlines and weekly repeats.
- Keeps every reading of an unclear word. "At 3" is two times, "next Friday" said on a Tuesday is two days, 3/4 is two dates and Friday at midnight is two moments 24 hours apart. A plan with an open question cannot be saved.
- Points out clashes and times that have already passed.
- Takes speech where the browser supports it. The browser does the transcription, and some browsers use their maker's online service for that.
- Exports to any calendar as `.ics`, and shares a week through a link that carries the plans after the `#`, which browsers do not send to a server.

There is no account, no server and no AI model. Plans stay in the browser's storage, so they are gone if you clear it and they do not follow you to another device.

## Run it

Needs Node.js 22 or later.

```bash
npm ci
npm run dev
```

`npm test` runs the parser and calendar tests. `npm run build && node e2e/run.mjs` drives the built site in Chromium, and needs [Playwright](https://playwright.dev) installed.

## Deploy it to AWS Amplify

Needs the current AWS CLI v2 and `aws login`. The app is static, so the free Basic plan is enough.

```bash
aws amplifygen3 app list                # checks your credentials
aws amplifygen3 create                  # reads amplify.jsonc and creates the app
aws amplifygen3 deploy                  # a preview to look at first
aws amplifygen3 deploy -e production    # the public one
```

## How it is put together

| File | What it holds |
|---|---|
| `src/parse/en.js`, `src/parse/ko.js` | Find dates, times, lengths and places, each with its position and all its readings |
| `src/parse/parse.js` | Splits a sentence into plans and decides what still has to be asked |
| `src/calendar.js` | Storage, repeats, clashes, `.ics` and share links |
| `src/App.jsx` | The screen, in Preact |

Three choices came from the AWS Amplify agent skill (`aws agent-toolkit add-skill --skill-name aws-amplify`): Amplify Gen 3 with an `amplify.jsonc`; no backend, because the app has nothing to keep on one; and the Content Security Policy as a `<meta>` tag added at build time, because `amplify.jsonc` cannot set response headers.

## Limits

- Repeats are weekly or daily, without an end date, and a change applies to all of them.
- Titles are what is left of the sentence, so an unusual word order can leave a stray word. You can edit any plan.

MIT licensed.
