# AGENTS.md

Rules for any agent (or person) working in this repository. Tool-specific files such as `CLAUDE.md`
only point here. The design behind these rules is in [ARCHITECTURE.md](ARCHITECTURE.md).

## What this is

EngineExpress is a set of libraries that build 3D world assets from algorithms instead of files, a
thin scene layer that assembles them, and backends that draw them (a browser first; native macOS and
visionOS later). Terrain, atmosphere and water are written to be reused in other projects, not just
one world.

## Setup and the one command to run

Needs Node 22.18 or newer. There is nothing to install: packages are TypeScript that Node runs
directly, and the foundation has no dependencies.

```sh
node ee.mjs link      # once: makes @ee/* importable
node ee.mjs verify                              # check + test + conformance; all must pass
```

`ee` commands (`node ee.mjs <command>`, or `npm run ee -- <command>`). `ee.mjs` checks the Node version first and says how to upgrade if it is too old:

| Command | What it does |
|---|---|
| `ee check` | Automatic gates: manifests, layering, binary files, protocol files |
| `ee test [pkg...]` | Unit, conformance and known-answer tests |
| `ee conformance` | Every implementation against its contract's conformance suite |
| `ee list` | Packages, layers, contracts, implementations |
| `ee tasks` | Open tasks |
| `ee render --scene scenes/snowy-hall.scene.json` | Draw a scene headlessly through the WebGPU backend: PNG + metrics in `out/renders/` |
| `ee render --asset <id> [--seed n]` | Draw one asset on a small snowy stage, framed automatically |
| `ee render --scene <file> --time 25` | Draw a scene with moving trains at a given second of the run |
| `ee lock [recipe...]` | Write or refresh recipe lockfiles (exact versions and content hash) |
| `ee serve` | Serve the bench at localhost:8787 to look around interactively (needs a WebGPU browser) |

Add `--json` to any of them for machine-readable output.

`ee render` uses Playwright's Chromium (`npm i -D playwright && npx playwright install chromium`, or set
`EE_PLAYWRIGHT` to its `index.mjs`). Without a GPU it uses Chromium's software WebGPU adapter: the same
shaders and code path as a real GPU, just slower. Any agent can see its work.

## Rules that are never broken

1. **No binary assets in source.** No images, models, audio, fonts or bulk data. Generate them. Derived
   output (bakes, renders) goes to `.cache/`, `out/` or the `renders` branch, never to a source branch.
   If something truly cannot be generated, file a data request (`data/README.md`): a model fulfils it
   into `data/<name>/` with a hashed manifest. `ee check` enforces all of this.
2. **Reference material is for looking, never for building.** The gitignored `reference/` folder holds
   photos and documents for size, scale and look. Assets resemble; they never copy. No code reads from
   `reference/`, nothing is traced from it, and no data request may ask for a copy of it.
3. **Portable means portable.** Packages marked `"environment": "portable"` import no Node modules, no
   DOM, no rendering engine and no external packages, and touch no platform globals. They take plain
   values and return plain data: numbers, typed arrays, JSON. This is what lets the same library feed
   a browser, a native Mac app or visionOS.
4. **Deterministic.** The same inputs give the same output, bit for bit, every time and everywhere.
   Never use `Math.random`, `Date.now` or anything time- or order-dependent in a generator. Give every
   independent decision its own seed with `deriveSeed(seed, 'name', index)` so adding a decision never
   shifts the others.
5. **Contracts are long-lived.** Do not change a contract's interface or guarantees, or a frozen
   known-answer test, without a major version bump agreed in a task. To improve behaviour, add an
   implementation or a new implementation version and let it compete.
6. **An implementation's output is part of its version.** Any change to what an implementation
   returns is a major version bump of that implementation, and its known-answer test changes with it.
   Never edit known answers just to make a test pass.
7. **Dependencies point down.** Layers: 0 foundation, 1 representation, 2 domain, 3 scene, 4 backend,
   5 tooling. Declare every `@ee/` dependency in both `ee.json` (`dependsOn`) and `package.json`.
   Import other packages by name (`@ee/noise`), never by a relative path out of your package.

## Conventions

- **Units and axes:** metres, seconds, radians. Right-handed, +Y up. The ground plane is x/z; a
  `Field2D`'s `(x, y)` is world `(x, z)`.
- **TypeScript:** erasable syntax only, because Node strips types without compiling. No `enum`,
  `namespace` or constructor parameter properties. Relative imports carry `.ts`. Use `import type`
  for types.
- **Ids:** packages `@ee/name`; contracts `area.thing` (for example `noise.noise2d`); implementations
  `thing.variant` (for example `noise2d.simplex`); versions are semver.
- **Comments say why**, especially for constants and non-obvious choices. The next agent has only the
  code to go on.

## Working on a task

1. `ee tasks` lists open work. Each task is a JSON file in `tasks/` (schema: `schemas/task.schema.json`).
2. **Claim it:** set `"status": "claimed"`, `"claimedBy"` to an identifier for yourself, and `"branch"`.
   Work on that branch, and only inside the task's `scope`.
3. Write tests with the code: unit tests, plus conformance and known-answer tests where a contract
   applies.
