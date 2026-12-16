# Reefwinder

A glowing deep-sea shooter for the browser. The Lantern Eel is winding down
through a coral reef towards your diving bell. Blast it apart before it
reaches the sea floor, and watch out for everything else that lives down here.

No build step and no dependencies: open `index.html` in any modern browser
and play.

## How to play

| Action | Keyboard | Mouse | Touch |
| --- | --- | --- | --- |
| Move | Arrow keys or WASD | Move the pointer over the reef | Drag (the diver stays just above your finger) |
| Fire | Space, Z or J (hold for auto-fire) | Hold the mouse button | Fires while you touch |
| Start / restart | Enter or Space | Click | Tap |
| Pause | P or Esc | Pause button | Pause button |
| Sound on/off | M | Sound button | Sound button |

Your diving bell moves freely inside the lit band at the bottom of the reef.
You can only have one shot in the water at a time, so shots fire faster the
closer you are to your target.

### What lives in the reef

- **Lantern Eel** (head 100, body 10). It swims sideways and drops a row each
  time it bumps a wall or a polyp. Shoot a body segment and the eel splits in
  two, with each half going its own way, and the hit segment turns into a new
  coral polyp. Once the eel reaches the floor, it roams the diver's band and
  little hatchlings start swimming in from the sides.
- **Coral polyps** (1 point). They take three hits and block both the eel and
  your diving bell. If you lose a life, damaged polyps are mended for 5 points
  each.
- **Drift jelly** (200, 500 or 900). Pulses down towards you, melting polyps it
  drifts through. The closer it is when you hit it, the more it is worth.
- **Ink squid** (250, from wave 2). Darts across the reef and leaves ink clouds
  that soak up your shots for a few seconds.
- **Puffer** (from wave 3). The first hit inflates it (20). Hit it again
  quickly to pop it for 300. Leave it and it bursts into spines that hurt you
  and grow into new polyps where they land.
- **Glow crab** (400, from wave 2). Scuttles along the floor eating polyps in
  the diver's band.
- **Pearl**. Sometimes dropped when you hit an eel's head. Catch it for 10
  seconds of twin shots.

You start with 3 lives and earn another every 15,000 points (6 at most).
Each wave the eel is faster, more of it breaks off into separate heads, and
the reef fills with more trouble. The five best dives are kept in your
browser's local storage, with the wave reached and the date.

## Running it

- **From disk:** open `index.html`. Everything uses classic scripts, so it
  works straight from the file system.
- **Local server (optional):** `npx serve .` or `python3 -m http.server`,
  then open the address it prints.
- **GitHub Pages:** in the repository settings, open *Pages*, choose
  *Deploy from a branch*, pick `main` and `/ (root)`. The game will then be at
  `https://klongshore.github.io/centipede-from-duet/`.

## Tests

The game rules live in `src/engine.js`, which has no DOM code, so they run
under Node's built-in test runner (Node 18 or newer):

```
npm test
```

The tests cover eel movement and splitting, scoring, every creature, the
diver's movement limits, lives and waves, the high score table, and a ten
minute simulated run by a simple bot.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `style.css` | The page |
| `src/engine.js` | Game rules and state, plus the high score table |
| `src/render.js` | Draws the reef, creatures, HUD and menus on the canvas |
| `src/audio.js` | Sound effects generated with the Web Audio API (no audio files) |
| `src/main.js` | Keyboard, mouse and touch input and the game loop |
| `tests/` | `node --test` suites |
