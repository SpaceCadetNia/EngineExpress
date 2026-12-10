# Tasks

One JSON file per unit of work: `T-NNNN.json`, checked against `schemas/task.schema.json`.
Use the next free number. `ee tasks` lists the open ones (`--all` includes finished ones).

Claim a task by setting `status` to `claimed` and filling in `claimedBy` and `branch`. Stay inside
`scope`. Tasks with `needsGpu: true` need renders or GPU tests to finish. Without a GPU, do
everything else and leave a render request (see AGENTS.md).