4. Run `node ee.mjs verify`. Everything must pass before you hand over.
5. Set `"status": "in-review"`. If the work is visual, open a review request (see below).
6. Commit messages start with the task id: `T-0003: add thermal erosion shaper`.

If you find something outside your scope that needs doing, add a new task file. Don't widen your own.

## Adding an implementation to a method group

A method group is a contract plus competing implementations (for example `noise.noise2d`).

1. Add `src/impl/<variant>.ts` exporting an object that satisfies the contract interface, with a new
   `id` and `version: "1.0.0"`.
2. Register it in the package's registry, with status `candidate` in `ee.json`.
3. Add a known-answer test for it.
4. `ee conformance` must pass. Then request a head-to-head review against the current default
   (`evidence.compareWith`). Only a reviewed win changes the default.

## Adding an asset

An asset is a generator (seeded family), a part (meaningful parameters) or a recipe (fixed assembly);
see ARCHITECTURE.md, section 5.

1. Implement `AssetDescriptor` (`@ee/asset`) in its domain package: an id, a version, typed parameters
   with units, a triangle budget, a frame description, and a pure `build()` returning MeshData and
   MaterialSpecs.
2. List it in the package's `ee.json` under `implementations` with contract `asset.descriptor`, so
   `ee conformance` runs `checkAsset` on it (determinism, valid mesh, materials, budget, seed variety).
3. Register it in `@ee/catalog` so scenes and recipes can use it.
4. Look at it: `ee render --asset <id> --seed 1`, and a few more seeds for generators.
5. Recipes are JSON in `recipes/` with a lockfile pinning exact versions. A recipe changed after it
   was locked refuses to build until it is re-locked (`ee lock <name>`, then review).
6. **Vehicles** give anchors `front` and `rear` (coupling faces) and `pivot.front` and `pivot.rear`
   (where the body rests on the rails: the ends of a rigid wheelbase, or truck centres), and return
   wheelsets and rods as `parts` with a data-defined motion (`spin`, `orbit`, `crosshead`, `conrod`;
   see `@ee/asset` motion.ts), authored at rest. A train is a recipe with a `consist`: vehicles coupled
   front to back, each seated on the track separately so the train follows curves and grades.
7. **Vehicles are visually solid.** Fill frames, ashpans and saddles so no daylight shows through the body
   from any side where the real machine is a mass of metal (daylight under the frames and between
   wheels is fine). Compare against references with elevations: `ee render --asset <id> --view
   side-right` (or side-left, front, top) gives a long-lens view to set beside a side drawing. Calibrate
   a drawing on a dimension you know (driver centres, wheelbase, height) before measuring anything else.
8. **Lettering** (road names, numbers) is geometry from `@ee/lettering`, never an image. Side lettering
   reads with `right = (0, 0, -side)` so it faces out on both sides.

9. **Seasons are mesh data, not code paths.** An asset that changes through the year gives its mesh
   season keys: four `[r, g, b, presence]` per vertex (midwinter, spring, summer, autumn) and a dither
   per vertex (`MeshWriter.seasons(keys, dither)` or `seasonize()`). One leaf card, flower or snow pad
   gets one dither so it appears and goes whole; spread dithers so a crown fills and empties gradually.
   Renderers blend the keys by the scene's phase. Give each piece a pivot (`seasons(keys, dither,
   { centre, fall })`): it then grows from its centre as presence rises past its dither and shrinks,
   falling by `fall` metres, as it drops, so nothing pops. Surfaces without pivots are cut where
   presence crosses dither (a melting snow edge). Snow that only belongs to midwinter is a key with presence 1 at midwinter and 0 otherwise.
   Existing assets gain season support behind a `seasonal` parameter that defaults to off, so their
   frozen output does not change (a minor version bump). Ground surfaces add `seasonsAt()`.

10. **Landscape before detail.** Shape land at landscape scale first (`terrain.shapes`: valleys with a
   graded floor, basins; `lakes`), keep noise for broad hills (few octaves, low frequency) and very
   small relief, and judge it from far away as well as from the track.

## Adding a package

Create `packages/<group>/<name>/` with `package.json` (name `@ee/<name>`, `"type": "module"`,
`exports` pointing at `src/index.ts`), `ee.json` (schema: `schemas/package.schema.json`), `src/` and
`test/`. Run `ee link` and `ee check`. A new package needs a task, because it changes the architecture.

## Reviews

Reviews judge outputs, not code. A reviewer gets the renders, references, metrics and a rubric
(`rubrics/`), never the builder's reasoning.

- **Request:** `reviews/<subject-id>/<version>/request.json` (`schemas/review-request.schema.json`).
- **Respond:** `review-<your-id>.json` in the same folder (`schemas/review.schema.json`). Give a
  verdict and issues with ids, severities and the shot they refer to.
- **Builders fix by issue id** and mark issues `fixed` with the commit. Reviewers re-check only those.

## No GPU?

Most work needs none: code, unit tests, conformance, known answers and CPU metrics all run anywhere.
When you need pictures, commit a render request to `renders/queue/RQ-NNNN.json`
(`schemas/render-request.schema.json`). A render worker on a GPU machine renders it and publishes the
images to the `renders` branch under that id.
