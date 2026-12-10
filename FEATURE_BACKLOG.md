# Visual feature backlog

Started 2026-12-09. Target: close the visual gap between EngineExpress and the five supplied
reference screenshots while keeping world generation procedural, deterministic and reusable.
This is a planning document, not authorization to implement every item.

## Evidence and limits

The observations below come only from the attached images. They do not establish the other
project's engine, asset sources, shaders, simulation, performance, or internal architecture.
A visible effect is a target; a proposed technique is an implementation option.

| Reference | Supplied screenshot | Visible evidence |
|---|---|---|
| S1 | 7.40.08 PM | Long multi-arch viaduct and train, river valley, mixed woodland, layered mountains, warm low sun, valley haze, thin cloud streaks, distant bird silhouettes. |
| S2 | 7.40.32 PM | Low trackside camera, dense golden grass, rough ballast slope, rail highlights, aligned utility crossarms and sagging wires, approaching locomotive, white exhaust plume, distant hills. |
| S3 | 7.40.44 PM | Locomotive leaving a masonry tunnel, cut slopes and retaining walls, dense conifers, varied ground cover, detailed green locomotive and red coaches, large curved white plume. |
| S4 | 7.40.59 PM | Side view of locomotive and coach at sunset, long brown-white exhaust trail, warm grass, tall narrow trees, layered distant forest and hills. |
| S5 | 7.41.09 PM | Furnished passenger interior: upholstered seats, wood trim, ceiling and racks, curtains, table settings, lamps, reflective glass and metal, landscape visible through windows. |

Small details may be ambiguous at this resolution. In particular, a still image cannot verify
wind animation, coherent exhaust motion, moving birds, sound, physics, temporal stability,
or whether the interior and exterior share one continuously navigable world.

## Current EngineExpress baseline

We already have seeded assets, terrain shaping, rail corridors, moving consists, seasonal
foliage and ground colors, analytic atmosphere, shadows, water surfaces, and a browser viewer.
Recent work adds contour/drainage guidance, basin spill water, groundwater-guided planting,
topographic and moisture views, and CPU-backed screenshot verification.

Those capabilities provide a foundation. Presence alone does not establish visual parity:
our crowns still expose large leaf cards, grass can read as separated patches, ground lacks
close-range material richness, lighting is comparatively flat, and scene infrastructure and
passenger experiences are limited. The earlier captures remain useful comparison baselines.

## Priorities

- **P0 — improve the existing scene:** lighting, foliage appearance, continuous ground cover,
  ground/track contact, material response, and exhaust. These affect most exterior frames.
- **P1 — broaden exterior composition:** richer land transitions, coherent forests, dramatic
  railway structures, distant scenery, and deliberate camera coverage.
- **P2 — add new experiences:** passenger interiors and supporting interior rendering.

All rows start **proposed**. Claim implementation work through a scoped task before changing
code. Priorities are proposed implementation order, not inferred properties of the reference.

## Lighting, atmosphere and materials

| ID | Priority | Feature / improvement | Evidence and completion criterion |
|---|---|---|---|
| L01 | P0 | Warm low-angle sunlight with balanced sky fill | S1–S4. Light separates lit grass, shaded trees and dark vehicles without losing their detail. Capture the same scene at low and high sun. |
| L02 | P0 | Better shadow grounding and canopy depth | S2–S5. Trunks, grass, train parts and furniture visibly contact their supporting surfaces; crowns have shaded interiors. Avoid detached shadows and obvious shadow-resolution boundaries. |
| L03 | P0 | Surface-specific material response | S2–S5. Rail tops, paint, brass, glass, wood, stone and fabric remain distinguishable under one lighting setup; dark paint retains shape. |
| L04 | P0 | Foliage transmission and softer leaf shading | S1–S4. Backlit leaves and grass have luminous edges while shaded vegetation stays legible. Large flat cards should not dominate silhouettes. |
| L05 | P1 | Height- and terrain-sensitive valley haze | S1, S4. Haze settles into lower land and separates wooded ridges rather than washing every depth uniformly. Compare with the drainage/topographic survey. |
| L06 | P1 | Layered distant ridges and forest silhouettes | S1, S2, S4. Several depth planes remain readable beyond the playable foreground, with reduced contrast and detail at distance. |
| L07 | P1 | Procedural cloud shapes and thin cloud layers | S1, S2, S4. The sky has varied, lit cloud structures and clear regions rather than a featureless backdrop. Judge against the horizon as well as overhead. |
| L08 | P1 | Controlled sun glare and reflective highlights | S1, S4, S5. Bright sources feel bright without large distracting white discs, clipped interiors or lost terrain detail. Bloom/glare is one possible technique, not a requirement inferred from the images. |
| L09 | P1 | Consistent exposure and color treatment | All. Exterior, tunnel approach and interior shots preserve highlight and shadow detail with a coherent palette. Expose controls rather than tuning each screenshot independently. |

