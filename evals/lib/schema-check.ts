/** Minimal JSON Schema check for MCP output shapes (tests and eval fixtures). */
type S = Record<string, unknown>;

/** The JSON Schema subset output-schemas.ts uses: type, properties, required, items, enum, additionalProperties. */
export function check(schema: S, value: unknown, path = '$'): string[] {
  const errs: string[] = [];
  const types = schema.type === undefined ? null : ([] as string[]).concat(schema.type as string | string[]);
  const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (types) {
    const ok = types.some((t) => t === actual || (t === 'integer' && typeof value === 'number' && Number.isInteger(value)));
    if (!ok) return [`${path}: expected ${types.join('|')}, got ${actual}`];
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) errs.push(`${path}: not in enum`);
  if (actual === 'object') {
    const v = value as S;
    for (const k of (schema.required as string[] | undefined) ?? []) if (!(k in v)) errs.push(`${path}.${k}: missing`);
    const props = (schema.properties as Record<string, S> | undefined) ?? {};
    for (const [k, sub] of Object.entries(v)) {
      if (sub === undefined) continue;
      if (props[k]) errs.push(...check(props[k], sub, `${path}.${k}`));
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') errs.push(...check(schema.additionalProperties as S, sub, `${path}.${k}`));
    }
  }
  if (actual === 'array' && schema.items) (value as unknown[]).forEach((x, i) => errs.push(...check(schema.items as S, x, `${path}[${i}]`)));
  return errs;
}
