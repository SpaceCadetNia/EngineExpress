# Architecture

EngineExpress builds 3D worlds from algorithms. Its core is a **library of asset builders** that output
plain data. A thin **scene layer** assembles assets, and **backends** draw them: the browser first, with
native macOS and visionOS kept possible by design. Many agents, from different vendors and running
locally or in the cloud, can contribute builders and review each other's results. Coordination happens
through files in this repository, not through any one tool.

Operational rules are in [AGENTS.md](AGENTS.md). This document explains the shape and the reasons.

## 1. Goals

- **Algorithmic first.** Geometry, textures, materials and sound come from code and small text
  recipes. Binary files only ever exist as derived output.
- **Reusable by context.** Terrain, atmosphere, water and the rest are libraries in their own right,
  useful in a flight sim, a map tool or an offline renderer, not only in one world.
- **Stable contracts, improving methods.** Interfaces live a long time. Implementations behind them
  are swapped, improved and compared continuously.
- **Platform-neutral core.** The builders run anywhere JavaScript runs, and their output can feed
  WebGPU, Metal/RealityKit or any other renderer.
- **Agent-agnostic collaboration.** Tasks, reviews and render jobs are JSON files checked against
  schemas. Every tool is a CLI command with JSON output.

## 2. Layers

```
5  tooling         @ee/cli  @ee/bench                                    (node / browser)
4  backend         @ee/backend-webgpu      later: export-usd, native     (browser / native)
3  scene           @ee/scene  @ee/catalog  @ee/motion                    (portable)
2  domain          @ee/terrain  @ee/atmosphere  @ee/vegetation  @ee/railway  @ee/rollingstock
                   later: @ee/water  @ee/architecture  @ee/audio-synth   (portable)
1  representation  @ee/mesh  @ee/material  @ee/asset  @ee/lettering
                   later: texture, sdf                                   (portable)
0  foundation      @ee/math  @ee/random  @ee/noise  @ee/field            (portable)
```

Every package listed exists today except those marked "later". The vertical slice (section 8) runs
through all of them.

- Dependencies point **down** (or sideways within a layer, without cycles). `ee check` enforces it.
- Layers 0–3 are the **asset builder library plus scene assembly** and must be `portable`: no DOM,
  no Node, no engine, no external packages. Their outputs are numbers, typed arrays and JSON.
- Layer 4 is where an engine appears. A backend turns portable data into draw calls for one platform.
- Packages live at `packages/<group>/<name>/`. Each has an `ee.json` manifest declaring its layer,
  environment, contracts and implementations (`schemas/package.schema.json`).

### Reaching other platforms

The portable core keeps three paths open for native macOS and visionOS. They can be mixed:

1. **Export.** A backend writes the portable data to USD/USDZ (or glTF) for RealityKit or SceneKit.
   The export is a derived artifact, regenerable from the recipe, so it obeys the blob rules.
2. **Embed.** The portable packages run unchanged inside a native app on JavaScriptCore and hand
   typed arrays to Metal or RealityKit through a thin bridge.
3. **Port.** Each method group has a contract and known-answer tests, so a Swift or Metal port can be
   proven equivalent to the TypeScript one.

## 3. Inside a domain package

```
packages/domain/terrain/
  ee.json
  src/
    model/        the maths, CPU, portable: heightAt, normalAt, carving, erosion. The source of truth
    gpu/          the same functions for GPUs (WGSL first; Metal via translation or a hand port)
    contracts/    method-group interfaces and their conformance suites
    impl/         implementations, one file each
    index.ts
  test/           unit, conformance, known-answer and CPU/GPU parity tests
```

- **The CPU model is canonical.** GPU code is an implementation of it and must match within a stated
  tolerance. Parity tests run on machines with a GPU.
- **Shared functions, not copied ones.** If the sky, the fog and the water reflection all need
  atmospheric scattering, they call one function. Equivalent maths in two places drifts apart.
- **No engine code here.** three.js materials and meshes belong in `@ee/backend-three`.

## 4. Method groups and contracts