## Terrain, water and land use

| ID | Priority | Feature / improvement | Evidence and completion criterion |
|---|---|---|---|
| T01 | P0 | Ground variation that survives close inspection | S2, S3. Soil, stones, dead vegetation and grass bases remain convincing at a low camera height; wide views retain coherent field colors. Procedural geometry or shading may supply the detail. |
| T02 | P0 | Natural transitions between ground types | S1–S4. Meadow, woodland floor, ballast, exposed soil and banks blend according to context, without obvious mesh-grid color blotches or isolated circular grass islands. |
| T03 | P1 | Terrain-led vegetation and land-use hierarchy | S1, S3, S4. Continuous woodland, open fields and rough slopes form distinct regions, then refine into edges and detail. Extend the existing moisture/contour rules rather than painting a reference layout. |
| T04 | P1 | More varied and connected valley geometry | S1, S3. Tributary hollows, shoulders, ridges and local cuttings provide changing enclosure along the route. Inspect drainage and watershed continuity in map view. |
| T05 | P1 | Richer banks and shorelines | S1. Water meets land through graded banks and context-appropriate vegetation, without uniformly bare rims or identical tree rings around every basin. |
| T06 | P1 | River routing constrained by the terrain | S1. Resolve disagreements between the authored river and derived drainage. Routes descend through their catchments; crossings of railways require explicit bridge/culvert treatment. |
| T07 | P1 | Woodland floor, litter and exposed roots/rocks | S3. Forest ground differs from open meadow, with variation tied to canopy, slope and moisture. No need to scatter every detail uniformly across the entire map. |
| T08 | P1 | Broader water appearance range | S1. Rivers remain readable in shade and haze; banks, reflection and surface variation convey water at several viewing distances. A static screenshot does not establish the reference's flow simulation. |

## Vegetation and ecological placement

| ID | Priority | Feature / improvement | Evidence and completion criterion |
|---|---|---|---|
| V01 | P0 | Continuous grass coverage with local height variation | S2–S4. Trackside and meadow foregrounds read as covered ground, with believable thinning at paths and bare patches. Eliminate repeated clump footprints as the dominant pattern. |
| V02 | P0 | Finer grass silhouettes and richer grass families | S2–S4. Mix blades, seed heads, dry stems and low plants; densities, heights and colors form coherent stands rather than uniform confetti. |
| V03 | P0 | More natural broadleaf crowns | S1, S2, S4. Improve branch-supported leaf clusters, crown fullness, asymmetry and leaf scale; avoid visibly floating polygon sheets and identical crown outlines. |
| V04 | P0 | Denser, layered forest stands | S1, S3. Dense woodland has canopy masses, visible edge trees, understory and occasional clearings. Preserve the existing moisture-driven placement without covering every pasture. |
| V05 | P1 | Stronger species and growth-form variety | S1–S4. Broadleaf trees, conifers and tall narrow forms differ in branching, crown shape, spacing and ecological placement, not merely color. |
| V06 | P1 | Woodland edges and succession bands | S1, S3. Trees transition through smaller trees, shrubs, rough grass and meadow. Use gradients from canopy, moisture, slope and land use. |
| V07 | P1 | Cohesive species-level seasonal behavior | S1–S4 provide varied foliage palettes, not a verified seasonal sequence. Retain our existing seasons; ensure color, leaf loss and ground cover remain coherent within species and stands. |
| V08 | P1 | Ground cover fitted to its supporting terrain | S2, S3. Grass and understory follow banks without floating, burying large portions of a patch or visibly protruding through rails and hard surfaces. |
| V09 | P1 | Distance-appropriate vegetation representation | S1–S4. Dense forests remain convincing from valley scale to trackside, with stable silhouettes and no abrupt thinning, shape changes or excessive repeated detail. |
| V10 | P1 | Optional coherent vegetation motion | The screenshots cannot prove wind. Add it as a proposed enhancement: a shared wind field moves related plants coherently, with a deterministic paused capture mode. |

