# Changelog

Versions: the TV player (`config.xml`) and the Home Assistant add-on (`ha-addon/epg_builder/config.yaml`)
are numbered separately. The installer (`installer/package.json`) has its own version too.

## Add-on 2.25.4

- Voice: "remove … from watch later" — new script "IPTV: remove from Watch later" (`iptv_watchlist_remove`): by title or
  the movie that is playing; when several titles are similar, nothing is removed and the assistant asks which one.
  Update the scripts from `ha-config/iptv-assist-scripts.yaml` and expose it to Assist.

## Add-on 2.25.3

- Voice: "add this to …" — the word "this" is no longer searched as a title, it means the movie that is playing.

## Add-on 2.25.2

- Voice: "play … from minute 25" — `vod_play` takes `minute`; "go to minute 25" — command `seek_to` in the control script.
- Voice: "add this to watch later" without a title adds the movie that is playing. Update the scripts from
  `ha-config/iptv-assist-scripts.yaml` and expose "IPTV: add to Watch later" to Assist.

## Add-on 2.25.1

- Voice: when several channels match the name, the add-on does not switch but returns the options (`ambiguous_channel`), so
  the assistant can ask which one. HD/orig/country versions of one channel count as one option.
- Voice: `iptv_tv_channel` has a new field `heard` — the name as speech recognition wrote it; the add-on compares both
  spellings with the channel list. Update the script from `ha-config/iptv-assist-scripts.yaml`.

## Player 1.6.1

- Film card of a source looks like the TMDB one: original title, director and cast under the description. Everything it had
  stays: both ratings, voice-overs, quality, reviews, favourites, episodes. Needs a `tmdb_key` in the add-on.
- Film card from the main menu: when a source has only an announcement without a video, the card says so.

## Add-on 2.24.1

- TMDB films: a source page without a video is reported as an announcement, not as "not found".
- "Watch later": an announced film stays in the waiting list until a source really has the video.

## Player 1.6.0

- Main menu: "Now playing" films and "Popular series" from TMDB under "Continue". "All" opens the full list with endless
  scrolling. Needs add-on 2.24.0 and a `tmdb_key`; without a key the rows are not shown.
- Film card with description, director and cast. The film is looked up in all sources at once: "Watch" starts it in the
  voice-over chosen last time, "Voice-over and source" lists everything found. Not found — "Watch later".
- Settings → "Main menu": show or hide the rows, language of TMDB descriptions (same as the player or any TMDB language).

## Add-on 2.24.0

- TMDB catalogue for the player: lists, cards with cast, languages, and a search for a film in every source.
- "Watch later" accepts films from the TMDB catalogue.

## Player 1.5.1