A **method group** is one job with one interface and any number of implementations. For example,
terrain might be organised like this:

| Group | Contract | Implementations (examples) |
|---|---|---|
| sources | `Field2D` | fbm, ridged, domain-warped |
| shapers | `Field2D → Field2D` | terrace, thermal erosion, hydraulic erosion |
| features | `(Field2D, spec) → Field2D` | river carve, lake basin, plateau, cutting |
| queries | `TerrainQuery` | analytic, baked grid |
| meshers | `(TerrainQuery, region, lod) → MeshData` | grid, quadtree, skirted chunks |

A **contract** is more than a TypeScript interface. It has five parts:

1. **Id and semver version** (`noise.noise2d@1.0.0`), declared in `ee.json`.
2. **Interface** in `src/contract.ts` (or `src/contracts/<group>.ts`), with its guarantees written
   in the header comment.
3. **Conformance suite.** A function that takes an implementation and returns a JSON report. Every
   implementation must pass it (`ee conformance`).
4. **Known answers.** Frozen outputs that catch accidental changes.
5. **Budgets and a benchmark scene** (from layer 1 up): time, memory and triangles, plus golden renders.

**Implementations** have their own ids and versions. Their status is one of `candidate`, `available`,
`default` or `deprecated`. A candidate becomes the default only by passing conformance, staying
within budget, and winning (or tying at lower cost) a head-to-head review against the current
default. Each method group therefore has a small leaderboard, and agent effort goes somewhere
measurable.

**Versioning.** A contract's major version changes only when its interface or guarantees break, and
that needs a task. An implementation's major version changes whenever its output changes. Old
versions stay registered for as long as any recipe lockfile pins them.

The reference example is `@ee/noise`: contract `noise.noise2d`, suite `checkNoise2D`, and three
implementations (simplex, the default; perlin; value) with known answers.

## 5. Assets: generators, parts and recipes

| Tier | What it is | Seed | Examples |
|---|---|---|---|
| **Generator** | A family. The seed picks a member | yes | rocks, trees, terrain, clouds, grass |
| **Parametric part** | A designed object whose parameters have real meaning | rarely (wear, weathering) | wheel (diameter, spokes), rail profile, window, door, boiler section |
| **Recipe** | One specific, stable asset: generators and parts with fixed parameters and seeds, plus an assembly graph | fixed | a named locomotive, a cottage, a village |

- **Generators** are reviewed as families, using seed grids: every member must be good.
- **Parts** are reviewed against their parameters, such as dimensions and clearances.
- **Recipes** are text (`recipes/*.recipe.json`, `schemas/recipe.schema.json`, draft). A recipe names
  what it uses by id and version range. Its **lockfile** (`*.lock.json`) pins the exact versions it
  was approved with, so a recipe looks the same forever while the methods underneath keep improving.
  Upgrading a lock is an explicit change with its own review.
- **Moving parts.** An asset may return `parts`: meshes authored at rest, each with a motion written
  as data (`spin` for wheelsets, `orbit` for coupling rods, `crosshead` and `conrod` for the motion).
  Every motion is a closed-form function of distance travelled (`partTransform`), so any frame can be
  computed exactly, in any order, by any runtime. Conformance checks each is the identity at rest.
- **Consists.** A train is a recipe with a `consist`: vehicles coupled front to back. Each vehicle has
  coupling anchors and two pivots; `@ee/motion` seats both pivots on the path, so each vehicle takes
  the yaw and pitch of the track beneath it, and chains the couplings. Built as a single asset (for a
  preview) a consist lies straight at rest.
- **Rolling.** `@ee/motion` also holds a simple rolling model: one mass along the path, traction limited
  by adhesion and power, Davis resistance, gravity on the path's own grade, brakes, and a driver that
  holds a target speed and stops before the end of the line. Fixed-step, so a given time always gives
  the same state. Scene objects opt in with a `motion` block; `poseTrains(scene, t)` moves them.
- **Paths are engineered.** A path's `maxGrade` limits rise over run; corridors then cut and fill to
  match, as a real line does.
