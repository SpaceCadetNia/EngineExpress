# Loading and navigation presentation

- Loading overlay appears before scene assembly and advances through real assembly stages.
- Browser remains responsive during CPU generation; an error produces a visible message.
- Minimap sits in the scene frame's bottom-left corner, including in a taller viewport.
- Relief, contours, water and the railway remain readable under the train position/heading marker.
- Marker follows the same rolling model as the train, freezes when paused, and resets on restart.
- Opening the full topo map and returning retains simulation time, seed and pause state.
- Map rendering works without WebGPU; layer controls remain keyboard accessible.
- Loading overlay and minimap do not contaminate clean headless scene captures.
