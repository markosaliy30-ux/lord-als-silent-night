# Lord Al's Silent Night

*A Christmas comedy of terrors.* A 3D comedy-horror game for the browser, built with [Three.js](https://threejs.org/) from a CDN. There is no build step and nothing to install.

You are **Lord Al**: regal, crowned and slightly ridiculous. It's Christmas Eve, and you're sitting in your dark bedchamber playing **Candy Cane Carnage** on the Royal Entertainment System. The game on the telly is a real 3D shooter: blast your way through a snowy, eerie Christmas market full of talking Christmas trees that *really* want a quick word.

But something is in the corridor. **The Mouse** has heard the telly. When it comes, turn the console off, sit perfectly still in the dark, and pray. And don't leave the telly off too long: something else lives inside it.

Play alone, or invite up to **3 friends** onto the royal sofa.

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
| **C** | Subtitles on / off (on by default) |
| **P** / **Esc** | Pause (in multiplayer the game keeps running) |

## Modes

- **Escape Mode** (Start Game): collect all **12 gingerbread men** (counter at the top left; golden beacons and a compass point the way), then run through the **EXIT gate** in the Exit Gate District.
- **Endless Mode**: escalating waves of trees. Your score is waves reached and trees felled. Gingerbread snacks restore patience. The mouse visits more often as the waves climb.

The trees don't bite. They **talk**. A tree that corners you drains your **Patience**. If it runs out, Lord Al is trapped in small talk forever. Shoot them first; they burst into needles, baubles and confetti.

The market is split into four connected zones: the **Main Square**, **Mulled Wine & Bakery Alley**, the **Frosty Courtyard** (frozen pond, ice sculptures) and the **Exit Gate District**. Trees follow you between zones through the gaps in the fences.

## Multiplayer (up to 4 players)

1. Open **Multiplayer** on the main menu and press **Host Game**. You get a 4-character room code; press **Copy** and send it to your friends.
2. Your friends open the same page, press **Multiplayer**, type the code and press **Join Game**.
3. The host picks **Start Escape** or **Start Endless**.

Everyone sits side by side on the velvet sofa wearing their own outfit, holding a controller, and plays in the same market. The telly is **shared**: whoever presses **F** kills the power for the whole room ("[Name] killed the power!"). A player who runs out of patience is **trapped** until a teammate shoots the trees talking at them. If everyone is trapped at once, you all lose.

It's peer to peer over WebRTC using [PeerJS](https://peerjs.com/) (loaded from unpkg only when you open the lobby). There is no game server: the host's browser runs the world and sends small updates about 15 times a second, and each player's own movement stays local and smooth. PeerJS's free public broker only introduces the browsers to each other. Some school or work networks block WebRTC; if so, the lobby says it couldn't connect and single player still works.

## Customize Lord Al

Choose a **name** (up to 16 characters), **robe colour**, **crown or hat** (Classic, Tall Gold, Frosted Silver, Santa-Crown, Crooked Plague Mask + Crown, Tiny Top Hat), **trim**, and **signet ring or accessory**, or start from one of 4 presets. A live 3D preview turns as you edit. Your look is saved in the browser and shows up on the sofa, on your first-person sleeves, on your character inside the TV, on name tags, and on your gravestone.

## The Mouse

The mouse gives fair warning. Learn the signs:

1. A distant, evil **Krampus-style laugh**.
2. **Heavy footsteps** and **scratching** in the corridor (3D audio, so headphones help).
3. The **corridor light clicks on**; light spills under the door.
4. A **tail** wiggles through the gap under the door.
5. The **telly picks up static**, flickers and wobbles, and Lord Al's **breathing and heartbeat** speed up.
6. The **door handle rattles violently**. You now have **1.5 to 2.2 seconds**.

Some laughs are **fake-outs** that come to nothing, and some visits are sudden **rushes** down the hall.

**To survive:** press **F** to switch the console off, then stay dark and silent. The mouse sniffs at the door, and if the room is dark it gives up. Wait for **[Heavy footsteps fade away...]** before you switch back on. Turn it on any earlier and it's an instant jumpscare.

**If it gets in:** a jumpscare and a splatter of mouse spit. Solo, you get a short stay in hospital. In multiplayer, the whole court ends up in a foggy graveyard. Everyone vomits, falls stiffly back into an open grave, and a gravestone rises carved with their name: *R.I.P. [Name] — Black Plague (Mouse Spit)*.

## The Skinwalker Tree

The telly doesn't like being ignored. It comes for you if either of these happens:

- The console stays **off for about 11 seconds** after the mouse has gone. You get two warnings: *[Something rustles inside the TV screen...]* and *[Distorted tree-bark cracking]*.
- You cut the power **more than 3 times when nothing is coming**. Frost and pine needles creep further over the screen after each false alarm.

A tall, twisted Christmas tree with glowing eyes climbs out of the TV and drags everyone on the sofa into the screen, one by one. Then you watch from inside the market: you're all goofy tree NPCs now, and brand-new players walk in and blast you into pine needles and confetti.

## Subtitles

Every important sound has a bracketed subtitle in a strip at the bottom of the screen, for example *[Corridor light clicks on]*, *[Scratching beneath the door]* and *[Door handle rattles violently]*. Subtitles are on by default. Press **C** or use Settings to turn them off.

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
- Lights are never added or removed at runtime (no shader recompiles). The market is about 3× larger than before but is still drawn as one merged mesh per material per zone. Its hundreds of perimeter pines are instanced, and fog limits the draw distance. Shaders are precompiled during loading.

Testing a local PeerJS broker instead of the public one: add `?peerHost=127.0.0.1&peerPort=9000&peerPath=/&peerSecure=0` to the URL.

## Files

```
index.html        page, menus/overlays, and a tiny loader (Three.js from the CDN, then the scripts below)
style.css         regal-gothic UI
js/util.js        helpers, geometry merging, settings + quality presets, event bus
js/textures.js    every texture, painted on <canvas> at runtime (wallpaper, velvet, faces, signs, frost…)
js/avatar.js      Lord Al looks (options, presets, saving) and the 3D Lord Al builder used everywhere
js/audio.js       procedural Web Audio: ambience, muffled TV carols, SFX, mouse cues, voices, hospital
js/market.js      the game on the telly: 4-zone Christmas market, Candy Cane Shooter, talking trees, HUD, network sync
js/room.js        the bedchamber, the shared velvet sofa, the CRT (WebGLRenderTarget + CRT shader), door & corridor
js/hands.js       first-person hands + jewelled controller (sticks, buttons, trigger, power-button reach)
js/mouse.js       the Mouse: escalating cues, fake-outs and rushes, hide-in-the-dark logic, the door burst
js/skinwalker.js  the Skinwalker Christmas Tree that climbs out of the TV
js/hospital.js    the solo Black Plague cutscene
js/cutscenes.js   the multiplayer graveyard ending and the turned-into-trees ending
js/net.js         PeerJS rooms: host / join, roster, heartbeat, clean disconnects
js/customizer.js  the Customize Lord Al panel with its live 3D preview
js/main.js        state machine, input, cameras, UI, multiplayer glue, render loop
```

The music is *Carol of the Bells* and *Jingle Bells*, both public domain, rearranged in a minor key and played by a tiny synthesiser inside the telly.
