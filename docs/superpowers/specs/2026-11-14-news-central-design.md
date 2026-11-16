# News Central — Design

Date: 2026-11-14
Status: Approved in brainstorming, awaiting written-spec review

## Purpose

A personal news desk that shows the latest news from free sources, grouped by topic and region, with clear labels for how well confirmed each story is, and a one-click way to ask Claude for a briefing. It replaces scrolling forums and social media for news, and covers international regions that local news ignores.

## Reader profile

- Reads English, Spanish and Portuguese. Headlines are shown in their original language; no translation.
- Topics of interest: Economy, Politics, Tech / AI, Oil & Retail (retail petroleum industry), Science. Plus a daily horoscope.
- Regions of interest: Latin America (Brazil first), Ukraine, Europe, Japan, plus US and World.
- Has subscriptions (El País and others). Paywalled articles open in the user's own browser, where they are already logged in.

## Delivery stages

1. **Stage 1 (this spec):** runs on the Windows PC. Collector on a schedule, page opened by double-click.
2. **Stage 2 (later, separate spec):** same code runs on GitHub (Actions for collecting, Pages for hosting) so the page works on the Android phone anywhere. Stage 1 must not need code changes for this, only configuration.
3. **Stage 3 (later):** optional built-in briefing via the Claude API, shown inside the page.

## Architecture

```
sources.json ──> collector (Node.js, every 15 min) ──> data/news.js ──> index.html (browser)
```

Two independent parts that only share the data file:

### 1. Collector (`collector/`)

A Node.js script (Node 24 is installed; no Python). Run as `node collector/collect.js`.

Steps:

1. **Fetch** every enabled source from `sources.json` in parallel, with a 15-second timeout per source.
2. **Parse** RSS / Atom feeds into items: title, summary (plain text, trimmed to 300 characters), link, outlet, published time, language.
3. **Tag** each item with zero or more topics and regions using keyword lists in English, Spanish and Portuguese (`collector/keywords.json`). A source can also give default topics and regions (for example, OilPrice defaults to Oil & Retail; Kyiv Independent defaults to Ukraine). Items with no topic go to a hidden "Other" bucket and are only found via search.
4. **Group** items that describe the same story. Two items join the same group when their headlines share enough distinctive key terms (names, places, organizations, numbers) after removing stop words in all three languages. Groups only join items published within 36 hours of each other.
5. **Label** each group:
   - **Confirmed** — reported by 3 or more distinct news outlets.
   - **Single source** — reported by fewer than 3 news outlets.
   - **Trending online** — only social sources (Reddit, Hacker News) so far.
   - **Now confirmed** — started as Trending online, now carried by 3+ news outlets.
     The collector remembers which groups were first seen as trending (in `data/state.json`) so it can show this change.
6. **Keep** only the last 48 hours.
7. **Write** `data/news.js` as `window.NEWS = {...};` (a script file, not JSON, so the page works when opened directly from disk without a server). Also write `data/news.json` with the same data for Stage 2 and for tests.
8. **Horoscope:** once per day, fetch daily horoscopes for all 12 signs from a free horoscope source and include them in the data file. If it fails, keep yesterday's.
9. **Report** each source's result (ok, item count, or the error) in the data file under `sources`.

### 2. Page (`index.html` + `app.js` + `styles.css`)

Opened by double-clicking `index.html`. Loads `data/news.js`, then draws the page. No build step, no framework.

**Layout: topic columns (chosen option B).**

