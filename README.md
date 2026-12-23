# Jellyfin on an older HbbTV TV

This project lets you browse a Jellyfin library and play videos using a TV
remote. It was built and tested on older TVs that report HbbTV 1.5. Newer TVs
have not been tested. I created it to make my Pansonic devices from 2014-2018
access Jellyfin in a more convenient way then using DLNA 
Tested with a DMR-BST750, TX-55AS800 and TX-55EXW584

The app is meant for a trusted home network, not for putting on the public
internet. You need a Jellyfin server and a small web server that the TV can
reach.

## For viewers

### Set it up

Someone setting up the app will need to:

1. Put the Jellyfin server's address in [src/jellyfin.js](src/jellyfin.js).
   Include the port if there is one, and do not add a slash at the end.
2. Serve the files in [src/](src/) from a web server the TV can reach.
3. If the app's web address and Jellyfin's address are different, add the
   app's address to Jellyfin's allowed CORS origins in its networking
   settings. For example, `http://tv-app.local:8080` is an origin; do not
   include a page name such as `/index.html`. If both are on the same origin,
   there is nothing to change in Jellyfin for this.
4. Set up how the TV will be told to open the app. A TV does not open an
   arbitrary page just because you press Red: a channel's HbbTV signal has to
   provide the address. If you cannot send your own DVB stream with that
   address, use the DNS server method below to redirect a channel's address on
   your home network.

#### Redirect a channel's Red-button address with Pi-hole

When you press Red, an HbbTV channel can tell the TV which web address to
open. The Pi-hole/DNS entry method makes the TV reach your app's server when it asks
for that channel's address. This is the launch method used here; the
alternative is to send a custom DVB stream that tells the TV to open your
app's address.

1. Make sure the TV uses your Pi-hole or other DNS server for DNS.
   You can usually do this in your router's DHCP settings or in the TV's network settings.
2. Press Red on a channel whose HbbTV service you do not use. In Pi-hole's
   Query Log, look for a domain requested by the TV at that time. Filter by
   the TV's IP address if other devices make the log hard to read.
3. In Pi-hole's **Local DNS** settings, add a DNS record for that hostname
   pointing to the local IP address of the web server hosting this app.
   For example, my TV requested `rtl-digitaltext.rtl-hbbtv.de`; I mapped that
   name to my own server because I did not use that channel's HbbTV service.
4. Make sure that web server serves this app when the TV requests that
   hostname. The channel may request a particular page path, so check the
   address shown in the TV's HbbTV settings or your web server log if it
   doesn't open the app.

This changes DNS only for devices using your Pi-hole; it does not change the
public DNS record. Choose a service you do not use, and do not do this on a
network where other people expect that channel's HbbTV service to work. A TV
may cache DNS answers, so restarting it or waiting for the cache to expire
may be necessary after adding the record. You can remove the local DNS record
to restore the normal destination.

### Sign in and browse

Sign in with the same Jellyfin username and password you use elsewhere.
The app remembers your sign-in on devices that keep cookies enabled. Press
Green in the library browser to sign out. If the TV clears its cookies, sign
in again.

Use the arrow keys to move around and **OK** to open a library, folder, or
details page. Details pages also show cast and recommendations when Jellyfin
has them. **Play** starts a video from the library or resumes it when Jellyfin
has saved a position. In details, choose Play to start it. **Back** returns
to the previous screen; from the home screen, Back closes the app.

Inside a library or folder, Yellow opens filters. You can search by title,
genre, watched status, or audio language, and sort by title or recently
added. Blue marks a playable video watched or unwatched.

### While watching

- **OK** pauses or resumes.
- **Left/Right** seeks by 30 seconds; **Rewind/Fast Forward** seeks by
  five minutes.
- **Back** stops playback and returns to the previous screen.
- **Green** opens audio-track selection when tracks are available.
- **Yellow** opens video and audio conversion choices. Most viewers can leave
  these on Automatic.

The app does not display subtitles. Some trailers open an external YouTube
player, which needs internet access and may not work on older TVs.

### What to expect in a computer browser