- `FieldSpec` (`@ee/field`) is the first case of "described as data": a field written as JSON,
  hashed for identity, and rebuilt identically by any runtime that implements its ops.

## 6. Blobs and derived data

- Source branches hold **code and text only**. `ee check` rejects binary files and bulk data unless
  they are listed in `blob-allowlist.json` with a reason.
- Derived data (baked meshes, texture arrays, impostor atlases, exports) is cached in `.cache/`, keyed
  by `contentHash(recipe or spec + pinned versions)`. It is never committed and can always be
  regenerated.
- Renders for reviews are published by render workers to a separate `renders` branch, under the
  render request's id. Source branches stay small and text-only.
- **Requested data** is the one sanctioned exception. When something cannot reasonably be generated
  (a specific texture, lettering, a recorded sound), an agent files `data/requests/DR-NNNN.json`
  saying what and why. A model fulfils it into `data/<name>/` as original data, with a manifest giving
  the model, method, licence and a SHA-256 per file. The blobs gate accepts binaries only there, and
  only when they match their manifest.
- **Reference material** (`reference/`, gitignored) is for judging size, scale and look. Assets resemble
  and never copy: code never reads it (a gate checks), and data requests may not ask for copies of it.

## 7. Collaboration protocol

Everything is a file with a schema, so any agent that can read and write a git repository can take
part.

| Thing | Where | Schema |
|---|---|---|
| Task | `tasks/T-NNNN.json` | `task.schema.json` |
| Review request | `reviews/<subject>/<version>/request.json` | `review-request.schema.json` |
| Review | `reviews/<subject>/<version>/review-<reviewer>.json` | `review.schema.json` |
| Render request | `renders/queue/RQ-NNNN.json` | `render-request.schema.json` |
| Recipe, lockfile | `recipes/*.recipe.json`, `*.lock.json` | `recipe.schema.json`, `recipe-lock.schema.json` |
| Rubric | `rubrics/<category>.md` | (prose, versioned in its header) |

**Roles.** These are roles, not agents. One agent may take several, but never review its own work.

- **Builder:** implements a task inside its scope.
- **Reviewer:** judges outputs against a rubric, with fresh context and no access to the builder's
  reasoning.
- **Art director:** keeps the style guide and rubrics, and settles questions of taste.
- **Maintainer:** owns contracts, promotes implementations, merges.

**Review order.** Automatic gates run first and need no GPU: schemas, layering, blobs, determinism,
conformance, known answers and budgets. Model or human review comes after, on renders. Several
reviews of one request can be combined, and a human can always overrule them.

**Renders without a GPU.** `ee render` drives the real WebGPU backend in headless Chromium. On a
machine without a GPU it uses Chromium's software adapter (SwiftShader): the same shaders and code
path, roughly 10 seconds for the sample scene. So any agent, cloud ones included, can look at its own
work. Render requests and a worker on a GPU machine (task T-0010) remain for speed, for reviews that
need consistent hardware output, and for publishing to the `renders` branch.

