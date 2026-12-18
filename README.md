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

## Clone Wars: School Escape (Piggy-style hunt)

A second, separate game: an asymmetrical hunt in a pitch-dark school. **1 Killer vs up to 3 Survivors.**

- **Solo:** main menu → **Clone Wars**. You are a Survivor against an AI Killer.
- **With friends:** **Multiplayer → Host Game**, set **Mode** to **Clone Wars**, then pick the Killer: a random player, a named player, or the **AI Bot** (then everyone survives together). Each player picks a Survivor skin (**Janitor Hurreye** or their own **Lord Al**) and a Killer skin (**Clone Evan**, **Krampus Mouse** or the **Skinwalker Tree**) in the lobby.

**How a round goes**

1. **Intro cutscene:** the Survivors stand together on the night-time plaza outside the school, under the green **Welcome to Highlands** sign. The camera pans across them. One of them pulls out a phone, it pings, and the camera zooms onto the alert: *"⚠️ EMERGENCY ALERT: IT'S IN THE SCHOOL. GET THE KEYS AND ESCAPE THROUGH THE EXIT."* Their friends react, and through the glass doors every light inside the school flickers and dies. Then they are inside, in the Main Hall. The host can skip it with **Space**.
2. **Preparation (15 s):** the Survivors scatter, switch on their torches, grab items and set trip wires. The Killer waits outside with a countdown.
3. **The hunt:** *[CLONE EVAN HAS ARRIVED...]*. The round lasts **5 minutes**.

**Escaping:** the **Yellow Key** opens a locked room (the Medical Room, Science 3 or Woodwork 2) that holds the **Blue Keycard**. A **Crowbar** prises the boards off the **Office**, the Blue Keycard unlocks it, and the **Master EXIT Key** inside opens the **EXIT**. Items are placed at random each round. You can carry 2. When anyone gets out, every Survivor wins.

**Getting caught:** the Killer lunges and bites your head off. Your headless body stays where you fell for your friends to find. You then spectate the others. If everyone is caught or time runs out, the Killer gets a victory laugh in the Main Hall.

| Key | Survivor | Killer |
| --- | --- | --- |
| **WASD** / mouse | move / look | move / look |
| **Shift** | sprint (about 8.5 s of stamina) | sprint (faster, about 5.5 s of stamina) |
| **F** / **L** | torch on/off | — |
| **E** | pick up, unlock, open or close the Dance Room curtains, **crawl through a vent** | curtains, vents (slowly) |
| **Q** / right-click | **Zebra Trip Wire** (30 s cooldown). When the Killer hits it, the wire snaps, the Killer is stunned for 5 s and a zebra bray rings across the whole map | **Scream** (30 s cooldown): *everyone* glows red through walls for 2 s |
| **Click** | — | grab |
| **Space** | host: skip intro; spectating: next player | — |

**The map** follows the hand-drawn floor plan, at full school scale. It is built from a 2D tile grid in `js/school-map.js`: 1 tile = 5 m × 5 m, walls 0.4 m thick. A 5 m wide spine corridor runs about 145 m north to south:

- **North T-junction:** the Sixth Form Corridor (west: Seating Area and 3 rooms) and the Science Corridor (east: 6 labs, 3 on each side).
- **Middle cross-junction:** the Maths Corridor (west: duo-desk rooms on both sides and the Medical Room) and the Woodwork Corridor (east: Computer Room and 4 workshops).
- **The glass corridor** (the spine between those two junctions): the east side is floor-to-ceiling glass onto the dark grounds, with benches inside. The west side has huge windows looking 10 m down into the dark **Sports Hall**; your torch picks out the court lines below. The Sports Hall is to look at only.
- **Maths Corridor, south side:** the **Office** sits between Maths 4 and Maths 5. Its boarded door opens off the corridor, and its glass **EXIT** doors open south onto the entrance plaza. Maths 4 and Maths 5 have windows onto the plaza too.
- **South-east:** the **Food Court**, the **Main Hall** and the **Dance Room**. The Food Court and the Main Hall are filled with rows of long canteen tables with attached benches. The Main Hall and the Dance Room are joined by a 14 m opening with pull-back curtains (**E**).
- **Far south:** the Drama Corridor and 2 Drama rooms.

