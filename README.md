[![npm version](https://img.shields.io/npm/v/express-uploader.svg)](https://www.npmjs.com/package/express-uploader)
[![CI](https://img.shields.io/github/actions/workflow/status/biggora/express-uploader/unit-tests.yml?branch=master)](https://github.com/biggora/express-uploader/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

# express-uploader

File-upload middleware for **Express, Connect, NestJS, Next.js (Pages Router) and TrinteJS**, written in TypeScript. It takes files that an upstream multipart parser such as [`multer`](https://www.npmjs.com/package/multer) has already saved to a temp directory, then validates them, gives them a safe name, moves them into your upload directory and, optionally, resizes, crops and makes thumbnails of images with [GraphicsMagick](http://www.graphicsmagick.org/). It also accepts raw XHR streams. Use it with callbacks or `await uploader.upload(req)`.

> Using an AI coding agent? Point it at [`AGENTS.md`](AGENTS.md) (integration guide) or [`llms-full.txt`](llms-full.txt) (single-page reference). Both ship in the npm package.

## When to use it — and when not

Use it when:

- You run Express, Connect, NestJS (Express platform), Next.js Pages Router or TrinteJS and want files stored on **local disk** with safe names, size/type checks and optional image processing.
- You already use, or are happy to add, a multipart parser such as `multer`.

Do **not** use it when:

- You need S3, GCS, Azure or any other cloud storage. This package only writes to a local directory.
- You use the Next.js **App Router**. Only the Pages Router is supported.
- You want it to parse `multipart/form-data` itself. It does not; an upstream parser must populate `req.files`. The one exception is the raw XHR stream path, where the request body is the file itself.
- You need image processing but cannot install the GraphicsMagick `gm` binary. Plain uploads work without it; resize, crop and thumbnails do not.

## Installation

```bash
npm install express-uploader
npm install multer       # or any parser that fills req.files
```

The package ships with TypeScript declarations (`dist/index.d.ts`) — no separate `@types/...` install is required.

## Requirements

- Node.js `>= 18.0.0`
- An upstream multipart parser on `req.files` (e.g. [`multer`](https://www.npmjs.com/package/multer)) for form uploads, or an XHR client setting `x-file-name` / `x-file-size` headers for streaming uploads.
- [GraphicsMagick](http://www.graphicsmagick.org/) (the `gm` CLI binary) on the host — only required if `resize`, `crop`, or `thumbnails` is enabled. Without it, image files fail with an error that starts with `GraphicsMagick not found`.

## Quick start (Express + multer)

```ts
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import Uploader, { normalizeResult } from 'express-uploader';

const tmpDir = path.join(__dirname, 'tmp');
const uploadDir = path.join(__dirname, 'public', 'files');

const uploader = new Uploader({
  tmpDir,
  uploadDir,
  uploadUrl: '/files/',
  validate: true, // without this, the size and type limits below are NOT enforced
  maxFileSize: 5 * 1024 * 1024,
  acceptFileTypes: /\.(png|jpe?g|gif|pdf)$/i,
});

const app = express();
app.use('/files', express.static(uploadDir));

app.post('/upload', multer({ dest: tmpDir }).any(), async (req, res) => {
  const files = normalizeResult(await uploader.upload(req));
  res.status(files.every((f) => f.success) ? 201 : 400).json({ files });
});

app.listen(3000);
```

- `uploader.upload(req)` returns a Promise that **never rejects**. Failures appear as `success: false` plus an `error` string on each result.
- `normalizeResult(...)` always returns an array, so you do not need to check the result shape yourself (see [Result shapes](#result-shapes)).
- Always pass `tmpDir` and `uploadDir` explicitly (see [Gotchas](#gotchas)).

The same flow with the callback API:

```ts
app.post('/upload', multer({ dest: tmpDir }).any(), (req, res) => {
  uploader.uploadFile(req, (data) => {
    const files = normalizeResult(data);
    res.status(files.every((f) => f.success) ? 201 : 400).json({ files });
  });
});
```

## Gotchas

- **Default directories are inside `node_modules`.** `tmpDir`, `publicDir` and `uploadDir` default to paths under the package folder (`<package>/dist/lib/tmp`, `.../public`, `.../public/files`). Files written there vanish on reinstall. Always pass explicit absolute paths. The constructor logs a one-time `console.warn` when it falls back to them inside `node_modules`.
- **`validate` is `false` by default**, so `minFileSize`, `maxFileSize` and `acceptFileTypes` are **off** until you set `validate: true`. `acceptFileTypes` tests the file _name_ only, not its content or MIME type.
- **Limits are layered.** `maxPostSize` applies only to the raw XHR stream path. On the form path, cap request size in your multipart parser too (e.g. multer `limits`).
- **GraphicsMagick is required for image processing.** `resize`, `crop` and `thumbnails` need the `gm` binary on the host. When it is missing, each matching image result has `success: false` and an `error` that starts with `GraphicsMagick not found`. Non-image files are not affected.
- **A failed thumbnail does not fail the upload.** The original file is stored and the failed size is missing from `thumbnails`.
- **Raw XHR path.** It runs when `req.xhr` is true and `req.files` is empty. The client sends the file bytes as the request body with `x-file-name` and a numeric `x-file-size` header. Missing or invalid headers give `error: 'Invalid upload headers'`. Do not put a body parser in front of this path.
- **The form path always yields an array.** Even one file gives `UploadResult[]`. The other paths yield one object. Use `normalizeResult` to avoid branching.
- **`safeName: false` changes where the name comes from.** The stored name is then the temp file's name, not the client's name. With `multer({ dest })` that is a random id. Leave `safeName` on unless you handle naming yourself.

## Usage

### Result shapes

| Request                                                                 | Callback `done(result)` / `await uploader.upload(req)`                     | `normalizeResult(result)`   |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------- |
| Multipart parsed upstream, `req.files` has ≥ 1 file                     | `UploadResult[]` (one per file, even for one file)                         | same array                  |
| Raw XHR stream (`req.xhr` true, `req.files` empty)                      | single `UploadResult`; `success: false` + `error` on bad headers or size   | `[result]`                  |
| No files in the request                                                 | single `UploadResult` with `error: 'Not files found!'`                     | `[result]`                  |
| `uploadDir` cannot be read                                              | single `UploadResult` with `error: 'Error accessing upload directory'`     | `[result]`                  |
| `UploaderService.upload(req)` (NestJS) or `onSuccess(result)` (Next.js) | same as the callback; typed `UploadResult[] \| UploadResult \| FileObject` | `[...]` (accepts all three) |

Each `UploadResult` has `originalName`, `name`, `size`, `type`, `destinationDir`, `url`, `thumbnails`, `thumbnailObj`, `success` and `error`. Check `success === true` before using `url`. Per-file error strings include `File is too small`, `File is too big`, `Filetype not allowed`, `Image processing failed.` and `GraphicsMagick not found...`.

### Promise API and `normalizeResult`

```ts
import Uploader, { normalizeResult } from 'express-uploader';
import type { UploadResult } from 'express-uploader';

const uploader = new Uploader({ uploadDir: '/srv/app/public/files', tmpDir: '/srv/app/tmp' });

// `req` is a request whose files multer has already parsed.
const result = await uploader.upload(req); // UploadResult | UploadResult[], never rejects
const files: UploadResult[] = normalizeResult(result);
const urls = files.filter((f) => f.success).map((f) => f.url);
```

### TrinteJS only

> This example uses TrinteJS's `res.send(body, headers, status)` signature. It is **not valid in Express**; use `res.json(...)` there, as shown above.

```js
// config/routes.js (TrinteJS)
var Uploader = require('express-uploader');

module.exports = function routes(map) {
  map.all('/upload', function (req, res, next) {
    var uploader = new Uploader({
      debug: true,
      validate: true,
      thumbnails: true,
      thumbToSubDir: true,
      tmpDir: __dirname + '/tmp',
      publicDir: __dirname + '/public',
      uploadDir: __dirname + '/public/files',
      uploadUrl: '/files/',
      thumbSizes: [140, [100, 100]],
    });
    uploader.uploadFile(req, function (data) {
      res.send(JSON.stringify(data), { 'Content-Type': 'text/plain' }, 200);
    });
  });
};
```

### NestJS (Express platform)

The `express-uploader/nest` subpath exports a `DynamicModule` and an injectable `UploaderService` that wraps the core's callback API in a Promise. The adapter targets `@nestjs/platform-express` only.

Install the Nest peers alongside the package:

```bash
npm install @nestjs/common @nestjs/core @nestjs/platform-express reflect-metadata
```

Register the module:

```ts
// app.module.ts
import { Module } from '@nestjs/common';
import { UploaderModule } from 'express-uploader/nest';
import { UploadController } from './upload.controller';

@Module({
  imports: [
    UploaderModule.forRoot({
      tmpDir: '/tmp/uploads',
      uploadDir: '/var/www/files',
      uploadUrl: '/files/',
      thumbnails: true,
      thumbSizes: [[100, 100], 200],
    }),
  ],
  controllers: [UploadController],
})
export class AppModule {}
```

Use it from a controller — multer is wired the standard Nest way via `FilesInterceptor`:

```ts
// upload.controller.ts
import { Controller, Post, Req, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request as ExpressRequest } from 'express';
import { UploaderService } from 'express-uploader/nest';

@Controller('upload')
export class UploadController {
  constructor(private readonly uploader: UploaderService) {}

  @Post()
  @UseInterceptors(FilesInterceptor('files', 10))
  async handle(@Req() req: ExpressRequest) {
    return this.uploader.upload(req);
  }
}
```

`UploaderService.upload(req)` returns a Promise that **never rejects** — per-file errors surface as `success: false` on each `UploadResult`, matching the core's contract. The result is passed through unchanged (array on the form path, single object otherwise); wrap it in `normalizeResult` from `express-uploader` if you want an array.

`UploaderModule.forRootAsync({ useFactory, inject, imports })` is also available for config-driven setups.

### Next.js (Pages Router)

The `express-uploader/next` subpath exports a `withUploader(options)` HOF that returns a `NextApiHandler`. It embeds multer, shims `req.xhr` / `req.header()`, and exposes `onSuccess` / `onError` hooks. **App Router is not supported.**

Install the Next peers:

```bash
npm install next multer
```

Create the API route:

```ts
// pages/api/upload.ts
import { withUploader } from 'express-uploader/next';

export const config = {
  api: { bodyParser: false }, // multer must own the request stream
};

export default withUploader({
  uploadDir: './public/files',
  uploadUrl: '/files/',
  thumbnails: true,
  thumbSizes: [[100, 100]],
  multerLimits: { fileSize: 10 * 1024 * 1024 },
  fieldName: 'files', // omit to accept any field name
  onSuccess: (result, _req, res) => {
    res.status(201).json({ ok: true, result });
  },
  onError: (err, _req, res) => {
    res.status(400).json({ ok: false, error: err.message });
  },
});
```

Defaults when hooks are omitted: `200` JSON on success, `500` JSON on pipeline error. `GET` (and anything other than `POST`/`PUT`) returns `405` with an `Allow: POST, PUT` header.

`tmpDir` defaults to `os.tmpdir()/express-uploader` if not provided — the core's default would point inside `node_modules`, which is read-only on most serverless deploys. `uploadDir` still defaults inside the package, so set it.

### Removing files

```js
uploader.removeFile('avatar.txt', () => {
  // file at uploadDir/avatar.txt has been deleted (if it existed)
});
```

`removeFile` runs the same name sanitization as uploads, so `..` traversal and absolute paths are rejected.

## Options

Pass any of these to `new Uploader(options)`; they are shallow-merged over the defaults.

| Name            | Type    | Default                                   | Description                                                                                                                                 |
| --------------- | ------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| debug           | boolean | `false`                                   | Enable verbose logging via `console.log`.                                                                                                   |
| safeName        | boolean | `true`                                    | Sanitize names and number collisions (`name_1.ext`). When `false`, the stored name is the temp file's name, not the client's (see Gotchas). |
| validate        | boolean | `false`                                   | Enforce `minFileSize` / `maxFileSize` / `acceptFileTypes`. **Limits are off unless this is `true`.**                                        |
| quality         | number  | `80`                                      | Quality (0–100) used when resizing/cropping, and for single-number thumbnails.                                                              |
| thumbnails      | boolean | `false`                                   | Generate thumbnails for image uploads (needs GraphicsMagick).                                                                               |
| thumbToSubDir   | boolean | `false`                                   | When `true`, thumbnails go to `uploadDir/<WxH>/<name>`; otherwise to `uploadDir/thumb_<WxH>_<name>`.                                        |
| tmpDir          | string  | `<package>/dist/lib/tmp`                  | Temp directory (XHR streaming). Created if missing. **Set it explicitly** — the default is inside `node_modules`.                           |
| publicDir       | string  | `<package>/dist/lib/public`               | Public root. Created if missing. **Set it explicitly.**                                                                                     |
| uploadDir       | string  | `<package>/dist/lib/public/files`         | Final destination directory. Created if missing. **Set it explicitly.**                                                                     |
| uploadUrl       | string  | `/files/`                                 | URL prefix used to build `UploadResult.url`. A trailing `/` is added automatically.                                                         |
| maxPostSize     | integer | `11000000` (≈ 11 MB)                      | Maximum total bytes on the raw XHR streaming path only. A falsy value disables the limit.                                                   |
| minFileSize     | integer | `1`                                       | Minimum bytes per file, checked when `validate` is on.                                                                                      |
| maxFileSize     | integer | `10000000` (≈ 10 MB)                      | Maximum bytes per file, checked when `validate` is on. A falsy value disables the limit.                                                    |
| acceptFileTypes | RegExp  | `/.+/i`                                   | Allow-list regex tested against the file name when `validate` is on.                                                                        |
| imageTypes      | RegExp  | `/\.(gif\|jpe?g\|png)$/i`                 | File-name regex deciding which files count as images for GraphicsMagick (resize, crop, thumbnails).                                         |
| inlineFileTypes | RegExp  | `/\.(gif\|jpe?g\|png)$/i`                 | Marks files displayable inline. Not used by the middleware itself.                                                                          |
| thumbSizes      | array   | `[[100, 100]]`                            | Thumbnail sizes. Each entry is a number (width only) or `[width, height]`.                                                                  |
| resize          | boolean | `false`                                   | Resize images to `newSize` while moving them (needs GraphicsMagick).                                                                        |
| newSize         | tuple   | `[800, 600]`                              | Target `[width, height]` for `resize`. A height of `0` scales by width only.                                                                |
| crop            | boolean | `false`                                   | Crop images using `coordinates` while moving them (needs GraphicsMagick). Ignored when `resize` is on.                                      |
| coordinates     | object  | `{ width: 800, height: 600, x: 0, y: 0 }` | Crop region in pixels for `crop`.                                                                                                           |
| osSep           | string  | _(none)_                                  | _Deprecated and unused._ Paths use Node's `path` module.                                                                                    |

## In the Wild

The following projects use express-uploader.

If you are using express-uploader in a project, app, or module, get on the list below
by getting in touch or submitting a pull request with changes to the README.

## Development

For development, after cloning the repository, install dependencies and run the
test suite:

    $ npm ci
    $ npm test

The default test command runs `vitest run`.

Useful maintainer commands:

    $ npm run build
    $ npm run example          # build, then start the example server on 127.0.0.1:3000
    $ npm run lint
    $ npm run typecheck
    $ npm run check:pack       # pack, install the tarball in a temp project, verify entry points

Contributors: see [`CLAUDE.md`](CLAUDE.md).

## License

[MIT](LICENSE) © Aleksejs Gordejevs and contributors.