- **Top bar:** region filters (All, Latin America, Ukraine, Europe, Japan, US, World), search box, "Updated N min ago", light/dark switch.
- **Columns:** Economy, Politics, Tech / AI, Oil & Retail, Science, Trending online. On a PC they sit side by side and scroll sideways if the window is narrow. On a phone, one column fills the screen and the user swipes between columns, with tabs showing the column names.
- **Story card:** badge, headline (original language), lead outlet, age, outlet count. Clicking expands the card to list every outlet's headline, each linking to the full article in a new tab.
- **Order inside a column:** Confirmed and Now confirmed first, by newest, then Single source by newest. The Trending online column is sorted by newest.
- **Brief me:** a button on each story card and at the top of each column. It builds a text prompt with the headlines, summaries and links of the story (or of the column's top 15 stories), asking Claude to summarize what happened, say what is confirmed by several outlets and what is not, and note differences between outlets. It copies the prompt to the clipboard, shows "Copied — paste it into Claude", and opens claude.ai in a new tab. If copying fails, it shows the text in a box to copy by hand.
- **Horoscope card:** small card in the top bar area. The sign is chosen once and saved in the browser.
- **Remembered settings** (in browser storage): region filter, theme, horoscope sign.

## Sources (initial list, editable in `sources.json`)

Each entry: name, feed URL, language, type (news or social), default topics, default regions, enabled flag.

- **World / wire:** Reuters (via available feeds), AP, BBC World, Al Jazeera, The Guardian World, Deutsche Welle.
- **Economy:** BBC Business, Guardian Business, CNBC, MarketWatch.
- **Politics / Europe:** Politico Europe, Euronews, El País (Internacional, Economía), France 24 (English).
- **Latin America:** Folha de S.Paulo, G1, Agência Brasil, BBC Brasil (Portuguese); BBC Mundo, El Tiempo (Latinoamérica, Política, Economía), Infobae América, Clarín (Argentina), El Comercio (Peru), El Pitazo and Tal Cual (Venezuela) (Spanish); MercoPress (English). Under this filter a story shows its Portuguese headline when a Portuguese outlet covers it, else its Spanish one, and Brazilian and Spanish-speaking stories alternate. A source's home region applies only when the headline names no other region and every outlet covering the story shares that region.
- **Ukraine:** Kyiv Independent, Ukrainska Pravda (English), Meduza (English).
- **Japan:** NHK World, Japan Times, Nikkei Asia (headlines).
- **Tech / AI:** Ars Technica, The Verge, TechCrunch, MIT Technology Review.
- **Oil & Retail:** OilPrice.com, Rigzone, Retail Dive, Convenience Store News, Reuters energy where available.
- **Science:** Science Daily, Nature News, New Scientist, Phys.org.
- **Social (Trending online):** Reddit r/worldnews, r/economics, r/technology, r/artificial, r/energy, r/brazil, r/ukraine, r/japan (via public RSS); Hacker News front page.
- **US:** NPR, AP US.

Feeds that turn out to be broken or blocked during the build are replaced or disabled. The list is a starting point, not a commitment to each outlet.

## Scheduling (Stage 1)

A Windows Task Scheduler task runs `node collector\collect.js` every 15 minutes while the user is logged in. A `setup-schedule.ps1` script creates and removes the task. The page itself never fetches the news, so it opens instantly.

## Errors and edge cases

- **Source down or malformed:** skipped; listed at the bottom of the page under "Sources with problems" with the error message. The rest of the page works.
- **All sources fail:** keep the previous data file instead of overwriting it with nothing.
- **Old data:** if the data is older than 60 minutes, a warning bar says when it was last updated and that the collector may not be running.
- **No data file yet:** the page explains how to run the collector for the first time.
- **Duplicate items from the same outlet:** counted once per outlet when labelling.
- **Very large groups:** a group can hold any number of items; the card shows the first 8 outlets and a "+N more" line.

## Testing

Automated tests with Node's built-in test runner (`node --test`), no extra packages:

- Feed parsing on saved sample RSS and Atom files.
- Topic and region tagging on sample headlines in all three languages.
- Grouping: same story across outlets and languages groups together; unrelated stories with a shared common word stay apart.
- Labels: Confirmed / Single source / Trending online / Now confirmed with the 3-outlet threshold.
- 48-hour cut-off.
- "All sources failed" keeps the old data.

The page is checked by opening it with a saved sample data file.

## Out of scope for Stage 1

- Phone access away from home (Stage 2).
- Built-in AI briefing and AI-based tagging (Stage 3).
- Translation of headlines.
- User accounts, logins, notifications.
- X / Twitter, Facebook, Instagram (data is paid or unavailable).

## Folder layout

```
NewsCentral/
  index.html, app.js, styles.css     page
  sources.json                       list of feeds
  collector/
    collect.js                       entry point
    fetch.js, parse.js, tag.js, group.js, label.js, horoscope.js
    keywords.json                    topic and region keywords (EN / ES / PT)
  data/                              written by the collector (news.js, news.json, state.json)
  test/                              tests and sample feeds
  setup-schedule.ps1                 creates the Windows scheduled task
  docs/superpowers/specs/            this design
```
