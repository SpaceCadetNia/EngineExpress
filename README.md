# EngineExpress

EngineExpress generates railway landscapes from algorithms, scene specifications and deterministic
seeds. The same inputs reproduce the same landforms, planting and seasonal state. Geometry,
materials and scene data are generated from code rather than downloaded models or textures.

The artistic goal is coherence across scales: broad landforms and quiet tonal fields in the
distance, tree groups and shadows in the midground, and selective overlapping detail nearby.

## How the landscape is built

1. **Landforms.** Broad height fields establish hills and ridges. Valley and basin shapers
   organize the landscape before smaller relief is added. Railway corridors cut or fill the
   ground around their routes.
2. **Terrain guidance.** An invisible survey describes elevation, slope, contours, procedural
   geological bands, drainage and catchments. Depressions can collect water up to their spill
   levels. This is a procedural model rather than a reconstruction of a real surveyed region.
3. **Water and land use.** Known rivers, lakes, basins and drainage inform a groundwater/moisture
   field. A seeded land-use plan defines pasture parcels, hay fields, rough ground, woodland
   and boundaries. Shared fields guide ground color and feature placement.
4. **Trees and understory.** Placement rules consider moisture, slope, woodland edges, existing
   canopy and clearances around tracks and water. Species, heights, shrubs and saplings vary.
   Nearby trees use finer leaf geometry; distant trees use simpler crowns.
5. **Grass.** A quiet ground color field supports fine blades and broader arching tufts. Tufts
   vary in direction, with darker bases and upper faces and lighter undersides. Overlap creates
   depth and local contrast. Individual blades merge into the terrain color farther away,
   leaving trees and shadows to provide midground complexity.
6. **Infrastructure.** Tracks and utility lines follow procedural paths. Rails, sleepers,
   poles and wires are generated along those paths, with orientation derived from the route.
   Fences follow the land-use survey, and planting respects infrastructure clearances.
7. **Seasons.** Four seasonal keys drive ground colors, foliage, flowers and snow. Sun position,
   lighting and atmospheric conditions change with the year. The year length is configurable
   in the scene specification.
8. **Accumulated snow.** Seeded, overlapping rounded deposits merge into a blanket above the
   original soil. Depth, drift spacing, slope retention, water exclusions and rail clearances
   constrain its shape. A faint coating develops into patches, then continuous cover; ground
   tint and geometry share the same coverage field. Terrain-aligned subdivisions prevent
   shallow overlap. Vegetation stays rooted in the soil, so snow buries its lower parts.
   Upper branches receive snow while trunks and undersides retain darker bark. The process
   reverses during melting. This is seasonal procedural accumulation, not yet a weather-history
   or snowfall-particle simulation.
9. **Rendering and performance.** The browser requests hardware WebGPU. Software rendering is
   available for verification. Camera visibility, shadow-volume visibility, distance detail
   and seasonal absence reduce rendering work. Pausing stops recurring simulation and rendering
   after the current frame finishes; camera input requests a redraw.

## Requirements and dependencies

The engine's runtime libraries are the repository's own `@ee/*` packages: math, random numbers,
noise, fields, meshes, materials, terrain, vegetation, railways, motion, atmosphere, scenes
and rendering. There are no external npm runtime dependencies. Reference photographs are
development aids and are not needed by the shared site.

| Component | Requirement | Needed for |
| --- | --- | --- |
| Browser | WebGPU, JavaScript modules, module workers and Canvas 2D; graphics acceleration enabled | Viewing the scene and maps |
| Hosting | HTTPS static hosting, such as GitHub Pages; localhost also works during development | Loading browser modules and using WebGPU |
| Node.js | 22.18 or newer; the Pages workflow pins Node 26.14.0 | Local tools, tests and static builds; visitors do not need it |
| npm | Supplied with Node.js | Running npm scripts and installing optional development tools |
| TypeScript | 5.9.3 in the lockfile | Optional `npm run typecheck` |
| `@types/node` | 22.20.7 in the lockfile | Optional Node/TypeScript type checking |
| Playwright / `playwright-core` | 1.65.2 in the lockfile | Optional automated browser rendering and screenshot verification |
| Chromium headless shell | Downloaded by `npm run render:setup` | Optional headless renders; includes the SwiftShader CPU verification path |
| Bash, curl, lsof and standard Unix utilities | Local system tools | The optional `launch.sh` convenience launcher |
| GitHub Actions / GitHub Pages | Included workflow and repository Pages configuration | Optional publishing; another HTTPS static host can serve the same build |