## Railway infrastructure and its terrain interface

| ID | Priority | Feature / improvement | Evidence and completion criterion |
|---|---|---|---|
| R01 | P0 | Rough, granular ballast and graded shoulders | S2, S3. Ballast reads as aggregate at track level, has a convincing cross-section and meets surrounding soil/grass naturally. Avoid a smooth flat strip or sharply stamped edge. |
| R02 | P0 | Rail, sleeper and fastening detail at low angles | S2, S3. Refine rail profiles, polished running surfaces, rusty sides, sleeper variation and visible fastenings; retain gauge and track-height correctness. |
| R03 | P1 | Utility-line fidelity and corridor integration | S2. Keep the corrected crossarm orientation; refine taper, insulators, consistent wire attachment, sag and support placement on uneven ground. Test curves as well as straight track. |
| R04 | P1 | Procedural multi-arch viaducts | S1. Generate piers, arches, deck, parapets and foundations from a route and terrain span. Pier heights and arch rhythm adapt to the valley; the train stays seated on the track. |
| R05 | P1 | Tunnel portals and continuous tunnel interiors | S3. Generate a portal and lining where the route intersects a hillside; remove terrain from the bore and provide a real opening, rather than placing a dark facade in front of solid ground. |
| R06 | P1 | Retaining walls, wing walls and cut slopes | S3. Structural supports meet terrain and portal geometry cleanly; earthworks follow grades and plausible slope limits. |
| R07 | P1 | Procedural masonry and construction detail | S1, S3. Stone courses, coping, arch rings and material variation survive medium and close views without requiring copied image assets. |
| R08 | P1 | Structures selected by route constraints | S1, S3. Terrain, water and grade decide where to use embankments, cuttings, bridges, culverts or tunnels. Reuse the same rules on a second valley and seed. |

## Trains, rolling stock and exhaust

| ID | Priority | Feature / improvement | Evidence and completion criterion |
|---|---|---|---|
| E01 | P0 | Full, shaded exhaust volumes | S1–S4. Exhaust has a soft, irregular silhouette and internal light/shadow variation; avoid a chain of equally sized opaque spheres or visibly flat billboards. |
| E02 | P0 | Train-attached exhaust trajectories | S3, S4. A paused plume bends into a convincing trail behind the chimney. Proposed behavior: emission, train motion, buoyancy and wind govern its development deterministically. Motion itself is not established by the stills. |
| E03 | P1 | Exhaust color, opacity and scale range | S2–S4. Support white steam through darker exhaust, with configurable dissipation and a gradual fade. Connect appearance to explicit operating parameters. |
| E04 | P0 | Better locomotive surface separation | S2–S4. Painted boiler, running gear, brass fittings, dark recesses, glazing and lettering have distinct responses; side and front views remain readable. The winter remaster adds a useful target for restrained metal highlights, cab glazing and legible near-black surfaces. |
| E05 | P1 | Refined locomotive silhouettes and secondary fittings | S3, S4. Inspect visible piping, handrails, lamp hardware, buffers, rods and wheel detail at appropriate scales. Include boiler bands, panel seams, rivet/fastener patterns, pipe brackets and softened fabrication edges where supported by real references. Exact mechanical accuracy cannot be established from these images. |
| E06 | P1 | Passenger coach exterior fidelity | S2–S4. Add/refine window rhythm, glazing, door frames, roof profile, lining, underframe and bogies. Coaches match the locomotive's visual detail and material quality. |
| E07 | P1 | Cohesive train/terrain contact and lighting | S2–S4. Wheels contact rails through curves and grades; vehicles receive coherent sunlight and grounding shadows across structures and tunnel transitions. |

## Passenger interior experience

S5 represents a separate capability milestone. Exterior improvements should not be blocked on
its completion; the reference establishes a furnished interior image, not a particular camera
system or interaction model.

