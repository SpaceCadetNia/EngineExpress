# Rubric: noise.noise2d implementations — v1

Conformance (range, determinism, seeding, continuity, feature size) is automatic; this rubric covers
what numbers miss. Judged on the standard field previews: a 512 px greyscale tile at frequency 1/32,
the same at 1/4 (close-up), and a 6-octave fbm.

| Criterion | 1 | 3 | 5 |
|---|---|---|---|
| grid | Lattice or diagonal structure obvious at a glance | Faint alignment visible on close inspection | No visible grid or preferred direction |
| isotropy | Features clearly stretched along axes or diagonals | Mild directional bias | Looks the same rotated by any angle |
| artefacts | Seams, discontinuities or flat plateaus | Occasional pinched or blobby spots | Clean everywhere |
| fbm-quality | Octaves line up into visible patterns | Natural with minor repetition | Natural at every scale |
| cost | (from metrics) slower than 2x the default | similar to the default | faster than the default |