The versions above are checked-in lockfile resolutions, not a requirement to install these
tools to view the demo. The runtime, static build and built-in checks use local packages and
Node's built-in tools. Install the development dependencies when you need type checking or
automated screenshots:

```sh
npm ci
node ee.mjs link
npm run typecheck
npm run render:setup   # only when using automated browser renders
```

Normal browser viewing uses the GPU. CPU-backed SwiftShader is a slower verification option,
not a requirement for visitors. Third-party development tools retain their own licenses.

## Browser demo and GitHub sharing

The pastoral landscape can run as a static site: visitors open an HTTPS link in a
WebGPU-capable browser. They do not need Node, dependencies, or a local application server.
The scene is still generated in their browser, so allow the loading bar to finish.

The included workflow publishes to **https://SpaceCadetNia.github.io/EngineExpress/** after
this repository is pushed and GitHub Pages is enabled:

1. Open repository **Settings → Pages → Build and deployment**.
2. Set **Source** to **GitHub Actions**.
3. Push to `main`, or run **Publish pastoral demo** from the Actions tab.

The page opens pastoral-dale automatically. Space pauses/resumes; drag orbits; the mouse
wheel zooms; F follows the train; R restarts. Season links can add `?season=0` for winter
or `?season=0.5` for summer. Paused views return to idle after a camera redraw.

To build the same static files yourself with Node 26:

```sh
npm run build:pages
```

Upload **only `out/pages/`** to an HTTPS static host. This build supports repository subpaths,
includes its license, and excludes references, test results, dependencies and local files.
It uses browser modules and workers; opening the files directly with `file://`
is not the supported viewing path.

To refresh a separate source checkout:

```sh
node scripts/mirror-source.mjs /path/to/EngineExpress --dry-run
node scripts/mirror-source.mjs /path/to/EngineExpress
node scripts/mirror-source.mjs /path/to/EngineExpress --check
```

The source mirror preserves the destination's `.git` directory, copies source and documentation,
and excludes `reference/`, `node_modules/`, caches, generated output, scratch files and local
`.env` files. It does not delete unrelated destination files. For a first share, use an empty
checkout. Building and mirroring do not commit, push, or enable GitHub Pages.

## License

Original EngineExpress code, documentation, scene recipes and generated procedural assets
are provided under the [MIT License](LICENSE). Third-party dependencies retain their own
licenses. Local reference materials are not included in the shared source or static site.

Algorithmic world building. Libraries that generate terrain, atmosphere, water, vegetation, structures
and sound from code and small text recipes, with no image, model or audio files. A thin scene layer
assembles them, and backends draw them: the browser first, native macOS and visionOS by design.

Built to be extended by many agents, from any vendor, local or cloud, through stable contracts and a
file-based task and review protocol.

- **Start here:** [AGENTS.md](AGENTS.md), the rules and commands
- **Design:** [ARCHITECTURE.md](ARCHITECTURE.md), the layers, contracts, asset tiers and protocol
- **Open work:** `tasks/`, or run `node ee.mjs tasks`

```sh
./launch.sh                 # open the goalpost scene in the browser (Ctrl-C to stop)
./launch.sh scene scenes/pm1225-run.scene.json   # Pere Marquette 1225 running ([space] pause, [F] follow)
./launch.sh seasons                              # 1225 rolling through a time-lapse year: frost, bluebells, summer, autumn
./launch.sh asset recipe.pere-marquette-1225
./launch.sh verify          # checks, tests and conformance
./launch.sh help
```