A computer browser is useful for checking the interface, but it does not
behave like an HbbTV 1.5 TV. On a PC, the app uses the browser's built-in video
player. This is not a special HbbTV 2.0 mode; it is simply the playback path
used when the device does not identify itself as an HbbTV 1.5 receiver. The
app makes that choice from the device's browser identification; it does not
detect or emulate HbbTV 2.0.
Computer-browser playback has not been tested or confirmed to work. A playback
error there does not tell us whether playback will work on your HbbTV 1.5 TV.
The exact error message (and the browser's developer-console details) is
needed to tell why that browser rejected the video.

### Keep it on your home network

The example server address uses **unencrypted HTTP**. With HTTP, other people
on the network may be able to see your password, sign-in token, or video
traffic. The app also keeps its sign-in token in browser storage, and video
links may contain that token. Use it only on a trusted private network.

If sign-in or playback fails on the TV, check that the TV can reach both the
app's web server and Jellyfin. If they use different web addresses, check
Jellyfin's allowed CORS origins. Playback may also depend on whether Jellyfin
can convert the video to a format the TV understands.

## For developers

The notes below describe implementation and compatibility behavior. They are
not needed to install or use the app. In this document, “the TV player” means
the video player built into the HbbTV 1.5 receiver. A PC browser uses its own
HTML video player instead; that path is included for convenience, not claimed
as a tested HbbTV 2.0 implementation. The code calls the older TV's built-in
media interface OIPF; it is part of the HbbTV environment, not a separate app
or server that users need to install.

### Interface and playback behavior

The home screen has up to four horizontal rows: Libraries, Continue watching,
recent movies and recent series. Empty rows are hidden, and the scrollbar
disappears when all remaining rows fit. The screen shows two and a half rows,
with a slim scrollbar on the right. Up/Down scrolls between populated rows;
Left/Right slides through up to five full cards, just like the details
screen. Each populated row shows the selection position and total
with arrows only in available directions (for example, `< 3 / 8 >`).
Up/Down keeps the
same visible column, landing on the last card if the row is shorter.
Each row keeps its horizontal scroll position.
Libraries are available immediately, while the other rows
load independently (up to 20 entries each). OK opens a video's details
or opens a series to browse its seasons. Recent episodes are grouped
by series. Movie and series headings use your library names when available.

On the home screen and in folders, press **Play** (or Play/Pause) on a
video to start or resume it directly. **OK** opens the details screen.
There is no double-press shortcut. Use Left/Right to choose an action
and OK to activate it. Restart starts from zero without first erasing
saved progress. Full info shows the complete plot and media information;
use Up/Down to scroll long text and Back to close it.

Down moves to Cast & crew and More like this when Jellyfin provides them.
OK on a person opens their biography and titles from your library. On a
related video, OK opens its details and Play starts it directly. Back
retraces up to 12 detail pages (including the current page) and returns
to the original selection. Back can leave a pending watched update; the
server may still apply it, but a late response cannot take over the screen.
Playback from details returns to that page when stopped.

Trailer appears for supported YouTube links in Jellyfin's `RemoteTrailers`.
Selecting it loads an external YouTube privacy-enhanced embed (requires
internet access). The loading message tracks the embedded page loading,
not the start of video playback. Some older receivers cannot play embedded YouTube videos,
or autoplay may be blocked. The short link below the player can also be
opened on another device. Back or Stop closes the trailer.

Inside a library, use the arrow keys and OK to browse. The gallery
loads ten items at a time; continue moving across a page boundary to load the
next or previous page. Select a title that does not fit under its image to see
the full title above the controls. Press Yellow in a library or folder to filter
by title, genre, watched status or audio language, or to sort by title or recently
added.
Artwork requests use the TV's reported `devicePixelRatio` for higher-resolution
images while keeping the same layout size. Devices without a usable pixel ratio,
including older HbbTV 1.5 receivers, request images at 1x resolution.
Filters search the current folder and its subfolders; without filters, the
gallery shows the current folder's direct children. Audio options are loaded
from the available audio tracks in that folder and its subfolders when opening
the filter screen. In the filter screen, use Up/Down to select a field,
Left/Right to change an option, and OK on Apply, Reset or Cancel. Reset clears
the form; select Apply to update the gallery.

Press Play in the gallery for immediate playback.
Compatible originals use Direct Play. Otherwise the app requests continuous
MPEG-TS, allowing video and audio copy (H.264/MPEG-2, AAC/AC-3/E-AC-3/MP2).
On the DMR (DIGA), automatic playback requests E-AC-3 (Dolby Digital Plus)
for all DTS and DTS-HD tracks, even if the player advertises DTS. Copying
DTS produced silent playback. Multichannel AAC still uses AC-3 to avoid
stereo HDMI output. Both conversions allow up to six channels and video
copying. `Auto: EAC3` or `Auto: AC3` indicates the request, not confirmation
of HDMI output. Stereo AAC and Dolby tracks keep the usual copy preference.
The televisions and
manual Yellow profiles are unchanged. The same policy applies to every title.
For an unsupported format or
unexpected early end, the OIPF player
can retry an original with MPEG-TS copying preferred, then full encoding.
It does not fall back to generated MP4.

During playback, OK pauses or resumes. Left/Right jumps by 30 seconds;
Rewind/Fast Forward jumps by five minutes (412/417). Up/Down does not seek.
These are position jumps, not speed changes. The timeline previews the
accumulated target and the app seeks once, 500 ms after the last press.
Back stops playback and immediately returns control to the gallery. Jellyfin
saves progress and refreshes the listing in the background without resetting
your selection. During normal playback, **Yellow** opens Transcoding.
Use Up/Down to highlight Video or Audio and Left/Right to change its value.
The right column shows the applied settings while you edit. OK applies both
changes in one restart at the current or previewed position. Yellow or Back
cancels. Blue is unassigned during playback.

- **Video:** Automatic, Prefer stream copy, or Encode H.264.
- **Audio:** Automatic, Prefer stream copy, Dolby Digital (AC-3), Dolby
  Digital Plus (E-AC-3), AAC multichannel, or AAC stereo. The multichannel
  encoders allow up to six channels; they do not turn stereo into 5.1.

Both settings on Automatic restore the default policy. Manual combinations
use MPEG-TS and do not silently fall back to stereo. Automatic audio retains
the DMR conversion rules even with forced H.264 video. Prefer stream copy
lets Jellyfin copy compatible tracks instead. Applied settings are requests,
not confirmation of the delivered codecs.

The centered playback bar keeps a 10% margin on both sides and below the
controls. The button hints span the progress bar width, with vertical
dividers between actions. The upper right shows resolution, frame rate, video codec, audio
codec and channel count when available. `Source` and `Direct` describe the
original track. `Test` is the request, not a measured result. `Jellyfin`
shows the session's reported output, not the source channel count. If the
server provides no output details, it says `unconfirmed`. `Player` shows
the active OIPF stream component when the receiver exposes it. The OIPF
channel count can be 5 for 5.1 (excluding LFE). Neither reading measures
HDMI output; check the amplifier's input signal for that. A frame rate marked
`src` is the original movie rate, not the server's encoding speed.

Press **Green during playback** to see the current Jellyfin source's audio
tracks. Use Up/Down and OK to choose, or Green/Back to cancel. Track numbers
are Jellyfin stream indexes. Default is not necessarily the active track.
For Direct Play the app tries native switching when the player exposes all
embedded tracks and the language identifies the selection uniquely. If the
player cannot confirm the switch, or the stream is server-generated, the app
requests the selected index from Jellyfin at the current position. This
restarts playback immediately even when paused. Seeks and TS fallbacks
retain the selection for this video only. The diagnostic Direct Play only
profile cannot use a server fallback. Green still signs out in the gallery.

### Diagnostics

Open Diagnostics with Yellow on **Libraries** to inspect receiver details,
enable logging, reopen the last normally selected video in this session, or
search for a video by title. Enter part of a title, press Down, then OK on
Search. Up/Down selects a result, Left/Right pages by eight, and OK opens the
manual profile picker. Back returns to the same results.

In the picker, Up/Down selects a test, OK starts it and Back cancels.
Automatic here retains the earlier device-profile strategy for comparison.
Direct play only requires Jellyfin to approve the original.
Manual MP4 and MPEG-TS tests request an HTTP stream even for playable originals:
prefer copying both tracks, prefer copying video with AAC stereo encoding,
or encode H.264 and AAC stereo. Copy is permission, not a guarantee. Check
the overlay for Jellyfin's actual status when available. Manual profiles
do not retry with another profile and may exceed the TV's capabilities.
Left/Right in a manual stream test switches seek and pause/resume between
server restart (default) and experimental native controls. These requests
do not create indexed static files.

Choose **Receiver capabilities and errors** in Diagnostics. Use arrows
to page through the user agent, reported OIPF profiles, HTML5 MIME and codec
tests and MSE support. Back returns to Diagnostics.

On the home screen, in the gallery and in details, the Blue (Watched) hint
appears only for playable videos. Blue toggles watched status and is
ignored for other selections. At the home screen, Red and Back release all
remote keys and ask the TV to destroy the application. If the channel still
signals autostart, the TV should start a fresh instance that listens for Red.
If destruction throws or the old instance is still running three seconds
later, it restores Red-only listening with the interface hidden.
Elsewhere, Red hides the interface and keeps only Red registered to reopen it.
In a desktop browser, Back at the home screen hides the interface
and F1 simulates Red; HybridTvViewer maps the
coloured buttons to keyboard keys.

The client sends a device profile to Jellyfin before playback. HbbTV 1.5
receivers use their OIPF capability descriptions; HTML5 players use
`canPlayType`. DTS is enabled only for a matching container and video codec:
an explicit HTTP OIPF video profile ending in `_DTS`, or an HTML5 `probably`
for `dtsc` with an unknown-codec control rejected. A generic `maybe` or an
HDMI receiver supporting DTS is not enough. This does not imply DTS-HD
support. Check **Diagnostics → Receiver details** for `DTS profiles`.
There is no manual DTS override. Detection covers AVC and MPEG-2 video in reported
MP4 or MPEG-TS formats. Receiver diagnostics show the recognized
video/container combinations used by the app; an assumed fallback is labeled
as such. These reports do not guarantee playback, and audio compatibility also
matters. The app does not set resolution, frame-rate or
codec-level limits. For streaming it requests Jellyfin's maximum 32-bit bitrate
(2,147,483,647 bps), because leaving it unset can produce very low-resolution
transcodes. Jellyfin's own settings may still impose restrictions.
When HbbTV 1.5 capabilities are unavailable, AVC/AAC in MP4 is the fallback.
In the diagnostic Automatic profile, an HbbTV 1.5
receiver advertising MPEG-TS receives a server stream in that container, with
the video and audio codec combinations it reports. Jellyfin can then copy
compatible tracks, including MPEG-2 video, and transcode incompatible tracks.
Other players use AVC/AAC in MP4. An unsupported-format error or unexpected
early end at the start of direct playback triggers one transcoding retry with
audio and video stream copying disabled. If a server stream fails early, the
app can retry once with the other container. Device reports can
be incomplete or inaccurate, and Jellyfin must be configured and permitted to
transcode when needed. Playback that remains loading for 30 seconds displays
a reminder.

Subtitle selection is disabled for playback, including transcoding, to prevent
Jellyfin from burning subtitles into the video. The app does not currently
provide an alternative subtitle display.

The diagnostic playback overlay shows direct play, direct stream, or Jellyfin's actual
video and audio transcoding status. If the server cannot provide that status,
the overlay says it is unavailable. It also shows source track codecs and, for
server streams, the requested target codecs and whether stream copying is
allowed. When Jellyfin does not identify a target in the stream URL, all
eligible target pairs are shown instead. These codec details are not
confirmation of the output codecs actually decoded by the TV. Press OK during
playback to show the overlay again and pause or resume.

The client reports playback progress and attempts to resume at the saved
position. Seeking or resuming a server stream requests a new stream at that
position, which may briefly show a loading message. If Jellyfin cannot provide
the requested start position, an error is shown.
Devices reporting HbbTV 1.5 (`HbbTV/1.2.1`) use an OIPF video object instead
of HTML5 video.
HybridTvViewer emulates OIPF but does not reproduce the receiver's native
decoder; MPEG-TS direct playback is disabled for that emulator. Playback,
seeking, remote input and broadcast audio behavior vary by
TV and must be tested on the target device. The app attempts to stop the
broadcast while it is open, freeing its media decoders for playback, and
returns broadcast control when closed. If the
TV cannot stop the broadcast, its audio may continue. A TV may restart an
autostart application after a forced exit, but the
interface starts closed. The server must allow cross-origin requests from the HbbTV page.

### Development and test tools

The following tools are for development, device compatibility testing, or
optional server-side playback logging. PHP is not required for normal use.

The TV and [test loader](tests/load-app.js) load classic ES5 scripts in the order listed in [src/index.html](src/index.html). No bundler or ES module loader is required.

Run the local tests with Node.js from the repository root:

```sh
node --test tests/focus.js tests/playback-profile.js tests/poster-density.js tests/shelf-navigation.js
```

For optional device compatibility comparisons, replace the three synthetic values in `comparisonIds` in [src/diagnostics.js](src/diagnostics.js) locally with three Jellyfin video IDs. These values are not needed for ordinary use.

#### Device compatibility test sequence

On the signed-in **Libraries** screen, press **Yellow** for Diagnostics,
choose **Compare three movies**, then press **OK** for
the nine-step native seek test. It runs the three configured videos, each with three test-only policies:

1. Prefer a compatible original; otherwise request continuous MPEG-TS with
   video and audio copy allowed, subject to the DMR surround rule below.
2. Force MPEG-TS with copying preferred, even for compatible originals.
3. Force MPEG-TS with both tracks encoded as H.264/AAC stereo.

These tests do not change normal Automatic or retry with generated MP4.
After six seconds of playback each test attempts a two-second native pause,
resume, a 30-second forward seek and a seek back to 5 seconds if enough
progress was made. There is no server restart for these controls. The
`control` log and summary distinguish API rejection from unverified motion.
Clock OK requires a reading within three seconds of the target and subsequent
clock advancement. Rate picture and sound separately with the remote.

Press **Yellow again** before starting for a 24-step comparison
of all eight Jellyfin profiles, including generated MP4. Generated MP4
has previously coincided with receiver exits. Both comparisons use locally configured Jellyfin IDs (`comparisonIds`
in `src/diagnostics.js`). If any movie is unavailable to the account the run does
not start. Yellow still opens Filters inside a library.

Before starting, use Up/Down to select the first movie and Left/Right to
select its first profile. Later movies start at profile 1. In the full run,
after an interruption at M3 P4, select movie 3 and profile 5 to continue
without repeating the earlier steps. Recovery is manual. Left/Right pages
through results by movie; OK or Back returns to Diagnostics.

For a single title, choose a video in Diagnostics, press Up twice from
Automatic and choose **Run test sequence**.
The run covers all eight Jellyfin choices in menu order, including Automatic
with its normal fallbacks.
Logging is enabled for the run and restored afterwards. Each profile starts
from zero and gets up to 35 seconds to start, then 15 seconds to play. An
error, timeout or early end advances the test. The app skips Jellyfin
watch-progress reports during the run, so live transcoding details may be
unavailable. A full run may take several minutes and use substantial server CPU.

While playing, OK marks good picture and sound, Up marks black video and
Down marks missing sound. Right skips a test. Back cancels the sequence.
No input is required; unconfirmed playback is **Unrated**, not a pass.
Review the summary and press Back or OK to return to the profile picker.

#### Optional playback logging

Enable PHP on the LAN webserver for `src/playback-log.php` (served at
`/playback-log.php`). Restrict that endpoint to trusted LAN clients: it accepts
unauthenticated JSON POSTs and does not serve log contents. By default PHP
appends to the existing `logfile.txt` alongside `playback-log.php`. Grant
the PHP worker write access to that file only, not the site directory.
Keep it out of `src` so deployment does not overwrite it. Block direct HTTP
reads of the file in Apache (`Require all denied` inside a `<Files "logfile.txt">`
block) or set PHP's `HBBTV_PLAYBACK_LOG` to `/var/log/hbbtv/logfile.txt`
outside the web root. Example for that alternative with a PHP worker
running as www-data on Debian/Ubuntu:

```bash
sudo install -d -o root -g www-data -m 0750 /var/log/hbbtv
sudo touch /var/log/hbbtv/logfile.txt
sudo chown www-data:www-data /var/log/hbbtv/logfile.txt
sudo chmod 0600 /var/log/hbbtv/logfile.txt
sudo tail -f /var/log/hbbtv/logfile.txt
```

The receiver rejects symlinks. It returns 204 on
success, 503 for storage failures and 507 at 5 MiB (rotate the file and
re-enable logging). A 200 instead of 204 can mean PHP isn't being executed.

From Libraries, press Yellow and choose **Server logging**. Wait for
`on`, then select a test or return to normal playback. Toggle again to disable. Logging starts
off on each page load and disables itself on delivery failure. It sends
asynchronous, best-effort events including position samples every three
seconds during playback, buffering transitions, backward jumps and suspected
stalls (five seconds without movement). `output` records reported video/audio
codecs, dimensions and bitrate when provided by Jellyfin. Group JSON
lines by `run`, sort by `seq` and use `attempt` to separate retries. Full
Jellyfin IDs are logged as `deviceId`, `item`, `source` and `playSessionId`
as they become available. The playback ID is not the login token. Times are
UTC, positions are seconds. `selected` describes the negotiated method,
source codecs and requested targets; `stream` reports changes in Jellyfin
session status when available. Errors and seek attempts are recorded without
movie titles, credentials, playback URLs or raw exception messages. IDs and
positions still reveal viewing activity; limit access and retention.
