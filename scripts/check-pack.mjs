// Packs the package, installs the tarball into a temp project and verifies
// that every entry point resolves, imports and typechecks for consumers.
import { execSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const tmp = mkdtempSync(join(tmpdir(), 'express-uploader-pack-'));
const projectDir = join(tmp, 'project');
const packDir = join(tmp, 'pack');
mkdirSync(projectDir);
mkdirSync(packDir);

const run = (cmd, cwd) => {
  console.log(`> ${cmd}`);
  return execSync(cmd, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    shell: true,
  });
};

const devDeps = [
  'typescript@^5',
  '@types/node@^22',
  '@types/express@^4',
  '@types/multer',
  'multer',
  'express',
  '@nestjs/common@^11',
  '@nestjs/core@^11',
  '@nestjs/platform-express@^11',
  'reflect-metadata',
  'rxjs',
  'next',
];

const checkTs = `import { Uploader } from 'express-uploader';
import type { UploaderOptions, UploadResult } from 'express-uploader';
import * as nest from 'express-uploader/nest';
import * as next from 'express-uploader/next';

const uploader = new Uploader({ uploadDir: './files', validate: true });
const opts: UploaderOptions = { thumbnails: true };
const onDone = (data: UploadResult[] | unknown): void => {
  void data;
};
void [uploader, opts, onDone, nest, next];
`;

let failed = false;
const fail = (msg) => {
  failed = true;
  console.error(`FAIL: ${msg}`);
};

try {
  run('npm run build', root);

  const packOut = run(`npm pack --ignore-scripts --pack-destination "${packDir}" --json`, root);
  const tarball = join(packDir, JSON.parse(packOut)[0].filename);

  // (d) tarball contents
  const files = JSON.parse(run('npm pack --ignore-scripts --dry-run --json', root))[0].files.map(
    (f) => f.path
  );
  const bad = files.filter(
    (f) =>
      f.startsWith('examples-dist') ||
      f.startsWith('tests-dist') ||
      (/\.ts$/.test(f) && !/\.d\.ts$/.test(f))
  );
  if (bad.length) fail(`unexpected files in tarball: ${bad.join(', ')}`);
  for (const doc of ['AGENTS.md', 'llms.txt', 'llms-full.txt']) {
    if (!files.includes(doc)) console.warn(`WARN: ${doc} is not included in the tarball`);
  }

  writeFileSync(
    join(projectDir, 'package.json'),
    JSON.stringify({ name: 'pack-check', version: '1.0.0', private: true })
  );
  run(`npm install --no-audit --no-fund "${tarball}"`, projectDir);
  run(`npm install --no-audit --no-fund --save-dev ${devDeps.join(' ')}`, projectDir);

  // (a) CommonJS resolution
  writeFileSync(
    join(projectDir, 'check.cjs'),
    `const assert = require('node:assert');
const root = require('express-uploader');
assert.strictEqual(typeof root, 'function', 'root export is not a function');
require('express-uploader/nest');
require('express-uploader/next');
`
  );
  run('node check.cjs', projectDir);

  // (b) ESM default import
  writeFileSync(
    join(projectDir, 'check.mjs'),
    `import assert from 'node:assert';
const mod = await import('express-uploader');
assert.strictEqual(typeof mod.default, 'function', 'default export is not a function');
`
  );
  run('node check.mjs', projectDir);

  // (c) TypeScript consumer
  writeFileSync(join(projectDir, 'check.ts'), checkTs);
  run(
    'npx tsc --noEmit --strict --skipLibCheck --moduleResolution node --module commonjs --esModuleInterop --experimentalDecorators --emitDecoratorMetadata check.ts',
    projectDir
  );
} catch (err) {
  if (err.stdout) console.error(String(err.stdout));
  fail(err instanceof Error ? err.message : String(err));
} finally {
  try {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (e) {
    console.warn(`WARN: could not remove ${tmp}: ${e.message}`);
  }
}

if (failed) process.exit(1);
console.log('check-pack: OK');
