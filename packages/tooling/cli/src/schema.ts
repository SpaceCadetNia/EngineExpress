// A small JSON Schema validator: the subset EngineExpress schemas use (type, properties, required,
// additionalProperties, items, minItems, maxItems, enum, const, pattern, minLength, minimum, maximum,
// oneOf, anyOf, local $ref to #/$defs). Dependency-free so the gates run on a fresh clone, offline.
// If a schema needs more than this, add it here with a test rather than reaching for a library.

export interface SchemaError {
  path: string;
  message: string;
}

type Schema = Record<string, unknown>;

function typeOf(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}

function typeMatches(expected: string, actual: string): boolean {
  return expected === actual || (expected === 'number' && actual === 'integer');
}

function resolveRef(root: Schema, ref: string): Schema {
  if (!ref.startsWith('#/')) throw new Error(`schema: only local refs are supported, got "${ref}"`);
  let node: unknown = root;
  for (const part of ref.slice(2).split('/')) {
    node = (node as Record<string, unknown>)?.[part.replace(/~1/g, '/').replace(/~0/g, '~')];
    if (node === undefined) throw new Error(`schema: unresolved ref "${ref}"`);
  }
  return node as Schema;
}

export function validate(root: Schema, value: unknown): SchemaError[] {
  const errors: SchemaError[] = [];
  walk(root, root, value, '$', errors);
  return errors;
}

function walk(root: Schema, schema: Schema, value: unknown, path: string, errors: SchemaError[]): void {
  if (typeof schema.$ref === 'string') {
    walk(root, resolveRef(root, schema.$ref), value, path, errors);
    return;
  }
  const err = (message: string) => errors.push({ path, message });
  const actual = typeOf(value);

  if ('const' in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) {
    err(`must equal ${JSON.stringify(schema.const)}`);
    return;
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) {
    err(`must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}`);
    return;
  }
  if (typeof schema.type === 'string' && !typeMatches(schema.type, actual)) {
    err(`must be ${schema.type}, got ${actual}`);
    return;
  }

  for (const key of ['oneOf', 'anyOf'] as const) {
    const options = schema[key];
    if (!Array.isArray(options)) continue;
    const results = options.map((s) => {
      const sub: SchemaError[] = [];
      walk(root, s as Schema, value, path, sub);
      return sub;
    });
    const passing = results.filter((r) => r.length === 0).length;
    if (key === 'oneOf' && passing !== 1) {
      if (passing === 0) {
        // Report the closest option's errors: the one with the fewest problems.
        const best = results.reduce((a, b) => (b.length < a.length ? b : a));
        err(`matches none of the ${options.length} allowed shapes; closest: ${best.map((e) => `${e.path} ${e.message}`).join('; ')}`);
      } else err(`matches ${passing} shapes, must match exactly one`);
    }
    if (key === 'anyOf' && passing === 0) err('matches none of the allowed shapes');
  }

  if (actual === 'string') {
    const s = value as string;
    if (typeof schema.minLength === 'number' && s.length < schema.minLength) err(`must be at least ${schema.minLength} characters`);
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(s)) err(`must match /${schema.pattern}/`);
  }
  if (actual === 'number' || actual === 'integer') {
    const n = value as number;
    if (typeof schema.minimum === 'number' && n < schema.minimum) err(`must be >= ${schema.minimum}`);
    if (typeof schema.maximum === 'number' && n > schema.maximum) err(`must be <= ${schema.maximum}`);
  }
  if (actual === 'array') {
    const arr = value as unknown[];
    if (typeof schema.minItems === 'number' && arr.length < schema.minItems) err(`must have at least ${schema.minItems} items`);
    if (typeof schema.maxItems === 'number' && arr.length > schema.maxItems) err(`must have at most ${schema.maxItems} items`);
    if (schema.items && typeof schema.items === 'object') {
      arr.forEach((item, i) => walk(root, schema.items as Schema, item, `${path}[${i}]`, errors));
    }
  }
  if (actual === 'object') {
    const obj = value as Record<string, unknown>;
    const props = (schema.properties ?? {}) as Record<string, Schema>;
    if (Array.isArray(schema.required)) {
      for (const k of schema.required as string[]) if (!(k in obj)) err(`missing required "${k}"`);
    }
    for (const [k, v] of Object.entries(obj)) {
      if (k in props) walk(root, props[k] as Schema, v, `${path}.${k}`, errors);
      else if (schema.additionalProperties === false) err(`unexpected property "${k}"`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        walk(root, schema.additionalProperties as Schema, v, `${path}.${k}`, errors);
      }
    }
  }
}