| ID | Priority | Feature / improvement | Evidence and completion criterion |
|---|---|---|---|
| I01 | P2 | Parameterized coach interior shell | S5. Generate floor, curved ceiling, walls, partitions, doors and window reveals from coach dimensions; align interior and exterior window openings. |
| I02 | P2 | Procedural seating and furniture families | S5. Upholstered seats have believable volume, tufting, armrests and trim; tables fit the coach layout and passenger clearances. |
| I03 | P2 | Ceiling fittings, racks, curtains and trim | S5. Repeated fixtures have consistent spacing and attachment; curtains, valances, woodwork and luggage racks add depth around the windows and ceiling. |
| I04 | P2 | Dining-table prop sets | S5. Plates, cups, saucers, glasses, cutlery, lamps and small table items are generated to consistent scale and placed using table-layout rules. |
| I05 | P2 | Interior material families | S5. Fabric, carpet, wood, polished metal, ceramic and glass remain visually distinct at close range; patterns scale plausibly rather than stretching over objects. |
| I06 | P2 | Interior illumination and window exposure | S5. Sunlight creates window-shaped lighting and shadows while the interior retains readable shade and the exterior remains visible. Lamps can supply local light where appropriate. |
| I07 | P2 | Interior viewpoints connected to the landscape | S5. Provide seated and aisle views with correctly positioned windows and exterior scenery. Continuous boarding/walking is an optional later feature, not demonstrated by the screenshot. |

## Composition, life and verification

| ID | Priority | Feature / improvement | Evidence and completion criterion |
|---|---|---|---|
| C01 | P0 | Repeatable camera rigs at every scale | All. Match the categories: elevated valley/viaduct, low trackside, portal approach, side train profile, and eventually seated interior. Expose framing as scene data. |
| C02 | P1 | Route-scale visual pacing | S1–S4. Procedural routes alternate open meadow, wooded enclosure, water, major structures and distant vistas. Sightline constraints prevent important subjects being accidentally hidden. |
| C03 | P1 | Distant life silhouettes | S1, S2. Optional birds or similar small silhouettes add scale and interest without dominating the composition. Flocking behavior is proposed, not verified from the images. |
| C04 | P0 | Stable seasonal and temporal comparison shots | Our verification requirement. Capture the same seed, camera, season and elapsed time before/after a change, with smoke and wind reproducible when present. |
| C05 | P0 | Visual acceptance beyond nonempty images | A successful capture is not proof of attractiveness. Review ground contact, repetition, silhouettes, clipping, lighting and readability using the shot set below. |
| C06 | P1 | Separate generation and rendering budgets | Our portability requirement. Report scene-build time, unique/drawn geometry, instance counts, memory and capture time. Keep a CPU/software verification path available to other agents. |
| C07 | P1 | Scalable detail with stable transitions | Our engine requirement. Use reusable spatial rules, suitable detail levels and culling so wider maps do not dilute vegetation or make every blade equally expensive. Validate on more than one seed and extent. |

## Proposed delivery sequence

1. **Exterior foundation:** L01–L04, T01–T02, V01–V04, R01–R02 and E04.
   Establish material/shading and coverage quality in the existing pastoral scene before adding
   large new environments. These changes should improve most screenshots immediately.
2. **Atmosphere and exhaust:** E01–E03, L05–L09, V09 and C04.
   Make the train and landscape read with depth at several sun angles; keep captures repeatable.
3. **Route and landscape structure:** T03–T08, V05–V08, R03–R08 and C01–C03.
   Develop a valley/viaduct benchmark and a forest/tunnel benchmark from shared terrain rules.
4. **Passenger experience:** I01–I07 and coach exterior refinements.
   Establish an interior material/light benchmark, then connect it to a moving exterior scene.
5. **Scale and stability throughout:** C05–C07. Maintain CPU verification and multiple seeds
   at each stage rather than postponing performance and reproducibility to the end.

## Reference comparison shot set

| Shot | Reference | What it must expose |
|---|---|---|
| Valley at low sun | S1 | Viaduct silhouette, forest masses, river, haze layers, horizon and cloud structure. |
| Low trackside | S2 | Grass continuity, ballast grains and profile, rail materials, pole/wire geometry, locomotive front and plume. |
| Wooded tunnel approach | S3 | Portal and lining, retaining walls, cut slopes, forest understory, locomotive materials and exhaust overlap. |
| Side profile at sunset | S4 | Train silhouette, coaches, reflective surfaces, long plume shape, warm grass and depth separation. |
| Seated passenger interior | S5 | Upholstery, wood, glazing, dining props, local lighting, window shadows and exterior exposure. |
| Topographic and groundwater diagnostics | EngineExpress-specific | The rules behind terrain, water, vegetation and structural placement; identify attractive but geographically inconsistent results. |