Requires Node 22.18+ and, to view, a browser with WebGPU. No install step.

Explore the procedural pastoral landscape:

```sh
./launch.sh scene scenes/pastoral-dale.scene.json
```

`surface.pastoral` and the scene's `landUse` share a seed. The plan surveys gently bent
180 × 240 metre parcels, keeps the valley farmable, and gradually roughens the shoulders;
slope can override farming suitability. Parcel identity controls seasonal pasture and hay
colors. Woodland and edge scatter use this same plan, and optional fences follow its survey
lines, leave gate openings, and stop before paths and water. The landscape stays deterministic.
Use `habitat: "woodland"`, `"edge"`, or `"pasture"` on scatter with a `landUse` plan.
This is an initial land-use model: parcels have a regular survey rhythm, not a drainage or
historical ownership simulation. `surface.seasonal` remains available unchanged.

The telegraph generator is now version 2: crossarms face across the wire route. Scenes that
use it should request `range: "^2"`.

For visual verification without a physical GPU, install the optional tooling once:

```sh
npm install
node ee.mjs link
npm run render:setup
```

Then capture the same scene across scale, season and train position:

```sh
node ee.mjs render-suite --scene scenes/pastoral-dale.scene.json --adapter software --size 1280x800 --name pastoral
```

This runs Chromium with CPU-backed SwiftShader through ANGLE. Seven paused shots include CPU topographic and groundwater surveys and cover
trackside, wide valley and overview views, all four seasons, and several route positions.
PNGs, per-shot metrics and `pastoral-suite.json` go to `out/renders/`. Every capture rejects
black or uniform frames, records pixel statistics, and surfaces device/validation errors.
A successful suite verifies nonempty image output, not artistic quality; inspect the PNGs
against `rubrics/pastoral-landscape.md`. For one shot, use `ee render` with `--view wide` or
`--view overview`. `--adapter auto` retries with software if hardware fails. CPU unit tests
and conformance remain available through `node ee.mjs verify` without a browser install.

The pastoral scene now enables `landUse.guidance`. A 128 × 128 CPU survey derives slope,
contour tangents, downhill directions, accumulated drainage, and basin escape levels from
the natural terrain before railway cuttings. Woodland favors contour shelves and drainage
corridors; exposed contacts tint steeper banks; grazing fences can follow contour shelves.
Closed depressions produce clipped water surfaces at their spill levels and exclude planting.
The registered ground surface remains unchanged; guidance is an optional scene treatment.

Press **M** in the browser to open the topographic view, or capture it directly:

```sh
node ee.mjs render --scene scenes/pastoral-dale.scene.json --view topo --adapter software --size 1280x900 --name dale-topo
```

The map uses Canvas2D and works with WebGPU unavailable. Toggle geological contacts,
hydrology and territorial boundaries independently. Contours are 10 m, with 50 m index
lines; elevation is relative to the generated terrain datum, and map north is world −Z.
Watersheds use deterministic priority flooding and acyclic downhill routing, with open
map edges. Water assumes closed basins filled to their lowest escape saddles: rainfall,
infiltration and time-dependent filling are not modeled. Geological contacts are synthetic
tilted strata, not a geology reconstruction. The authored river is shown separately from
derived drainage so disagreements remain visible for route-planning work.

Groundwater-guided planting is reusable. `groundwaterMap(guidance, waterReaches, params)`
in `@ee/terrain` accepts any surveyed terrain plus water reaches with world-space water
levels and widths. It also seeds from closed-basin spill water. It returns moisture,
estimated water-table elevation, effective water distance, and a bilinear `sample()` query.
All inputs and results are deterministic; no scene name or fixed planting coordinates are
part of these rules.

Enable it in a scene with `landUse.groundwater`:

```json
{
  "seed": 3,
  "guidance": true,
  "groundwater": {
    "spread": 140,
    "capillaryDepth": 12,
    "ridgeResistance": 5,
    "drainageWeight": 0.18
  }
}
```

