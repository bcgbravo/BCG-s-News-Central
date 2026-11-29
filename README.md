# BCG's News Central

Personal news desk: latest headlines from free news feeds, grouped by topic and region, with labels showing how well each story is confirmed.

## Daily use

Double-click `index.html`. The news updates by itself every 15 minutes while you are logged in to Windows, and an open page refreshes itself every 15 minutes too (it waits while you are searching or have the brief text open).

- Region buttons filter every column. Search adds a "Search results" column.
- Badges: **Confirmed** (3 or more outlets), **Now confirmed** (started on social media, now confirmed), **Single source**, **Trending online** (only on Lemmy or Hacker News so far).
- **Brief me** copies the stories and a question for Claude, then opens claude.ai. Paste with Ctrl+V.
- Paywalled outlets (El País and others) open in your browser, where you are logged in.
- The footer at the bottom of the page lists any sources that had problems on the last update.

## First-time setup

1. Install packages: `npm install`
2. Collect once: `npm run collect`
3. Start the 15-minute schedule: `powershell -ExecutionPolicy Bypass -File setup-schedule.ps1`

Remove the schedule: `powershell -ExecutionPolicy Bypass -File setup-schedule.ps1 -Remove`

## On your phone

A GitHub job (`.github/workflows/publish.yml`) collects the news every 15 minutes on GitHub's servers and publishes the page to GitHub Pages: https://bcgbravo.github.io/BCG-s-News-Central/ . It works with the laptop off. The page is public (anyone with the address can read it).

- Open the address in Chrome on Android, then use ⋮ > **Add to Home screen**.
- One-time setup: the repository is public, and Settings > Pages > Source is **GitHub Actions**.
- Run it by hand from the Actions tab with **Run workflow**.
- GitHub pauses the schedule after 60 days without changes to the repository and emails a warning; turn it back on from the Actions tab.
- Only the page and `data/news.js` are published; `data/state.json` stays in GitHub's job cache.

## Changing sources

Edit `sources.json`. Each entry has the outlet `name` (feeds from the same outlet share a name, so they count once toward "confirmed"), an optional `section`, the feed `url`, `lang` (`en`, `es`, `pt`), `type` (`news` or `social`), default `topics` and `regions`, and `enabled`.

- Reddit feeds are kept but disabled because Reddit blocks automated readers.
- Nature is kept but disabled because its feed now sends readers to a sign-in page instead of the news.

Topic and region keywords live in `collector/keywords.json`. A keyword ending in `*` matches any word starting with it.

## Tests

`npm test`