For each implemented milestone, capture representative close, medium and wide views; repeat
with at least two seeds and relevant seasons. Record which conditions pass and which remain
visually weak. A still-image match does not close animation or performance work.

## Procedural and portability requirements

- Terrain, drainage, water proximity, slope, land use and route geometry govern placement.
  Density is expressed in world units/area where appropriate; no screenshot-specific layout hacks.
- Independent decisions retain named seed derivations. Additions must not reshuffle unrelated assets.
- Structures derive from route spans, terrain intersections, grades and clearance envelopes.
- Trains and interiors derive from dimensional assemblies and reusable material/prop families.
- Render-specific effects consume plain generated data; portable domain packages remain independent
  of browser, renderer and platform APIs.
- Keep reference images for visual inspection. Do not trace, copy or load them as runtime assets.
- Treat generation extent and hydrological boundary conditions explicitly. Current bounded surveys
  are not yet an infinite-world drainage solution; cross-region continuity needs its own design.

## Not established by these references

Do not add these to the parity definition without further evidence or a separate user request:
audio, gameplay, passenger AI, full operating simulation, multiplayer, exact historical accuracy,
real-world geology, a complete weather system, interactive objects, or a particular rendering
technique such as ray tracing, volumetric grids, texture maps or a named game engine.

## Woodland-edge milestone — 2026-12-09

T-0027 implements candidates for V01–V04, L04 and part of T02: versioned folded-leaf
crowns, square connected sward, terrain-conforming roots, canopy-led shrubs/saplings and
thin-foliage shading. Legacy generators remain selectable. The local `woodland-suite`
checks two planting seeds and all four seasons in close/wide frames; no external worker
or independent reviewer is available for this milestone. Evidence and remaining visual
limits are recorded in `reviews/scene.pastoral-dale/4.0.0/`. These changes do not close the
broader forest LOD/culling, global lighting, terrain-material or ballast backlog.

## Winter remaster comparison — 2026-12-09

Additional appearance references supplied as a pair:

- **W0:** `Screenshot 2026-12-09 at 8.21.52 PM.png`, the original winter scene.
- **W1:** `Pere Marquette Winter Express.png`, its supplied remaster.

The composition is sufficiently similar to isolate useful targets. W1 also has higher image
resolution, so some apparent sharpness must be assessed at matched output size. A remastered
image can invent fittings and geometry; it is an appearance reference, not evidence of correct
Pere Marquette mechanics, construction, animation or a working real-time renderer. Do not
trace its rivet layout, wheel gear or dimensions into the generator without reference checks.

### What improves visibly

| Visible difference | Engine work it suggests | Existing backlog connection |
|---|---|---|
| Boiler bands, seams, fasteners and small pipes break up broad black surfaces. | Add a reusable fabrication/detail pass driven by component dimensions, attachment rules and detail budgets. Keep important seams visible at medium range; reserve tiny fasteners for close detail. | E05, L03 |
| Metal highlights describe the boiler, wheel rims, rods, cab roof and tender edges more clearly. | Improve material separation, roughness variation and modest edge shaping; retain shading detail in near-black paint. Geometry and shading should work together under several sun angles. | E04, L03, L09 |
| Cab windows, panels and recesses have more depth. | Refine window frames, glazing and inset surfaces rather than representing every region as the same dark material. | E04, E05 |
| Tender coal reads as a granular piled load instead of an indistinct dark mass. | Generate a constrained mound plus reusable coal surface detail. | New E08 |
| Numbers and tender lettering appear more deliberate and readable. | Improve lettering scale, spacing, stroke weight and placement using the existing geometry lettering system. | New E09 |
| Winter ground has softer local relief, with grass emerging through uneven cover. | Separate frost appearance from actual accumulated snow depth; let depth determine exposed vegetation and bank coverage. | New T09; T01, T02, V07–V08 |
| Dry grass has richer bending, overlap and exposed-height variation. | Refine the existing winter sward rather than adding another unrelated scatter layer; couple visible height and density to winter cover. | V01, V02, T09 |
| Bare broadleaf trees show finer branching and more substantial species-specific silhouettes. | Improve terminal twigs, taper, bark variation and winter detail levels without merely multiplying the same branch pattern. | New V11; V03, V05, V09 |

