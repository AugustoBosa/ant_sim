# Ant Sim: technical documentation
[![en](https://img.shields.io/badge/lang-en-red.svg)](TECHNICAL.md) [![pt-br](https://img.shields.io/badge/lang-pt--br-green.svg)](TECHNICAL.pt-br.md)

[Back to README](../README.md)

Ant colony simulation in the browser. Ants forage with no map: they follow and lay pheromone trails, and routes to the food emerge. An ant carrying food follows only the home pheromone (and vice versa), turns back when the trail gets weaker ahead, and explores when there is no trail. The home pheromone always has priority; only when a loaded ant smells none (or has been walking over 100 ticks, stuck or going in circles) does it fall back on the nest vector, like real ants (path integration), until it finds a trail again. That vector drifts the longer it walks. Up to four colonies (blue, orange, teal, ochre) can compete for the same food, grow with what they bring home, starve and fight. The original interface is in Brazilian Portuguese, with English, Spanish, French, German and Italian translations.

> **Note:** the translations were made by AI and have not been reviewed by native speakers.

**Open:** https://augustobosa.github.io/ant_sim/

## What you can do

- **Pages:** a homepage with a live map and how it works, the simulator at `sim.html`, and a guide (`guia.html`) that fills the screen: a side menu with one tab per topic (usage, tutorials that open the simulator preset by URL, FAQ), a live mini-simulation or animated diagram in each tab. The language picker (pt, en, es, fr, de, it) is always in view and translates the whole site. 

- **On a phone:** the map stays on screen while the settings scroll below it (or beside it, in landscape), so you see the effect of each slider. Two tabs split the settings: Map and brush, and Behavior.
- **Accessibility:** a menu next to the language turns on color blind mode (colors measured for normal vision, protanopia, deuteranopia and tritanopia), more contrast and less motion; the last two follow the system until you choose. The map works without a mouse (arrows, Enter, Shift with arrows), and screen readers get a summary and the result of each action.
- **Watch and paint:** the simulation is drawn like an orienteering map. Draw food, walls or erase them with the brush; change speed and number of ants per colony. A dashed purple line shows the course from each nest to the nearest food, and the routes the ants actually built are highlighted. The legend next to the map turns the courses on or off and shows their numbers (straight distance, route length, pheromone strength), and picks which pheromones are drawn: all, food only, home only or none. The simulation starts at half speed (0.25× to 10×).
- **Map only and sharing:** corner buttons fold each side column, F goes full screen and the space bar pauses. **Copy link** copies a URL with the map and general settings (not the hand-made drawing or per-colony settings). What you paint survives Restart until you press **Clear drawing**.
- **Follow one ant:** the magnifier (L) shows a close-up of the ant you click, its three sensors and what each one reads, and the branch of the decision it will take on the next tick. **+1 tick** steps through the simulation. The panel calls the same function that moves the ants, so it never disagrees with them.
- **Tune behavior:** pheromone persistence, deposit decay (how fast an ant's mark weakens as its trip gets longer), sensor angle and distance, turn strength, noise, aggression and homing error (how fast a loaded ant's sense of the nest direction drifts); with two or more colonies, each has its own values. Each slider has a (?) popup with an animated diagram and two real mini-simulations, low vs high value.
- **Walls:** ants cannot cross walls or smell through them: the sensor range stops at the first wall. An ant that hits a wall follows it until it gets around.
- **Terrain and weather:** paint mud, which makes ants three times slower; they don't sense it, yet the trail settles on the faster dry route. Three more grounds: sand (scent fades faster), tall grass (sensors reach half as far) and thorns (0.2% chance of dying per tick). Optional: food that regrows where it was placed, and rain every 1,500 ticks that washes trails away, drawn as falling drops with a countdown above the map. Preset keys `renasce=1` and `chuva=1`.
- **Hills and 3D model:** the **Hill** brush raises the terrain: ants climb at a half or a third of their speed and run downhill, so trails settle on low passes. The **Valley** brush does the opposite: it lowers hills and digs below ground level, a little deeper with each stroke. The flat map shows contour lines. The **3D** button (key 3) opens a scale model you can rotate, zoom and pan, with ants, walls, food, fights and rain; it is plain WebGL2, with no library. Painting stays in 2D.
- **Move a nest:** drag any nest on the map to a new spot (it refuses to touch another nest). Food and walls it passes over come back. The colony's home pheromone resets, since it pointed at the old place. The new spot survives Restart, and a link can set it with `n0x=30&n0y=40` (nests 0 to 3).
- **Two to four colonies:** each one starts with a different behavior profile (Disciplined, Sniffer, Cautious, Stubborn). Click a colony to open its card, pick another profile or tune only its sliders. **Compare colonies** opens a dialog with the profile, settings and results of the colonies you pick, side by side, plus a chart of the food each one delivered over time. The score shows what each one collected and the tick of its first delivery, so you can see which behavior solves a maze first or brings more food.
- **Ready-made maps:** 27 maps in the simulator's Map menu, each with a line on what to watch. One colony: `ponte`, `labirinto`, `labirinto-dificil`, `labirinto-gigante`, `labirinto-circular`, `caverna`, `formigueiro`, `espiral`, `beco`, `pilares`, `salas`, `perto-longe`, `atalho`, `travessia`, `areia`, `mato`, `espinhos`, `serra`. Two to four colonies: `corrida`, `corrida-labirinto`, `arena`, `duelo-labirinto`, `rio`, `fortaleza`, `pantano`, `morro`, `quadrantes`. Open one by URL with `sim.html?mapa=ponte`; other URL keys (`turn`, `noise`...) apply on top, except the number of colonies, which comes from the map. The large one-colony mazes also set a longer-lasting trail; with the default values it evaporates before it settles.
- **Growth:** delivered food becomes new ants; with no food the colony's reserve runs out and ants die (a colony can go extinct).
- **Dead ants become food:** an ant that dies in combat, of hunger or on thorns becomes a portion of food where it fell, on top of any it carried, and any colony can collect it. Inside a nest the body disappears. Averaged over 5 runs and 5,000 ticks, more ants survived on all four combat maps (`rio`: 836 versus 290).
- **Soldiers (optional):** each combat death raises the colony's alarm, and up to 30% of its ants become soldiers as they pass through the nest: they carry no food, patrol within 40 cells and attack with twice the aggression. In our 5 test runs about twice as many ants survived on the `rio` map with the same food delivered, but `arena` got worse on both counts. Needs two or more colonies and aggression above 0. Preset key `soldados=1`.
- **Ant collision (optional):** two ants never share a cell outside a 10-cell radius around the nest (so the entrance never becomes a wall); ants carrying food have priority, as observed in leaf-cutting ants ([Dussutour et al. 2009](https://journals.biologists.com/jeb/article/212/4/499/18946/Priority-rules-govern-the-organization-of-traffic)): an empty nestmate steps aside or, with no room, swaps places. The others sidestep without changing course, or wait. Ants carrying food for over 200 ticks (lost) stop laying food trail, so the others don't chase them. Preset key `colisao=1`.
- **Use GPU (optional):** the button in the simulator moves the whole simulation to the graphics card (WebGPU), for up to 1 million ants in total instead of 5,000 per colony. Everything else works the same: maps, brushes, soldiers, collision, magnifier, 3D model (which draws a sample of up to 20,000 ants), routes and comparison. Results are close to normal mode, not equal; with collision on, colonies deliver less there (75% to 93% in our tests). Preset key `gpu=1`.
- **Automatic number of ants:** with **Auto** on (the default), the simulator tests the device and starts with a number it can handle: the map's suggested number in normal mode, up to 100,000 in total with the GPU. If it gets heavy later, it goes on with fewer. Moving the ants slider turns Auto off, and a note says when the number may be too much for the device.
- **Combat:** enemy ants next to each other fight with each colony's aggression. The loser dies and drops its food, which is never lost. A red ring marks each death on the map; a button hides or shows it.

Light and dark (night map) themes: follows the system, with a toggle that is remembered.

Every restart plays out differently: the result depends on chance.

## Run locally

Requires Rust (with the `wasm32-unknown-unknown` target), [wasm-pack](https://wasm-bindgen.github.io/wasm-pack/), Node and Python.

```bash
wasm-pack build sim --target web --out-dir ../web/pkg
python -m http.server 8000 -d web      # open http://localhost:8000
cargo test --manifest-path sim/Cargo.toml
node --test tests-web/*.test.mjs       # needs web/pkg
```

## Deploy

Every push to `main` checks formatting and clippy, runs the Rust and JS tests, builds the WASM and publishes `web/` to GitHub Pages (`.github/workflows/pages.yml`).

Stack: Rust compiled to WebAssembly (`wasm-bindgen`), plain JavaScript, canvas, no framework and no server.

## Project status

Finished on December 25, 2026. The site stays online. Ideas for the future, with no schedule:

- Test on real phones (so far, only emulated screens).
- Bring GPU mode collisions closer to normal mode (colonies currently deliver 75% to 93% there).
- Review of the translations by native speakers.

## License

[MIT](../LICENSE)