Distances are metres. Moisture declines laterally and with depth below ground; climbing a
ridge adds effective distance; accumulated runoff adds a configurable share. Known river
water ribbons and scene lakes supply water levels automatically. The estimate guides
`habitat: "woodland"` and `habitat: "grass"`. Contour/slope rules, open pasture, exclusion
of basin water, and scatter path clearances still apply. It models shallow soil moisture
for planting, not measured aquifer behavior.

Scatter accepts either a fixed `count` or `densityPerHectare`, never both. Density computes
a population budget from the region's area; habitat, exclusions and spacing determine
where that budget can be placed. Unplaceable instances are not forced into invalid sites.
Seeded variants and spacing work as before. This allows the same population rules to be
used on differently sized regions. The survey itself is bounded by the scene extent;
streaming across independently generated hydrological regions is not yet implemented.

Press **G** in the viewer for groundwater, switch between maps using their links, or use:

```sh
node ee.mjs render --scene scenes/pastoral-dale.scene.json --view groundwater --size 1280x900 --name groundwater
```

Both map modes are verified with WebGPU explicitly unavailable. The seven-shot render suite
includes them alongside the seasonal scene captures.

Visual development priorities and comparison criteria are tracked in
[the feature backlog](FEATURE_BACKLOG.md), based on the supplied exterior and passenger-interior screenshots.

The woodland-edge milestone uses `vegetation.tree.broadleaf@2` and
`vegetation.flowering-grass@2` in the pastoral scene. Version 1 generators remain available
through `range: "^1"`; the scene opts into `"^2"`. New crowns use branch-supported folded
ovate leaves, a finer leaflet tier at branching depth 3+, crown-depth color variation, and
an optional multi-stem `habit: "shrub"`. Depth 2 bounds foliage sampling for distant woods.
Season keys and whole-shoot pivots preserve spring growth, autumn loss and winter branches.

Grass version 2 fills a square tile without shortening every blade at the tile edge.
`distribution: "cover"` places tiles on jittered, world-anchored cells; overlapping tiles
form a sward instead of circular islands. `spacing` controls cell pitch, and the instance
budget should accommodate the eligible cells. `edgeFade` shortens cover near the outer
`within` boundary. Path and water exclusions remain active. Keep tile width and scale large
enough to overlap adjacent cells. The new grass/flower material family follows the meshed
ground height at each seasonal root pivot, including in the shadow pass, without copying
an entire mesh per tile. Other backends can consume the same `SceneData.groundCover` grid.

Declare mature tree scatters with `layer: "canopy"` before understory/ground scatters.
The resulting occupied crown field guides `habitat: "understory"` shrubs and saplings.
Moisture, canopy-edge gradients, pasture openings and corridor clearances stay separate
constraints; changing shrub seeds does not change already planted mature trees.

The backend recognizes `foliage.leaf`, `foliage.blossom`, `foliage.grass` and
`foliage.flower` as thin vegetation: wrapped diffuse light and restrained backlighting
soften the surface response. MaterialSpec itself is unchanged; legacy material IDs retain
their existing response. This is a lightweight rendering approximation, not full light
transport through leaves.

Launch the updated scene as before:

```sh
./launch.sh scene scenes/pastoral-dale.scene.json
```

For repeatable local CPU verification of two vegetation seeds in all four seasons:

```sh
node ee.mjs woodland-suite --scene scenes/pastoral-dale.scene.json --adapter software --size 1280x900 --name woodland
```

Eight close/wide shots and a suite manifest go to `out/renders/`. For scene renders,
`--seed` now selects a planting variation while preserving land, water and infrastructure.
For asset renders it remains the asset seed; `--season` can inspect a tree in leaf or bare.
The `woodland-suite` checks both the requested seed and the rendered season. Software
capture timings are verification costs, not a claim of interactive software frame rates.