The remaster does not settle everything. The ballast still needs its existing granular/shoulder
work (R01–R02), the sun remains a conspicuous clipped disc (L08), and the image does not
establish exhaust, moving foliage, physical snow simulation or frame-rate performance.

### Additional features

All four entries are **proposed**. These extend the original list without duplicating its
material, grass-coverage, shadow or general locomotive-detail items.

| ID | Priority | Feature / improvement | Completion criterion and procedural rule |
|---|---|---|---|
| E08 | P1 | Coal-load shape and granular surface detail | A tender's load reads as piled coal from medium range and irregular pieces up close. Bunker dimensions and fill fraction constrain the mound; pieces stay inside the load envelope, with seeded size/orientation variation and bounded detail cost. Empty, partial and full loads use the same rules. |
| E09 | P1 | Livery typography and placement fidelity | Numbers and road names have deliberate letter spacing, stroke thickness, alignment and mounting offset at matched image resolution. Use geometry lettering and reusable dimensional layout rules; validate wording and placement against trustworthy locomotive references. Avoid floating text, clipping and excessively thick strokes. |
| T09 | P0 | Distinct frost and depth-based winter cover | Frost, shallow snow and deeper accumulation remain separate settings. Snow depth in metres and terrain/shelter rules govern soft local relief, bank transitions and exposed grass height. Avoid a uniformly white plane with identical full-height stems. The same seed must transition coherently through the year, while retaining a valid frost-only scene. |
| V11 | P1 | Bare-tree architecture and winter detail | Branch taper, terminal twigs, bark and retained-leaf behavior distinguish winter species at close and medium range. Fine winter structure belongs to the same planted tree and skeleton, with distance detail chosen for silhouette retention and bounded cost. Avoid repeated fork silhouettes, vanishing branches and uniformly bright trunks. |

### Recommended next milestone

**A locomotive-and-tender finish pass** is the strongest next complement to the woodland work:
E04/E05 plus E08/E09, supported by L03. The original's large, nearly uniform dark surfaces
make small improvements to component definition and material response particularly visible.
Start with bands/seams, cab recesses and glazing, restrained metal highlights, coal, and
lettering. Verify mechanical details against the existing locomotive references before adding
them; do not decorate every surface with arbitrary rivets.

Follow with **winter surface integration**: T09 plus the winter aspects of V02/V07/V08/V11.
This addresses the contrast between a flat pale ground surface and uniformly exposed grass,
while keeping the current frost scene as a deliberate option.

For both milestones, preserve a fixed winter camera, train pose, seed and lighting setup.
Compare the original and candidate at the same image dimensions and crop, then inspect a
close crop and a medium view. Check a second sun angle and summer as well: added detail must
remain coherent beyond this one winter screenshot. Record geometry, memory and capture cost
alongside the visual result. This section adds appearance targets; it does not authorize copying
the remaster or claim that its underlying simulation is physically correct.

### Winter composition refinement (T-0031)

The supplied earlier winter frame establishes an artistic target: broad quiet snow masses,
selective concealment of repeated horizontals, readable rails, and contrast that diminishes
with range. Judge these before increasing detail density. For T09, sleeper/ballast reveals
should be occasional connected scoured patches, not a fully exposed repeating ladder or
uniformly buried track. Snow softness is primarily form and lighting; high-frequency shader
noise must not replace that form or return the patchy distant-ground problem.

Candidate implemented in `scene.snowy-hall@2.0.0`: smoother banks, restrained tuft color,
stronger overcast distance haze, and `railway.track@2.0.0` with seeded continuous snow deposits
that cross the sleeper surface to reveal timber naturally. Legacy track remains selectable.
This is an artistic winter study, not a snowfall simulation or completed T09: general terrain
accumulation, buried/bent pasture grass and weather-driven branch loading remain open. The
pastoral frost scene is unchanged. Shader priorities remain soft lighting, coherent material
response and atmospheric depth; evaluate them at matched framing before adding fine detail.

### Summer concealment and scale hierarchy (T-0032)

Use the supplied summer concept as an artistic hierarchy, not a request for uniformly denser
geometry: far land is a smooth tonal field; midground is continuous green shaped by tree shadows;
near grass is selective; foreground vegetation overlaps and softens hard edges. Keep paths and
running rails legible. Evaluate coherent masses before fine textures or more blades.

