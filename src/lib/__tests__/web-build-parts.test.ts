import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../../..');
const parts = /^PARTS=\((.*)\)$/m.exec(readFileSync(join(root, 'web/scripts/skip-build.sh'), 'utf8'))![1].split(' ');

const code = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === '__tests__' || name === 'node_modules' || name.startsWith('.')) return [];
    return statSync(path).isDirectory() ? code(path) : /\.tsx?$/.test(name) ? [path] : [];
  });

describe('what the website is built from', () => {
  it('is all in the list that decides whether a new version is needed', () => {
    const missing = new Set<string>();
    const files = [...code(join(root, 'web/src')), ...parts.filter((p) => p.startsWith('src/')).flatMap((p) => (p.endsWith('.ts') ? [join(root, p)] : code(join(root, p))))];
    for (const file of files) {
      for (const [, from] of readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+|@\/[^'"]+)['"]/g)) {
        // "@/" is each project's own src folder.
        const own = relative(root, file).startsWith('web') ? 'web/src' : 'src';
        const target = relative(root, from.startsWith('@/') ? join(root, own, from.slice(2)) : resolve(dirname(file), from)).split(sep).join('/');
        if (!parts.some((p) => target === p || `${target}.ts` === p || target.startsWith(`${p}/`))) missing.add(`${relative(root, file)} → ${target}`);
      }
    }
    expect([...missing]).toEqual([]);
  });
});