A focused ground-contact regression scene is available at
`scenes/woodland-ground-contact.scene.json`. Its deliberately coarse, curved terrain exposes
root/shadow detachment. Ground-cover seating follows the same two triangles per cell as the
rendered terrain, including cut slopes, rather than a different smooth interpolation.

The current full-world woodland scene remains geometry-heavy. Local 1280 × 900 software
captures have a coarse-instance budget around 86 million triangles, with nearby detail adding
more, and take tens of seconds per frame; these
are reproducible visual checks, not interactive frame-rate measurements. Hardware frame
time has not been benchmarked. Distance/frustum culling and smooth vegetation LOD transitions remain
part of V09/C07 in the backlog.

Distant woodland scatters can declare `detail: { "distance": 160, "params": { "depth": 3 } }`.
The scene builds coarse and fine meshes from the same variant seed; instances keep one
planted transform. The renderer selects fine geometry for nearby trees in both visible and
shadow passes. A 5% distance dead band prevents threshold flicker. Selection currently
switches tiers rather than cross-fading; smooth transitions and culling remain future work.
This also handles a moving camera approaching trees originally placed as distant woodland.

The viewer now shows loading progress while assembling the landscape in a browser worker,
then preparing and drawing the first view. Failures leave a visible loading error message.
A small topographic minimap sits inside the scene frame at bottom left and tracks each
train's front position and heading. The minimap is a non-clickable position display.
Press **M** to open the full topographic map. Map/landscape navigation preserves simulation time, planting seed and pause state;
**Space** pauses the map's train marker and **R** resets it. The full map and minimap use
Canvas2D. Clean headless 3D captures continue to exclude the viewer overlays.

Winter composition study:

```sh
./launch.sh scene scenes/snowy-hall.scene.json
```

This snow-covered cutting uses softer banks and overcast range haze. Its version-2 track
uses world-scale seeded deposits to cover most sleepers while leaving occasional timber and
ballast reveals; rail heads stay above the snow. `snowDepth` controls accumulation in metres,
and `seasonal: true` retains the existing winter-only melt behavior. Version-1 track remains
available for older recipes. This study does not yet simulate snowfall or weather accumulation;
the pastoral scene also supports the accumulated winter cover described below.

Summer ground-cover composition study:

```sh
./launch.sh scene scenes/summer-cover.scene.json
```

`groundCover: { "detailNear": 12, "detailFar": 70 }` is an optional scene rule, in metres.
Near the camera, blades retain their shape. Across the transition, stable blade groups shrink
smoothly into their terrain roots; beyond it, the broad terrain color field carries the view.
The camera and sun-shadow passes share this transition. Grass lighting uses softer upward
normals and blends with the same seasonal terrain colors; flower colors stay distinct. Older
scenes without the setting retain their previous shading and grass detail. This reduces distant
fragment/shadow texture, but does not yet cull grass vertex submission.

The pastoral landscape and seasons run also enable this rule. Their narrow connected track
verge follows the route and avoids the running gauge; surrounding fields stay quieter rather
than receiving another blanket increase in grass density. Tree shadows and broad landform
color should provide midground complexity. Match the camera and season when comparing changes.

Mixed-width grass (`vegetation.flowering-grass@3`) adds `broadBlades` (fraction, default 0.28)
and `bladeWidth` (overall multiplier, default 1). Broad blades are 1.8–3.5 times the fine width,
using their own named seed stream: changing their share does not move roots or add triangles.
The study and landscape scenes mix fine grass with this broader variation. Their tree scales
also span smaller and taller canopy levels; the summer study adds birches and young hawthorns.

For near-field overlap, `vegetation.grass-tuft@1` generates rooted fans of broad arching blades.
Each fan has a coherent direction, with varied directions between fans. The `foliage.tuft`
material retains a darker upper face and lighter underside, plus a dark root-to-tip gradient,
so overlapping blades create contrast without more fine texture. `radius`, `density`, `height`
and `winterCover` control the family. Scenes place it in seeded broad patches over a thinner
fine sward. It uses the same soil seating, seasonal keys and distance merging as other grass.