**The rendering path, end to end.** The bench page loads a scene spec and recipes as JSON, builds the
scene in the browser from the same portable packages the CLI uses, and hands `SceneData` (typed arrays,
material specs, the atmosphere's packed state and its WGSL) to the backend. The backend never imports a
domain package: sky and fog come from the WGSL the atmosphere model supplies.

## 8. Roadmap of demonstrators

Each demonstrator proves one component and exercises the pipeline. Shared code moves down into a
lower layer only once two packages need it.

Done:

0. **Foundation and protocol:** math, random, noise, field, schemas, the `ee` gates.
1. **Vertical slice, goalpost scene `scenes/snowy-hall.scene.json`:** a GWR Hall-like engine and
   tender on snow-covered track in a wooded cutting under a grey-white winter sky. One sample per layer:
   - land: `@ee/terrain` (field query, corridor feature, snow surface, grid mesher)
   - time of day: `@ee/atmosphere` (analytic sun/sky/fog, presets, WGSL twin)
   - trees: `@ee/vegetation` (winter broadleaf, snowy conifer generators)
   - track: `@ee/railway` (bullhead track with chairs, sleepers, ballast and lying snow; telegraph line)
   - train: `@ee/rollingstock` (parametric 4-6-0, six-wheeled tender, spoked wheel) plus the recipe
     `recipes/gwr-hall-like.recipe.json` and its lockfile
   - scene: `@ee/scene` + `@ee/catalog` (SceneSpec to SceneData, paths, corridors, scattering with
     instancing, recipes)
   - backend and tools: `@ee/backend-webgpu`, `@ee/bench`, `ee render` / `ee serve`

2. **Second locomotive, articulation and rolling:** Pere Marquette 1225 (`rollingstock.steam-tender-loco-2-8-4`
   + `rollingstock.tender-trucks`, recipe `recipes/pere-marquette-1225.recipe.json`), lettering as
   geometry, moving parts, consists seated by pivots, the rolling model, and `scenes/pm1225-run.scene.json`
   where the Berkshire starts from rest and runs past a lineside camera. The Hall became a consist too.

Next (see `tasks/`): steam, ground detail, tree LOD and impostors, truck yaw and valve gear, the render
queue worker, GPU parity tests, rigs as data, water, a USDZ export spike.

## 9. Decisions

| Date | Decision | Why |
|---|---|---|
| 2026-12-06 | TypeScript with erasable syntax, run directly by Node 22.18+ | No build step or install for agents. Types document the contracts |
| 2026-12-06 | Foundation has zero dependencies | Works offline, in any sandbox and in any JS runtime |
| 2026-12-06 | GPU code in WGSL first, the CPU model canonical | WGSL translates to Metal and SPIR-V. A canonical CPU model makes ports testable |
| 2026-12-06 | Coordination through JSON files in git, with `AGENTS.md` as the single rules file | Works for any agent vendor, local or cloud |
| 2026-12-06 | Golden Line used as inspiration only, no code inherited | Clean start, designed for many contributors |
| 2026-12-06 | First backend is raw WebGPU, not three.js | No dependency to install, full control, and a small surface to mirror in Metal later |
| 2026-12-06 | Software WebGPU (SwiftShader in headless Chromium) for agents without a GPU | Every agent can render through the real backend |
| 2026-12-06 | `reference/` gitignored and unreadable by code; requested data lives in `data/` with manifests | Resemble, never copy; any unavoidable data is original and traceable |
| 2026-12-06 | Assets are listed in `ee.json` under the `asset.descriptor` contract | One conformance suite runs on every asset automatically |
| 2026-12-07 | Moving parts as data-defined motions of distance, not code or keyframes | Exact at any time, portable to any runtime, testable (rods provably stay on their pins) |
| 2026-12-07 | Trains as consists seated by two pivots per vehicle | Vehicles follow curves and grades instead of cutting through the ground; trucks can later rotate the same way |
| 2026-12-07 | Lettering as stroke geometry rather than textures or requested data | Keeps the no-binary rule for names and numbers at any size |
| 2026-12-08 | Seasons as per-vertex keyframes (4 × rgba) plus a dither, blended on the GPU by one phase uniform | A time-lapse costs one uniform per frame: no rebuilds, no re-uploads, no textures. Leaves fall and snow melts piece by piece through the dither |
| 2026-12-08 | Scene seasons timeline (`environment.seasons`) drives sun path, weather and the phase; `poseScene` moves trains, environment and a following camera together | One call per frame poses everything a backend needs; plain data, so native backends do the same |
| 2026-12-08 | `projectOnPath` searches chunked bounding boxes, exact to the brute-force answer | Long paths with many scatter tests were dominating scene builds (40 s → 7 s) |
| 2026-12-08 | Season pieces carry a pivot (centre + fall distance) and scale about it instead of being cut | Leaves bud and fall smoothly in a time-lapse; no extra draw cost |
| 2026-12-08 | Landform shapers (valley with graded floor, basin) and lakes wrap the terrain query before paths | Noise alone reads as uniformly lumpy from afar; a graded floor keeps railways off tall embankments |

