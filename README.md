# Back to Sam

Focus music that notices when you drift. A small black sphere sits on your desktop and plays high-energy music. The drums leave when you wander off, and drop back in on the beat when you return.

*Sam* (say "sum") is the first beat of the rhythm cycle in Hindustani music, the point everything comes back to.

This is an early prototype for Windows, made to test one question: does music that reacts bring people back sooner than an ordinary playlist?

## Using it

- **Click** the sphere to open the panel. Type a first step, pick the apps you'll work in, and start.
- **Double-click** to pause. A pause never counts as drifting.
- **Drag** to move it. **Hover** to see the time left.
- One slider sets the drums, from none, through half-time, to full drum and bass.

You have drifted after a minute in an app you didn't pick, or four minutes away from the keyboard and mouse. If you didn't pick any apps, only being away counts.

Right-click the tray icon to turn the reactions off (for comparison tests), switch to demo speed (6 and 20 seconds), or open the test log.

## Privacy

The app looks at which window is in front, on your computer only. App names, window titles and what you type are kept in memory and never saved. The test log holds only times, durations and settings. The app makes no network requests.

## Running it from source

```bash
npm install
npm start
```

```bash
npm test             # drift and session rules
npm run test:app     # drives the real app
npm run build:win    # makes dist/BackToSam-<version>.exe
```

## Where things are

| File | What it does |
| --- | --- |
| `src/drift.js` | Decides when someone has drifted or returned |
| `src/session.js` | Which layers play at each point in a session |
| `src/foreground.js` | Asks Windows which window is in front |
| `src/ui/audio.js` | Makes all the music in code and drops changes on the bar |
| `src/ui/blob.js` | Draws the ferrofluid sphere |

## Known limits

- The exe is unsigned, so Windows shows a warning the first time.
- Apps from the Microsoft Store all look like one app, "Windows app".
- Websites are recognised from the browser tab's title, for a short list of sites.
- On Mac and Linux only being away from the computer is noticed.
