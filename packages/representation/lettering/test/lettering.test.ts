import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MeshWriter, bounds, validateMesh } from '@ee/mesh';
import { FONT, textWidth, writeText } from '@ee/lettering';

test('every glyph stays near its cell and has strokes (except space)', () => {
  for (const [ch, g] of Object.entries(FONT)) {
    if (ch !== ' ') assert.ok(g.strokes.length > 0, ch);
    for (const s of g.strokes) for (const [x, y] of s) {
      assert.ok(x >= -0.05 && x <= g.width + 0.1, `${ch} x ${x}`);
      assert.ok(y >= -0.1 && y <= 1.05, `${ch} y ${y}`);
    }
  }
});

test('text builds a valid mesh of the right size, on the plane given', () => {
  const w = new MeshWriter().material('paint');
  writeText(w, 'PERE MARQUETTE 1225', { origin: [1, 2, 3], right: [0, 0, -1], up: [0, 1, 0], height: 0.4, align: 'center' });
  const m = w.build();
  assert.ok(validateMesh(m).pass);
  const b = bounds(m);
  const width = textWidth('PERE MARQUETTE 1225', 0.4);
  assert.ok(Math.abs(b.max[2] - b.min[2] - width) < 0.1, `width ${(b.max[2] - b.min[2]).toFixed(2)} vs ${width.toFixed(2)}`);
  assert.ok(b.max[1] - b.min[1] < 0.5 && b.min[1] > 1.9, 'cap height on the plane');
  assert.ok(b.min[0] >= 1 - 1e-6 && b.max[0] < 1.01, 'stands just off the surface along the normal');
  assert.throws(() => writeText(new MeshWriter(), '€', { origin: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], height: 1 }), /no glyph/);
});