A reusable candidate now implements this hierarchy through optional scene `groundCover`
distances, staggered root-based blade collapse in both visible and shadow passes, softened
sward lighting and shared terrain/grass seasonal color. A narrow world-anchored verge masks
parts of the ballast edge without filling the gauge. `summer-cover.scene.json` is a small CPU
verification study; pastoral and seasons-run use the same rules. This advances V01/V02, T02
and L04. Broader shadow quality, canopy composition, sky treatment and performance culling
remain open; the concept's complete painted lighting treatment is not claimed as achieved.

T-0033 refines the same hierarchy with a version-3 sward: a seeded minority of broader blades
among fine grass, without increasing triangle count or shifting roots. Scene tree scales now
span 0.6–1.45, with separate smaller birches and young hawthorns in the summer study. Earlier
grass versions remain selectable. These are candidates for V01/V02/V03 rather than closing
species diversity, ecology, crown architecture or the remaining lighting work.

T-0034 adds a separate near-field grass-fan candidate after the mixed-width pass still read
as unrelated thin lines. Broad arching blades share a darker rooted mass; differently oriented
fans expose darker upper surfaces and lighter undersides. Quiet gaps and overlapping fans
provide local contrast. These seeded patches replace some fine-line density rather than simply
stacking it. The same distance and seasonal rules apply. Close-tree clumps were also traced to
coarse foliage selection: all broadleaf scene groups now request fine leaf geometry nearby.

### Geometric winter accumulation (T-0035 / T-0036)

T09 now has a reusable geometric candidate: overlapping world-anchored snow pillows merge
into a continuous base blanket above the unchanged soil. Depth in metres and drift spacing
control volume; slope retention, open-water exclusions and rail clearances constrain it.
Vegetation is buried naturally rather than lifted onto the snow. Seasonal mesh keys settle
and remove the layer in summer. A bounded detailed mesh can extend without moving existing
deposits. The `snow-pillows` study and snowy cutting demonstrate it; the year-cycle scene
uses accumulated winter snow while pastoral-dale preserves frost-only appearance.

Existing branch snow pads and upward-face winter bark coloration are enabled in the snow
study and year-cycle scene, retaining darker trunks and undersides. This advances T09 and
winter V07/V08. Weather-driven accumulation/melt history, branch bending under load, and a
hierarchical snow mesh for very large maps remain open. Snow appearance and physics must
continue to share the same depth field as these are added.

T-0037 integrates the accumulated winter treatment into the existing pastoral-dale launch
target: full-landscape snow geometry, seasonal track cover and snowy branches. Its summer
phase and 160-second year remain intact. This supersedes the earlier frost-only scene note;
the underlying pastoral surface implementation remains unchanged.

### Paused screenshot and rendering cleanup (T-0040)

Pause is now event driven: simulation, GPU uploads, shadow/render passes and minimap updates
stop until input changes the view. Hidden tabs stop scheduling; interaction during an in-flight
frame coalesces into a final redraw, and active rendering has a 30 fps ceiling. Conservative
camera bounds and separate light-volume bounds reduce submissions while retaining off-screen
shadow casters. Grass past its fade distance and fully absent seasonal groups are skipped;
unchanged static instance buffers are reused. Grass bounds account for actual seated terrain
heights. Material cache keys also retain material-family semantics so equal surface numbers
cannot mix bark, snow and foliage shading behavior.

Initial scene assembly, broad terrain/snow mesh submission and finer vegetation LODs still
have room for improvement. These changes prioritize making paused screenshots idle and
reducing recurring work without reducing the scene's procedural planting population.

### Patchy, faded seasonal snow onset (T-0042)

The former blanket used leaf piece scaling: most height growth occurred in a short 0.14
presence interval, and melting could inherit leaf-style lateral drift. Its mesh also sampled
analytic soil on a grid that differed from the visible terrain, allowing shallow overlap.
The replacement grows depth over the full seasonal blend, fades the first coating, expands
seeded retained patches and uses matching coverage for the ground tint and physical layer.
Terrain-aligned subdivision and a small clearance remove the near-coplanar transition; the
far layer fades to the same ground tint. Track and branch deposits gain soft onset as well.

Judge a sequence through first coating, scattered pockets, expanding coverage and full snow;
check both accumulation and melt, and verify paused captures remain stable. Weather-driven
history and an altitude-dependent climate/snowline remain separate future work.
