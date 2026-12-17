# Lord Al's Silent Night

*A Christmas comedy of terrors.* A 3D comedy-horror game for the browser, built with [Three.js](https://threejs.org/) from a CDN. There is no build step and nothing to install.

You are **Lord Al**: regal, crowned and slightly ridiculous. It's Christmas Eve, and you're sitting in your dark bedchamber playing **Candy Cane Carnage** on the Royal Entertainment System. The game on the telly is a real 3D shooter: blast your way through a snowy, eerie Christmas market full of talking Christmas trees that *really* want a quick word.

But something is in the corridor. **The Mouse** has heard the telly. When it comes, turn the console off, sit perfectly still in the dark, and pray.

---

## Play it

**On GitHub Pages**

1. Push this folder to a GitHub repository. The files must sit at the root of the repo, or in `/docs`.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to *Deploy from a branch*. Pick your branch and the `/ (root)` folder, then **Save**.
4. After a minute the game is live at `https://<you>.github.io/<repo>/`.

**Locally**

Open `index.html` directly in Chrome, Edge or Firefox. Everything is plain `<script>` files, so `file://` works. Or serve the folder:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000.

You need an internet connection the first time, because Three.js loads from jsDelivr (with unpkg as a fallback). Everything else is generated in code: models, textures, music, sound effects and UI. There are no image or audio files.

---

## Controls

| Key | Action |
| --- | --- |
| **W A S D** / **Arrow keys** | Walk around the market (Lord Al's thumbs push the sticks) |
| **Mouse** | Aim (pointer lock) |
| **Left click** | Fire the Candy Cane Shooter (his finger pulls R2) |
| **E** / **Space** | Collect gingerbread / interact |
| **R** | Reload |
| **Shift** | Hurry |
| **Mouse wheel** | Lean towards / away from the telly (zoom) |
| **Right click (hold)** / **Q** / **Tab** | Lean back and look at the console and the door. Mouse look works while leaning back. |
| **F** | Reach over and press the console's power button. Off = CRT power-down, the room goes pitch black and silent. Press again to boot back up. |
| **P** / **Esc** | Pause |

## Modes

- **Escape Mode** (Start Game): collect all **8 gingerbread men** (counter at the top left), then run through the **EXIT gate** at the north end of the market.
- **Endless Mode**: escalating waves of trees. Your score is waves reached and trees felled. Gingerbread snacks restore patience. The mouse visits more often as the waves climb.

The trees don't bite. They **talk**. A tree that corners you drains your **Patience**. If it runs out, Lord Al is trapped in small talk forever. Shoot them first; they burst into needles, baubles and confetti.

## The Mouse

The mouse gives fair warning. Learn the signs:

1. A distant, evil **Krampus-style laugh**.
2. **Heavy footsteps** and **scratching** in the corridor (3D audio, so headphones help).
3. The **corridor light clicks on**; light spills under the door.
4. A **tail** wiggles through the gap under the door.
5. The **telly picks up static**, flickers and wobbles, and Lord Al's **breathing and heartbeat** speed up.
6. The **door handle jiggles**.

**To survive:** press **F** to switch the console off, then stay dark and silent. The mouse sniffs at the door, and if the room is dark it loses interest and leaves. Switch the TV back on while it's still listening and it will come in.

**If it gets in:** a jumpscare, a splatter of mouse spit, and a short stay in hospital. The cause of death is **Black Plague (Mouse Spit)**.

## Settings & performance

The game is tuned to run smoothly on integrated graphics (e.g. a Ryzen 5 7000-series Chromebook).

- **Low / Medium / High** graphics, on the main menu and in Settings:

  | Setting | Low | Medium | High |
  | --- | --- | --- | --- |
  | Render scale | 1.0× | 1.25× | 1.5× (cap) |
  | TV render target | 448×336 | 576×432 | 768×576 |
  | Spotlight shadow | none | 512 px | 1024 px + MSAA |
  | Snow, dust and trees | fewest | more | most |

- **Auto-tune:** until you pick a level yourself, the game measures your frame rate on the menu and steps down a level if it's below ~38 fps.
- Settings also cover volume, mouse sensitivity, subtitles (every sound cue is captioned), an FPS counter, and optional speech-synthesis voices for the trees.
- Lights are never added or removed at runtime (no shader recompiles). The market uses merged geometry and instancing, and shaders are precompiled during loading.

## Files

```
index.html        page, menus/overlays, and a tiny loader (Three.js from the CDN, then the scripts below)
style.css         regal-gothic UI
js/util.js        helpers, geometry merging, settings + quality presets, event bus
js/textures.js    every texture, painted on <canvas> at runtime (wallpaper, velvet, faces, signs…)
js/audio.js       procedural Web Audio: ambience, muffled TV carols, SFX, mouse cues, voices, hospital
js/market.js      the game on the telly: Christmas market, Candy Cane Shooter, talking trees, HUD
js/room.js        Lord Al's bedchamber, the CRT (WebGLRenderTarget + CRT shader), door & corridor
js/hands.js       first-person hands + jewelled controller (sticks, buttons, trigger, power-button reach)
js/mouse.js       the Mouse: escalating cues, hide-in-the-dark logic, the door burst
js/hospital.js    the Black Plague cutscene
js/main.js        state machine, input, cameras, UI, render loop
```

The music is *Carol of the Bells* and *Jingle Bells*, both public domain, rearranged in a minor key and played by a tiny synthesiser inside the telly.
