# Color Beneath the Surface

An interactive hand-drawn crowd you can touch. At first everyone looks much the
same: black lines on white paper. Move your hand over someone and they stretch
like jelly, play a small melody of their own, and slowly show the color they were
keeping underneath. Go around all 79 of them until the whole crowd is warm.

[https://xinl123.github.io/Color-Beneath-the-Surface/](https://xinl123.github.io/Color-Beneath-the-Surface/) 👈 Try it (sound on)

![A hand-drawn crowd, some of its people turned into colorful fluff](cover.jpg)

## Five materials

The crowd stays the same. What it is made of, and how it sounds, changes.

| Style | What you see | What you hear |
|---|---|---|
| **Grain** | Colored sand gathering into patterns | A clear kalimba, each note throwing up a little sand |
| **Collage** | Torn paper laid sheet over sheet | Small paper instruments, playing together |
| **Fluffy** | Wet fur, rubbed dry until it puffs up | Soft notes breathed through cotton |
| **Ink** | Ink spreading through water, with ripples | Plucked strings and falling drops |
| **Blue** | One color, from light to deep | Low, slow notes |

Each style keeps its own progress. The music lasts only while your hand is on
the crowd.

## How it works

- **One drawing.** Every line on screen is the original drawing. A spring grid
  bends it in WebGL2, so people squash and sway without being redrawn.
- **A map of people.** A second, hidden image says which pixels belong to whom, so
  each person moves, sounds and colors in as themselves.
- **Live sound.** All notes and textures are made in the browser with Web Audio.
  There are no audio files.
- **Laptop, tablet and phone.** A mouse or a finger both work.

## Run it locally

No install and no build step:

```bash
python3 -m http.server 8000        # http://localhost:8000
```

## Files

| File | Purpose |
|---|---|
| `crowd.js` | The drawing, the jelly movement, touch, color and progress |
| `voices.js` | The sound of each style |
| `people.js` | Who is who: temperament and melody |
| `buttons.js` | The five small material balls |
| `crowd.png`, `crowd-map.png` | The drawing, and the map of people |
| `styles/` | The five materials |
| `tools/` | Scripts that build the map and the materials |
