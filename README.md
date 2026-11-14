# News Central

Personal news desk: latest headlines from free news feeds, grouped by topic and region, with labels showing how well each story is confirmed.

## Daily use

Double-click `index.html`. The news updates by itself every 15 minutes while you are logged in to Windows.

- Region buttons filter every column. Search adds a "Search results" column.
- Badges: **Confirmed** (3 or more outlets), **Now confirmed** (started on social media, now confirmed), **Single source**, **Trending online** (only on Lemmy or Hacker News so far).
- **Brief me** copies the stories and a question for Claude, then opens claude.ai. Paste with Ctrl+V.
- Paywalled outlets (El País and others) open in your browser, where you are logged in.

## First-time setup

1. Install packages: `npm install`
2. Collect once: `npm run collect`
3. Start the 15-minute schedule: `powershell -ExecutionPolicy Bypass -File setup-schedule.ps1`

Remove the schedule: `powershell -ExecutionPolicy Bypass -File setup-schedule.ps1 -Remove`

## Changing sources

Edit `sources.json`. Each entry has the outlet `name` (feeds from the same outlet share a name, so they count once toward "confirmed"), an optional `section`, the feed `url`, `lang` (`en`, `es`, `pt`), `type` (`news` or `social`), default `topics` and `regions`, and `enabled`.
Reddit feeds are kept but disabled because Reddit blocks automated readers.
Topic and region keywords live in `collector/keywords.json`. A keyword ending in `*` matches any word starting with it.

## Tests

`npm test`
