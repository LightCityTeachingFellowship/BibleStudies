import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const temp = await mkdtemp(join(tmpdir(), 'lightcity-optimize-'));
try {
  const root = join(temp, '_site');
  for (const folder of ['v2', 'script', 'style']) await mkdir(join(root, folder), { recursive: true });
  const scoped = '@scope (#view [data-study-body]) { h1 { background: yellow; } }\n';
  await writeFile(join(root, 'v2', 'scoped.css'), scoped);
  await writeFile(join(root, 'v2', 'regular.css'), 'h1 { color: red; }\n');
  execFileSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'optimize.mjs'), root]);
  assert.equal(await readFile(join(root, 'v2', 'scoped.css'), 'utf8'), scoped);
  assert.equal(await readFile(join(root, 'v2', 'regular.css'), 'utf8'), 'h1{color:red}');
  console.log('PASS: scoped styles remain intact and ordinary styles are optimized.');
} finally { await rm(temp, { recursive: true, force: true }); }
