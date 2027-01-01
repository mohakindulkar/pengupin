# Back to Sam

Focus music that notices when you drift. A small black sphere sits on your desktop, moves with the beat and plays high-energy music. The drums leave when you wander off, and drop back in on the beat when you return.

*Sam* (say "sum") is the first beat of the rhythm cycle in Hindustani music, the point everything comes back to.

With the drums turned all the way down it still works: the warm pad goes thin and distant when you drift, and opens up again when you're back.

This is an early prototype for Windows, made to test one question: does music that reacts bring people back sooner than an ordinary playlist?

## Using it

- **Click** the sphere to open the panel. Type a first small step and press Enter. That's enough to start. The app you came from is already picked as work, and you can pick more.
- **Set the time** by pulling Sam round the ring. One turn is an hour, and past the top it goes into the next one. You can also type it, or use the arrow keys.
- The first session of the day opens with 30 seconds of music alone, then the drums drop in. Later sessions start with them.
- During a session Sam travels back to the top of the ring, moving with the music. When you drift its spikes melt and it turns violet.
- **Ten more minutes.** In the last minute the sphere asks if you need longer. The panel offers it too, during a session and at the end.
- **5 minute break.** Calm music without drums, and nothing counts as drifting. Afterwards the panel offers the step you were on, so Enter takes you back to it.
- **Today** shows a drop for every session, as big as it was long, and how often you came back.
- **Build up slowly** takes the drums from nothing to your level over 10 minutes. At 12 minutes they drop out and it builds again.
- **Park a thought** with **Ctrl+Alt+N**. Type it and press Enter: it falls into the sphere, and you are back where you were. Clicking away saves it too, and Esc throws it away. Your list is under **Parked thoughts** in the panel. Tick a thought off when it is done, or press **Do now** to make it your next step.
- **Double-click** the sphere, or press **Ctrl+Alt+P**, to pause. A pause never counts as drifting.
- **Drag** to move it. **Hover** to see the time left.
- **Drums** go from none, through half-time, to full drum and bass.
- Drum and bass is two chopped jungle breaks at a time over a deep, slow bass, with its own chords and a far-off voice. Every beat has one bar of another beat in it, for a change. Halfway up there is a quiet, sped-up break with light percussion. Half time is cut from the same jungle breaks, with the snare on the three, and calm has no drums at all. Everything is counted in eights: a beat lands on the one, stays for about 34 seconds, and its last four beats are a roll, so the next one lands on the one too. When the time is up the music finishes its line before it stops. The key goes up at every quarter of the session, with new chords, and comes home for the last tenth. There are fifteen sets of chords, and nearly all of them leave their scale. They come in pairs, a new pair with every beat, in an order that is shuffled as it goes, so a long session does not settle into a loop. They are written at the top of the harmony part of `tools/synth.js`.
- If you drift into an app, an airhorn goes off and a small question appears above the sphere: "Is WhatsApp Web work today?" Click it for yes, and the music comes back.
- With Nothing or CMF earphones paired and connected to the PC, noise cancelling turns on when you start and transparency when you pause or finish. Turn this off from the tray icon.
- The panel is frosted glass, light or dark, whichever Windows is set to. It lights up amber with the music and violet when you drift. It is always the same size: lists and choices slide up inside it. When a session ends it opens without taking the keyboard, so it never catches what you are typing.
- Everything moves, even if animations are switched off in Windows. **Sound and movement** in the panel can make it keep still.
- New versions download by themselves. The panel then shows **Restart to update**, or it installs the next time the app closes.

You have drifted after a minute in an app you didn't pick, or four minutes away from the keyboard and mouse. If you didn't pick any apps, only being away counts.

Right-click the tray icon to turn the reactions off (for comparison tests), switch to demo speed (6 and 20 seconds), or open the test log.

## Privacy

The app looks at which window is in front, on your computer only. App names, window titles and what you type are kept in memory and never saved. For its frosted glass the panel takes a picture of what is behind it each time it opens, only 24 by 45 dots, so nothing in it can be read. It stays in memory until the next one and is never saved or sent. Parked thoughts are the exception: they are saved on your computer until you tick them off. So are the length of today's sessions and how often you came back, until the next day's first session. The test log holds only times, durations and settings. The only thing the app uses the internet for is asking GitHub whether there is a new version, and downloading it. It sends nothing about you.

## Running it from source

```bash
npm install
npm start
```

```bash
npm test             # drift, session and update rules
npm run test:app     # drives the real app
npm run build:win    # makes dist/BackToSam-Setup-<version>.exe
npm run music -- <folder of samples>                  # makes src/music again (needs ffmpeg)
npm run preview -- out.wav 5 plan.json   # records a five-minute session, see tools/preview.js
```

## Where things are

| File | What it does |
| --- | --- |
| `src/drift.js` | Decides when someone has drifted or returned |
| `src/session.js` | Which layers play at each point in a session |
| `src/glass.js` | Sees the colours behind the panel, for its glass |
| `src/today.js` | Keeps the length of today's sessions |
| `src/arrange.js` | Picks the beat, the roll, the key and the chords for every bar |
| `src/foreground.js` | Asks Windows which window is in front |
| `src/earphones.js`, `src/bluetooth.js` | Switch Nothing and CMF earphones |
| `src/update.js` | Finds and installs new versions |
| `src/music/` | The music, as files that can be swapped |
| `src/ui/audio.js` | Plays the files together and makes changes on the bar |
| `src/ui/fluid.js` | Draws the ferrofluid sphere and ring |
| `tools/` | Makes the music files, and records a session without waiting for it |

## Your own music

Replace files in `src/music` with your own, keeping the names. Loops are eight bars at 170 BPM, 44.1 kHz, with 0.05 seconds of extra sound at each end so they join cleanly. `wash`, `voice`, `bass-…-held` and `bass-…-pushed` are the drum and bass versions of `pad`, `melody` and `bass-…-long`. The digit in all of their names is the quarter of the session: 0 is around D, 1, 2 and 3 are 1, 3 and 4 semitones higher. The lists of beats and rolls are at the top of `src/arrange.js`.

## Publishing a version

Change `version` in `package.json` and push. Once every test has passed on Windows, GitHub publishes it by itself. A push that keeps the same version publishes nothing. Installed copies find it within six hours, or when they next open.

## Known limits

- The installer is unsigned, so Windows shows a warning the first time.
- Apps from the Microsoft Store all look like one app, "Windows app".
- Websites are recognised from the browser tab's title, for a short list of sites.
- Earphone switching is new and has not been tried on every model.
- On Mac and Linux only being away from the computer is noticed.

See [CREDITS.md](CREDITS.md) for the work this builds on.