- Main menu: the small playlist window became a full-screen page with a tile per playlist. The idea of a start screen with
  big tiles comes from @larsoss (#1).
- "Continue" row under the tiles: the last channel, unfinished movies and episodes, recent channels.
- Settings → "Main menu": open it at start instead of the last channel (off by default), background (glow, starry sky,
  mountains, waves, city, your own, off), scrolling effect (smooth, 3D carousel, none), an icon for every section.

## Add-on 2.23.0

- "Main menu pictures" on the add-on page: upload your own section icons and backgrounds for the TV main menu.

## Player 1.4.14

- The player declares the Samsung "resume" operation, so a TV set to open the last used app at power-on can reopen it.

## Player 1.4.13

- TV guide of a channel: ▲▼ now move the highlight while the list stays still; the list scrolls only when the highlight
  reaches the top or bottom edge. Opening the guide or changing the channel still puts the current programme in the same place.
- Channel list: arrows on both sides of the selected channel hint at ◄ (groups) and ► (TV guide).

## Add-on 2.22.16

- HA card: an "EPG" button on every channel tile with a TV guide, with or without an archive. It unfolds the guide below
  the tile and does not switch the channel (#5). One guide is open at a time.
- The guide is one list, like on the TV: past programmes (tap to play from the archive), the one on now (tap to watch the
  channel), then the next 24 hours. It opens at the current programme with the previous one above it.
- The "A 7" badge is only a mark now; the right edge of the tile opens the guide over its full height, so a miss does not
  switch the channel.

## Add-on 2.22.14

- Turning a TV on right after turning it off no longer takes ~25 s: Home Assistant drops every remote key for 15 s after
  `media_player.turn_off`, so the add-on now presses the power key through the `remote` entity (except The Frame).
- A TV that dropped off the network gets the power key as soon as Wake-on-LAN brings it back.

## Add-on 2.22.13

- "Turn the TV off" works when the player is not running (YouTube, HDMI): Assist took "the player is not running" for
  "the TV is off". `status` now reports the real power state (`tv_on`), `power_off` and `sleep` without a TV name pick
  the TV that is on, and `power_off` on a TV that is already off no longer presses the power key (`already_off`).

## Add-on 2.22.12

- A connection dropped in the middle of a gzipped EPG download no longer crashes the add-on (with it down, the HA card
  could not start the player). The previous guide stays in use and the download is retried in 30 minutes.

## Add-on 2.22.11 / Player 1.4.11

- **Dutch** (`nl`) interface language for the player, the add-on page, the HA card and Assist answers; the add-on
  option `language` accepts `nl`, movie descriptions from TMDB come in Dutch (`nl-NL`). Thanks to @larsoss (#2).
- Player: the retained `iptv/<tv_id>/channels` message stays under 200 KB. With tens of thousands of channels it was
  several MB, Mosquitto dropped the TV ("oversize packet") and MQTT reconnected every ~20 s. Now the logos are left
  out first, and if that is not enough, only the first channels are sent with `"truncated": <total>` (#3).
- Add-on: provider user names and passwords no longer appear in the log — `username`/`password`/`token` in links,
  `user:pass@` and `/live|movie|series/<user>/<pass>/` in stream links are replaced with `***` (#4).

## Add-on 2.22.10

- Voice volume commands (`volume_up`, `volume_down`, `volume`, `mute`, `unmute`, `mute_toggle`) work when the player
  is not running (YouTube, live TV, HDMI): the add-on changes the volume through the TV's `media_player`. With no TV
  named and no player running, the TV that is switched on is used. A switched-off TV answers `tv_off`.

## Add-on 2.22.9

- The card no longer uses `mqtt.publish` (Home Assistant allows it to administrators only): channel, volume,
  pause, power and every request go through the new `notify.iptv_karta` entity (`notify.send_message`, any user may
  call it); the add-on publishes only the topics the card itself uses. Together with 2.22.8 the card now fully works
  for non-admin users.

## Add-on 2.22.8

- The card's movie search, favorites, "Watch later", archive list and PIN now work for **every** Home Assistant
  user, not only administrators. Requests from the card carry `card: 1`; the add-on also puts the answer into the
  new sensor `sensor.iptv_karta_otvet`, and the card reads it with `subscribe_entities` (the `mqtt/subscribe`
  it used before is admin-only). Answers can exceed 16 KB — exclude the sensor from `recorder`.

## Add-on 2.22.7

- New section on the add-on page — **"Watch later" from a phone**: what the Android app does, a QR code to download
  it, and, if Home Assistant has the "Watch later" webhook automation, a QR code and the address for every person in
  its `phones` list (the add-on finds the automation itself). No such automation — only the explanation and a link
  to the guide.

## Android app "AssisTV: To TV" 1.0.2

- Opens `assistv-send://setup?url=…` links (the QR codes on the add-on page) and asks before saving the address.
  Older versions keep working with the same address.

## Add-on 2.22.6

- Turning a TV off (voice, card, sleep timer) also publishes `iptv/tv_off` `{tv_id, host, at}`, so other add-ons
  know at once that this TV is going dark (Home Assistant and the TV itself report it a few seconds later).

## Add-on 2.22.5

- Voice "turn on the TV" (`command: open` of `iptv/request`) answers as soon as the TV wakes up ("the TV is on,
  the player will open in a few seconds") and starts the player in the background. Before, the assistant waited
  for the player to come online — about 20 s of silence.

## Player 1.4.10

- Channel list with the programme guide on the right: the selected programme now sits at the same height for every
  channel. Before, it jumped near the bottom on channels with an archive and near the top on channels without one.
- The side channel list wraps around: ▼ on the last channel goes to the first, ▲ on the first goes to the last —
  like the tiles on the home screen.

## Installer 0.1.0 (new)

- **AssisTV Installer** (`installer/`) — installs the player, or any other `.wgt`, on a Samsung TV without Tizen Studio.
  One Windows program with a page in the browser (en/ru/uk/de): finds the TVs on the network, shows how to turn on
  Developer Mode and the exact Host PC IP and notices by itself when the TV is ready; TVs with Tizen 7+ get a Samsung
  certificate after one sign-in to a Samsung account, older ones are signed with a Tizen certificate made on the spot.
  Then it signs the package, sends it to the TV, installs and can start it. Tested on a TV with Tizen 10.
- GitHub Releases now carry `AssisTV.wgt` (the `-Legacy` build for all TVs, unsigned — the installer signs it) and
  `AssisTV-Installer.exe`; `tools/release.ps1` builds and uploads both. `tools/build-wgt.ps1 -Unsigned` builds a
  package without a signature and without Tizen Studio.
- Docs: the installer is now the first way in `docs/install-tv.md` (ru/en); broken paths in the section for
  2017–2020 TVs are fixed.

## Add-on 2.22.4

- Add-on card: listens to `iptv/request/result/#` instead of the exact topic. With the card open, Home Assistant
  could hand the add-on's answer to `sensor.iptv_otvet` as raw bytes ("JSON result was not a dictionary"), the
  attributes stayed old and voice scripts waited for the answer until the timeout — the assistant said nothing.

## Add-on 2.22.3

- Add-on: a voice command for a TV that is off starts the player right after the TV wakes up — it no longer
  waits 8 s first for the player to open by itself (it never did), so the command works about 8 s sooner.

## Add-on 2.22.2

- Add-on: favorites give the TV the add-on's own copy of the poster when it has one — saved links of a movie
  source stop working when the source moves its image server, and those favorites showed no poster.

## Player 1.4.9

- Player: rows on the movies main screen (favorites, "Watch later", categories) show at most 10 movies, then
  the "All" tile opens the full list.

## Add-on 2.22.1 / Player 1.4.8

- Player: a long movie description (HDrezka often has half a screen of text) no longer pushes the buttons off the
  screen — the description shrinks, the button column follows the focused button; ▲ from the top row of buttons
  scrolls the description (▲▼), ▼ at its end or OK — back to the buttons.
- HA card: "Share" in the movie card and a share button for the whole favorites list — title and year
  ("Se7en (1995)"), through the system share menu or the clipboard.

## Player 1.4.7

- Player: the "Watch later" row is shown only when it has movies (it appears as soon as one arrives).
- Android app "AssisTV: To TV" (`android/`): "To TV" in the menu of selected text, in Share and as a quick-settings
  tile (sends the clipboard) — sends titles and links to "Watch later" without third-party apps.

## Add-on 2.22.0 / Player 1.4.6

- **"Watch later"**: send a movie title or a link from the phone (Android "Share" or the clipboard, via an HA
  webhook — `ha-config/assistv-watchlist-webhook.yaml`) or by voice (`iptv_watchlist_add`). The add-on
  identifies the movie on Kinopoisk (links to Kinopoisk/IMDb, page titles of YouTube and other links, hashtags
  and "trailer" are cleaned away) and looks for it in all sources; what is missing is checked again daily.
- Player: the "Watch later" row first in the movies screen; movies no source has yet are grey with their poster
  and open a card with "Search again" and "Remove"; found ones have "Remove from Watch later" next to ♡.
- Add-on: `iptv/request` actions `watchlist_add {text}`, `watchlist`, `watchlist_remove {key | query}`;
  `GET /watchlist.json`, `POST /watchlist {action: add | remove | recheck}`.

## Add-on 2.21.5

- HA card: `collapse_channels: true` folds the channel list under a "Channels" row (closed on load, opens with a tap);
  the player then takes the full card width. Handy when the card shares a dashboard with other cards.

## Player 1.4.5

- Player: a first-start wizard — language, the add-on address (checked right away), the pairing code, and a
  short "which button does what" screen. Shown while the add-on address is empty.
- Player: Settings → **About** — version, licence, where the code is, and a QR code to support the project (Ko-fi).

## Add-on 2.21.4

- Home Assistant installs the add-on from ready-made images (GHCR) instead of building it on the device —
  installation and updates take seconds, not 10–20 minutes on a Raspberry Pi.

## Add-on 2.21.3

- Add-on page: links to the project and to Ko-fi at the bottom; `FUNDING.yml` for the Sponsor button on GitHub.
- `libs/THIRD_PARTY_NOTICES.md` — the MQTT.js licence for the bundled library.

## Add-on 2.21.2

- Add-on page: the playlist build time is a readable date (before: a raw ISO timestamp).
- "Video portal" is now "movie source" on the add-on page, in the HA card and in assistant replies — any plugin can be the source.
- Ready-made add-on images for aarch64, amd64 and armv7 are built on GitHub (GHCR).
- Documentation site (MkDocs), screenshots, pairing and the `-Legacy` build in the docs.

## Player 1.4.4

- Player: a movie paused for a long time no longer "ends" a few minutes after Play — the server drops the
  idle connection, and the player now reopens the movie at the same place (up to three times in a row).
- Player 1.4.3: the "Pause" label is cleared when the TV goes to sleep.
- Player: a `-Legacy` build for older TVs (Tizen 3, 2017): `tools/build-wgt.ps1 -Legacy`.
- Player: MQTT keeps its connection on old TV browsers (keep-alive pings were not sent).
- Assist scripts: each request gets its own `request_id` — two calls in one assistant reply no longer swap answers.
- Plugins: an example source plugin for Internet Archive (public-domain classic films).

## Player 1.4.2 · Add-on 2.21.1

First-run fixes, found by walking through a new TV setup:
- Player: with no add-on address the player opens Settings right on that field, with a short explanation
  (before: a black screen and a 12-second message).
- Player: when the add-on is unreachable and nothing is cached, the "No playlists" window opens with its Settings row.
- Player: a TV without channels picks up a playlist as soon as the add-on has built it and starts the first
  channel (before: only after pressing OK on the playlist, or after up to 3 hours).
- Player: the playlist window says when a playlist failed to load in the add-on or is still being prepared;
  "open" is translated.
- Player: a message at the bottom no longer covers the Save button in Settings.
- Add-on: "last seen" of a TV is a readable date, and is shown right after pairing (before: "{time}").

## Player 1.4.0 · Add-on 2.21.0 — first public release

The project is now called **AssisTV**.

### Player (TV)
- Channels, groups and your own order, logos, TV guide, archive (catch-up) with rewinding, "from the start".
- Movies and series from source plugins: categories, search, filters, series, "continue watching", quality,
  several audio tracks, Kinopoisk and TMDB ratings and reviews.
- Favourites shared by all TVs and the Home Assistant card.
- Parental control with a PIN, sleep timer, reminders, on-screen suggestions from the assistant.
- Interface in English, Russian, Ukrainian and German.
- Pairing with the add-on by a 6-digit code.

### Add-on (Home Assistant)
- Prepares playlists and the TV guide from several XMLTV sources; manual channel ↔ EPG matching.
- TV registry, power on and launching the player; MQTT for TVs through the add-on.
- "Plugins" section: install by link or file, settings form, sandbox; optional copy on the TV to work without
  Home Assistant.
- Voice control through Assist: channels, movies, TV guide, "what to watch tonight", moving playback to
  another TV.
- Home Assistant card: now playing, controls, channel tiles, movie search.

Before this release the project was developed privately; its history is not published.