Accumulated snow is now a geometric layer above the soil, separate from frost-only color:

```sh
./launch.sh scene scenes/snow-pillows.scene.json
```

`terrain.snowCover` takes `seed`, `depth` (metres), `pillowScale` (metres) and mesh `step`
(metres). Optional `wind` rotates the drift pattern; `region: [x0,z0,x1,z1]` and `edgeFade`
bound a detailed snow build. Overlapping world-anchored rounded deposits merge over a base
blanket; extending a mesh preserves existing drift positions. Steep faces retain less snow,
open water is excluded, and track approaches cap snow below the rail heads. Grass and trees
remain rooted in the original soil so accumulation buries their lower parts naturally.

With a seasonal environment the snow geometry settles toward the soil and disappears in
summer. Without seasons it remains accumulated snow. `snow-pillows` and `seasons-run` also
use the existing tree `snow` parameter for winter branch pads and white upper bark surfaces;
trunks and undersides retain their bark color. The old snowy cutting now has ground depth as
well. `pastoral-dale` uses the same accumulated winter cover across its full landscape. This is procedural accumulation
controlled by depth, not yet a weather or snowfall simulation. Each snow build is limited to
one million grid cells; use a larger step or bounded region for larger maps.

The existing pastoral launch target includes ground pillows, track snow and snowy branches:

```sh
./launch.sh scene scenes/pastoral-dale.scene.json
```

Its existing 160-second year and initial summer phase are retained. Winter uses the shared
seeded snow field across the whole 2.6 km landscape, with broader 12 m drifts and a 4 m snow
mesh step. Snow clears from terrain, track and trees in summer. To inspect winter immediately
in a reproducible capture, pass `--season 0` to `ee render`; `--season 0.5` selects summer.

Performance and paused screenshots:

- Space pauses simulation and makes the view idle: no recurring render, shadow pass, instance
  upload, or minimap update. Drag, zoom, focus and restart request a coalesced redraw while paused.
- Hidden tabs stop scheduling work. Returning to the tab redraws without advancing through the
  time it was hidden. Active rendering is capped at 30 frames per second.
- Camera and light volumes cull instances independently, preserving off-screen shadow casters.
  Grass beyond its configured detail distance and fully absent seasonal groups are not submitted.
  Static transform buffers upload only when their visible membership or transforms change.
- `window.__ee.rendering` exposes completed interactive frame/update counts for idle checks;
  `visibility` reports actual submitted main and shadow triangles. `stats` remains the assembled
  scene estimate. Software WebGPU is for verification; the normal launcher requests the GPU.

The full landscape still has an initial CPU build and GPU upload. Pausing removes recurring
work after any already-submitted frame finishes; it does not cancel that in-flight frame.

Snow arrives as a faint coating, then retained pockets expand and merge into full cover. The
snow layer grows across the entire seasonal blend rather than using the short leaf-growth
threshold. Track and branch deposits also fade in gradually; melting snow does not drift
sideways like falling leaves. The ground tint and geometry share the same seeded coverage
survey, so distant land can remain quiet while nearby snow develops thickness.

Snow subdivisions align to the rendered terrain triangles and sit a small distance above them,
preventing shallow cover from intersecting a differently tessellated soil surface. The main
pass uses the existing 4-sample render target's [alpha-to-coverage](https://gpuweb.github.io/types/interfaces/GPUMultisampleState.html)
for soft partial cover; the shadow pass uses the same mask with stable world-space sampling.
The geometric overlay fades into the matching ground tint from 200–400 m, avoiding a second
near-coplanar surface in the far field. Paused views remain event driven and idle.

The Pages build/verification job uses macOS 26 on ARM64 with Node 26.14.0, matching the
frozen geometry snapshot reference environment. Deployment still uses Ubuntu. A Linux/x64
byte-hash difference in legacy vegetation is tracked in T-0046; this is a verification
limitation, not a requirement for visitors to use a Mac. Frozen expected hashes remain
unchanged, and all verification checks remain enabled.
