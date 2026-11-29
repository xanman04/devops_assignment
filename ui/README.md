# Static Bassline interface

`docker compose up --build` serves these same HTML, CSS and JavaScript files
through stock nginx at http://localhost:8080. There is no UI Dockerfile,
framework or build step. The Assignment 1 Django templates are preserved at the
`archive/a1-monolith` tag.

`config.js` is generated at runtime from `config.js.template` using the public
Discovery and Groups origins. It contains no secrets. Deployments must generate
the same file before publishing to the Azure Storage static website, and configure each API's
`UI_ORIGIN` to that exact UI origin. Never put passwords or tokens in config.

Public routes include `#near`, `#discover?q=...`, `#event/<id>`, `#genre/<slug>`, `#genre/<slug>/<subgenre-slug>` and
`#artist/<id>`. The map renderer is pinned to MapLibre 6.3.0 and uses OpenFreeMap;
network/WebGL failure leaves an ordinary event list. Artwork and the Funnel
Display font are bundled; their existing licenses and `DJ_SOURCES.md` apply.
All external music links open on their provider's site.

Browser checks are development tools, outside the deployed `ui/` directory:

```text
npm ci --prefix tools/browser
npx --prefix tools/browser playwright install chromium
node tools/browser/check_api.cjs
python tools/check_static_ui.py
```

Install the service development requirements first. The checker starts two
real processes with fresh temporary SQLite databases and synthetic accounts,
then uses a real browser for public views, account/profile forms, event
creation/following, private-group request/approval, live chat and responsive
layout. Request regressions also cover stale versus current HTML 401 responses,
gateway failures, 204 responses and provisional identity lookups. It stops its processes afterward.
Screenshots go to ignored `tools/browser/artifacts/`. CI repeats these checks;
the separate Compose job verifies real SQL Server and the container images.
`BROWSER_EXECUTABLE` optionally chooses an installed Chromium browser locally;
`PLAYWRIGHT_CORE_PATH` optionally selects an installed Playwright module.

Authenticated routes include `#login`, `#register`, `#profile`, `#my-events`,
`#create-event`, `#edit-event/<id>`, `#event-references/<id>`, `#propose-venue`,
`#moderation`, `#notifications`, `#groups`,
`#event-groups/<event-id>`, `#create-group/<event-id>`, `#group/<id>` and
`#edit-group/<id>`. Groups writes validate identity/event facts through Discovery
server-side; the browser does not join databases. A Groups outage leaves public
Discovery usable. Each notification domain reports its own failure separately.

Credentials are opaque, memory-only, expire after 15 minutes, and are discarded
on logout/full reload/current-token 401. Switching routes aborts reads and chat
polling. Late responses from an old credential cannot clear a newer login. A
new login is published only after identity validation. Private DOM is cleared
on session changes. Nothing secret is stored in browser persistent storage.

Both services scale to zero. On load the UI calls each `/health` to start them. A
read to a service that has not answered for four minutes is repeated for up to
three minutes while nothing readable comes back, and after three seconds the
loading line says it can take up to two minutes. A change waits for the health check and is then sent once, never
repeated. Readable errors, and failures of a service that has just answered, are
shown immediately (`tools/browser/check_api.cjs`).

## Converted pages and limits

The pages follow the final Assignment 1 design (markup, wording and spacing). Near
me opens on "Next two weeks" and asks for the device location to centre the map, as
Assignment 1 does; Discover shows the "Playing near me" row. The genre, subgenre and
date filters use the Discovery map endpoint and the camera is kept in
`sessionStorage` for the tab.
Event organisers (and authorised event
editors) manage the public listening links of an event from My events. The
profile page shows the signed-in person's collection: event cards, the
achievements those cards prove and the remaining locked slots. Attendance
check-in does not exist, so only imported or seeded cards appear; a new account
sees an empty collection. The profile also shows the bio, music links and a genre
chart drawn from the collected cards. Group owners manage bans on the group page, and
moderators review venues and reports.

Image upload and cropping are the deliberately deferred pages (ADR 10). The demo accounts'
avatars and the Smith Family group photo ship as small static files under `ui/assets/demo`
and are shown where Assignment 1 showed them; the services only ever return those reserved
names, never an uploaded or chosen path.

## Differences from Assignment 1

The interface is meant to match the final Assignment 1 design exactly (same markup, class
names, wording and spacing, compared page by page on the same demo data). These differences
remain, with the reason:

- **Uploads (ADR 10):** no avatar, group photo or poster upload fields and no crop screen. Only
  bundled demo pictures are shown; accounts and groups without one show a letter (this includes
  one demo avatar and one demo group photo that were left out on purpose), and the Pickle Rick
  poster is the bundled image. Avatars are shown to signed-in people only, as in Assignment 1.
- **Account activity (no activity API):** the page and its links ("Account activity", "View all
  activity and account history", "My requests and followed events") are absent; the APIs give no
  dates for listings, follows or join requests.
- **Notifications:** no "View group" or "View event" link per item (the API returns no ids).
- **Followed events:** the "Hidden", "Location pending" and unavailable statuses are not shown.
- **Groups:** tiles are listed newest first (Assignment 1: newest joined); no "You are banned"
  note; chat is not paged; there is no "Delete group" button (Assignment 1 had none; the API
  still allows it for moderators).
- **Added for the Azure deployment:** the loading line that says a first load can take up to
  two minutes, the map-failure message, a visually hidden Near me heading, a photo credit
  without a source link shown as plain text (an empty link is not accessible), a moderator
  button on the profile and a link to add listening references (they replace what
  Assignment 1's Django admin gave staff), and an accessible name on the genre picker list.
- **Discovery layout (owner's request):** Discover has a compact layout (smaller tiles, one
  spacing for every row, venue and date on separate lines, a one-line location prompt with a
  "Use my location" button). Event, genre and artist pages have tighter cards. Page titles keep Assignment 1's
  sizes (the owner preferred them), Discover uses the full window width, and its event
  tiles are 14rem wide.
- **Account page layout (owner's request):** forms are left aligned (Log in and Create account are
  centred) with tighter fields and one rule, the colour strip, under the title; My events and the collection use smaller cards (three badges a row on
  phones), and the profile's timeline ends at its last entry.
- **Demo data, not interface:** the demo accounts' join dates and the names of five unused demo
  venues differ from Assignment 1's.
- **Wording removed because a production site has no such page:** the event form no longer
  says "Add a missing profile in admin first."
- **Tap targets:** sizes are Assignment 1's, which are smaller than 44 px in places on phones.


Azure publication and read-only desktop/mobile browser checks passed on
November 20 (see [deployment evidence](../AZURE_DEPLOYMENT.md)). Authenticated
participation and both partial-failure cases were verified in production on
November 24 (see [release verification](../RELEASE_VERIFICATION.md)). The map
depends on a third-party renderer and tile provider.