Every room can be entered. Corridors and classrooms are 4 m high, the Food Court 6 m, the Drama rooms and the Dance Room 8 m (with lighting rigs and dark upper walls), and the **Main Hall** 22 m, with steel roof trusses and hanging lamps. Walls are solid boxes with rubber skirting and door frames, and every window is solid glass you can't walk through.

**Vents:** the dead-end classrooms (one door) have a metal grate low on the far wall. Press **E** at it to crawl through (about 1.4 s) and come out of a grate in a nearby corridor, and the other way round. The Killer can use them too if a player is the Killer, but crawls much more slowly (about 3.2 s); the AI Clone Evan runs round instead. None of them lead into the locked key rooms, so the key chain can't be skipped.

**Outside:** the front of the school is modelled on the entrance: two storeys of dark windows on the outside (the inside is one floor), brown timber cladding between the floors, a sloping green metal roof with skylights and vents, and a peaked glass canopy on tall angled steel columns over the glass doors. The plaza has grey paving, young trees in square guards, hedges and wooden picnic tables, under a dark night sky. Floors are flecked grey carpet, varnished floorboards (Main Hall and Dance Room) or quilted black padding (Food Court). The white plaster walls carry *Determination*, *Respect*, *Equality* and *Aspiration* posters. There are no lockers: hide behind classroom walls, desks, canteen tables and the Dance Room curtains.

The school is properly dark. There is only a faint ambient light, so Survivors need their torch (**F** / **L**). Friends' torch beams show as dusty cones. The torch-less Killer sees in a dim red. The EXIT sign gives off a faint, flickering red glow.

**School graphics: High / Balanced** is in the Clone Wars lobby, in Settings and on the pause menu. Balanced lowers the render scale and the fog distance, and draws friends' torches as cheap beam cones instead of real lights.

**Playing on a phone or tablet.** Clone Wars has full touch controls, so friends can join from their phones (hold the phone sideways):

- **Left thumb:** a floating joystick. Put your thumb down anywhere on the left side and push; a light push walks slowly.
- **Right thumb:** drag anywhere on the right side to look around.
- **Buttons** (bottom-right, in a thumb arc): **USE** (glows when there's a key, door, boards, curtain or vent to use), **SPRINT** (hold, or tap to toggle), **TORCH** for Survivors or **GRAB** for the Killer, and **ABILITY** (Zebra Trip Wire or Scream, with the 30 s cooldown drawn as a ring).
- **II** (top-right) pauses. When you've been caught, **◀ ▶** switch who you watch. The host gets a **Skip intro** button.
- Each finger is tracked separately, so you can walk, look and press a button at the same time.
- The first tap of a round goes full screen where the browser allows it (Android; iPhone Safari keeps its bars). In portrait you get a "Rotate your phone to landscape" prompt.
- **Controls: Auto / Touch / Keyboard** is in the Clone Wars lobby, the pause menu and Settings. **Auto** uses touch on phones and tablets and switches live: touch the screen and the touch controls appear, press WASD and you're back on keyboard and mouse. That way a touchscreen laptop or Chromebook still gets pointer lock. Settings also has **Touch look speed** and **Touch sprint button: Hold / Tap to toggle**.
- Phones and tablets start on the **Balanced** school graphics.

The classic sofa modes are still keyboard and mouse only.

**Clone Evan** (the default Killer) is lanky and hunched, with arms that hang past his knees. He wears a forest-green crewneck and has short dark curly hair, a wide stare and a huge toothy grin. His jaw is hinged, so it gapes open for the bite. **Janitor Hurreye** (the default Survivor) wears a dark navy zip-up jumpsuit with buttoned chest pockets, a grey name patch and a white T-shirt collar, and carries a broom across his back. Both are sculpted from capsules, tapered limbs and rounded joints with painted canvas textures. No photos are used.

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
js/school-map.js  Clone Wars: the school (ASCII tile-grid floor plan, solid box walls, textures, instanced furniture, doors, collision, A* nav grid)
js/school-chars.js Clone Wars: Clone Evan, Janitor Hurreye and the other skins, animations, phone, headless corpses, view-models
js/school.js      Clone Wars: rounds, roles, items, abilities, AI killer, cutscenes, HUD, host-authoritative sync
js/touch.js       Clone Wars touch controls: joystick, drag-to-look, action buttons, rotate prompt
js/main.js        state machine, input, cameras, UI, multiplayer glue, render loop
```

The music is *Carol of the Bells* and *Jingle Bells*, both public domain, rearranged in a minor key and played by a tiny synthesiser inside the telly.
