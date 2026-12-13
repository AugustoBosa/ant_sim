# Ant Sim: ant colony simulator online
[![en](https://img.shields.io/badge/lang-en-red.svg)](README.md) [![pt-br](https://img.shields.io/badge/lang-pt--br-green.svg)](README.pt-br.md)

Ant colony simulation in the browser. Ants forage with no map: they follow and lay pheromone trails, and routes to the food emerge. An ant carrying food follows only the home pheromone (and vice versa), turns back when the trail gets weaker ahead, and explores when there is no trail. Like real ants, a loaded ant also knows roughly which way the nest is (path integration) and leans toward it, unless a wall is in the way. That sense of direction drifts the longer it walks, so the home trail still matters: it corrects the drift and guides ants around walls. Up to four colonies (blue, orange, teal, ochre) can compete for the same food, grow with what they bring home, starve and fight. Interface in Brazilian Portuguese; the guide is also in English, Spanish, French, German and Italian.

**Open:** https://augustobosa.github.io/ant_sim/

## What you can do

- **Pages:** a homepage with a live map and how it works, the simulator at `sim.html`, and a guide (`guia.html`) that fills the screen: a side menu with one tab per topic (usage, tutorials that open the simulator preset by URL, FAQ), a live mini-simulation or animated diagram in each tab, and a language picker (pt, en, es, fr, de, it). `gpu.html` is an optional WebGPU lab for 100k to 1M ants (up to four colonies, sliders per colony, draggable nests; no combat or growth); it is not deterministic, and the CPU simulator stays the official mode.

- **Watch and paint:** the simulation is drawn like an orienteering map. Draw food, walls or erase them with the brush; change speed, seed and number of ants per colony. A purple overprint marks each nest (start triangle), each food cluster (numbered control circle) and the course from nest to the nearest food; the course is a dashed straight line, and the routes the ants actually built are highlighted. The legend next to the map switches each layer on or off and shows its numbers: food collected, ants and ants carrying per nest; food left and distance per cluster; straight distance, route length and pheromone strength per course.
- **Tune behavior:** pheromone persistence, sensor angle and distance, turn strength, noise, aggression and homing error (how fast a loaded ant's sense of the nest direction drifts), for both colonies or for blue and orange separately. Each slider has a (?) popup with an animated diagram and two real mini-simulations, low vs high value.
- **Move a nest:** drag any nest on the map to a new spot (it refuses to touch another nest). The colony's home pheromone resets, since it pointed at the old place. The new spot survives Restart, and a link can set it with `n0x=30&n0y=40` (nests 0 to 3).
- **Two colonies:** nests on the left and right, competing for the same food. The score shows what each one collected.
- **Growth:** delivered food becomes new ants; with no food the colony's reserve runs out and ants die (a colony can go extinct).
- **Combat:** enemy ants next to each other fight with each colony's aggression. The loser dies and drops its food, which is never lost.
- **Experiment** (its own tab): compare configuration A and B over many seeds, each alone on the map or both in a duel on the same map. Collection curves with mean and range, time to half the food, wins per seed and final ant counts. Runs in a Web Worker, on the map you painted but with the food intact.

Light and dark (night map) themes: follows the system, with a toggle that is remembered.

The simulation is deterministic: the same seed and settings give the same result.

## Run locally

Requires Rust (with the `wasm32-unknown-unknown` target), [wasm-pack](https://rustwasm.github.io/wasm-pack/), Node and Python.

```bash
wasm-pack build sim --target web --out-dir ../web/pkg
python -m http.server 8000 -d web      # open http://localhost:8000
cargo test --manifest-path sim/Cargo.toml
node --test tests-web/*.test.mjs       # needs web/pkg
```

## Deploy

Every push to `main` runs the Rust and JS tests, builds the WASM and publishes `web/` to GitHub Pages (`.github/workflows/pages.yml`).

Stack: Rust compiled to WebAssembly (`wasm-bindgen`), plain JavaScript, canvas, no framework and no server.
