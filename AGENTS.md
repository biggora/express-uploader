# AGENTS.md — integrating `express-uploader`

Guide for AI agents (and humans) adding file uploads to **another** app with the npm package `express-uploader`. Working on this package itself? Read `CLAUDE.md` instead.

## What it is

`express-uploader` is local-disk file-upload middleware for Express, Connect, NestJS, Next.js (Pages Router) and TrinteJS. It takes files an upstream multipart parser (usually `multer`) already parsed, validates them, gives them a safe name, moves them to `uploadDir`, and can resize, crop and thumbnail images with GraphicsMagick. It does not parse `multipart/form-data` itself, and it does not talk to S3 or other cloud storage.

## Install

```bash
npm install express-uploader multer                  # Express / Connect
npm install express-uploader                         # NestJS (Nest peers: @nestjs/common @nestjs/core @nestjs/platform-express reflect-metadata)
npm install express-uploader multer next             # Next.js Pages Router
```

Requires Node.js >= 18. Types are bundled. Install the GraphicsMagick binary (`gm`) only if you enable `resize`, `crop` or `thumbnails`.

## Decision table

| Your app                               | Use                                                                                    | Import from             |
| -------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------- |
| Express, Connect                       | `new Uploader(opts)` + `multer(...).any()` + `await upload(req)`                       | `express-uploader`      |
| NestJS (`@nestjs/platform-express`)    | `UploaderModule.forRoot(opts)` + `UploaderService.upload(req)`                         | `express-uploader/nest` |
| Next.js **Pages Router** (`pages/api`) | `withUploader(opts)` (embeds multer)                                                   | `express-uploader/next` |
| Next.js App Router                     | **Not supported.** Pick another library.                                               | —                       |
| Fastify, Koa, Hono                     | Not supported. The core needs a request with `files`, `header()`, `on()` and `pipe()`. | —                       |
| TrinteJS                               | `uploader.uploadFile(req, cb)`; reply with Trinte's `res.send(body, headers, status)`  | `express-uploader`      |
| Cloud storage (S3, GCS)                | **Not supported.** Local disk only.                                                    | —                       |

## Recipes

### 1. Express + multer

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
  validate: true,
  maxFileSize: 5 * 1024 * 1024,
  acceptFileTypes: /\.(png|jpe?g|gif|pdf)$/i,
});

const app = express();
app.use('/files', express.static(uploadDir));

app.post('/upload', multer({ dest: tmpDir }).any(), async (req, res) => {
  const files = normalizeResult(await uploader.upload(req)); // never rejects
  res.status(files.every((f) => f.success) ? 201 : 400).json({ files });
});

app.listen(3000);
```

Create the `Uploader` once at startup, not per request. Callback form: `uploader.uploadFile(req, (data) => { const files = normalizeResult(data); ... })`.

### 2. NestJS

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
      validate: true,
      maxFileSize: 5 * 1024 * 1024,
    }),
  ],
  controllers: [UploadController],
})
export class AppModule {}
```

```ts
// upload.controller.ts
import { Controller, Post, Req, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request as ExpressRequest } from 'express';
import { normalizeResult } from 'express-uploader';
import { UploaderService } from 'express-uploader/nest';

@Controller('upload')
export class UploadController {
  constructor(private readonly uploader: UploaderService) {}

  @Post()
  @UseInterceptors(FilesInterceptor('files', 10))
  async handle(@Req() req: ExpressRequest) {
    return { files: normalizeResult(await this.uploader.upload(req)) };
  }
}
```

`UploaderModule.forRootAsync({ useFactory, inject, imports })` takes options from a config service. `UploaderService.upload` never rejects and returns the core result unchanged.

### 3. Next.js Pages Router

```ts
// pages/api/upload.ts
import { withUploader } from 'express-uploader/next';

export const config = { api: { bodyParser: false } }; // required: multer must own the stream

export default withUploader({
  uploadDir: './public/files',
  uploadUrl: '/files/',
  validate: true,
  maxFileSize: 5 * 1024 * 1024,
  multerLimits: { fileSize: 5 * 1024 * 1024 },
  fieldName: 'files', // omit to accept any field name
  onSuccess: (result, _req, res) => {
    res.status(201).json({ ok: true, result });
  },
  onError: (err, _req, res) => {
    res.status(400).json({ ok: false, error: err.message });
  },
});
```

Only `POST` and `PUT` are accepted; other methods get `405`. Omitted hooks default to `200` JSON on success and `500` JSON on error. `tmpDir` defaults to `os.tmpdir()/express-uploader`; `uploadDir` still needs to be set.

## Result shapes

| Request                                    | `done(result)` / `await upload(req)`                    | `normalizeResult(result)` |
| ------------------------------------------ | ------------------------------------------------------- | ------------------------- |
| Multipart parsed upstream (≥ 1 file)       | `UploadResult[]`, even for one file                     | same array                |
| Raw XHR stream (`req.xhr`, no `req.files`) | one `UploadResult` (`success: false` + `error` on fail) | `[result]`                |
| No files                                   | one `UploadResult`, `error: 'Not files found!'`         | `[result]`                |

```ts
interface UploadResult {
  originalName: string; // sanitized client name
  name: string; // stored name (may get a `_1` suffix on collision)
  size: number;
  type: string; // MIME from the parser; '' on the XHR path
  destinationDir: string;
  url: string; // uploadUrl + name
  thumbnails: string[]; // empty unless `thumbnails: true`
  thumbnailObj: { [size: string]: string }; // keys like '100_100' or '200'
  success?: boolean; // check this before using `url`
  error?: string;
}
```

Always check `success === true` per file. `normalizeResult` accepts `UploadResult | UploadResult[] | FileObject` and always returns `UploadResult[]`.

## Options cheat-sheet (top 10)

| Option               | Default                | Meaning                                                                            |
| -------------------- | ---------------------- | ---------------------------------------------------------------------------------- |
| `uploadDir`          | inside `node_modules`  | Where files are stored. **Always set** (absolute path).                            |
| `tmpDir`             | inside `node_modules`  | Temp dir for the XHR path (point multer's `dest` at the same dir). **Always set.** |
| `uploadUrl`          | `/files/`              | URL prefix for `UploadResult.url`.                                                 |
| `validate`           | `false`                | Turns on `minFileSize`, `maxFileSize`, `acceptFileTypes`. Off by default.          |
| `maxFileSize`        | `10000000` (≈ 10 MB)   | Per-file limit; only with `validate: true`.                                        |
| `acceptFileTypes`    | `/.+/i`                | File-name allow-list regex; only with `validate: true`.                            |
| `thumbnails`         | `false`                | Make thumbnails for images (needs `gm`).                                           |
| `thumbSizes`         | `[[100, 100]]`         | Numbers (width) or `[w, h]` tuples.                                                |
| `resize` / `newSize` | `false` / `[800, 600]` | Resize images while moving (needs `gm`).                                           |
| `maxPostSize`        | `11000000` (≈ 11 MB)   | Total bytes on the raw XHR path only.                                              |

Other options: `crop`, `coordinates`, `quality` (80), `thumbToSubDir`, `imageTypes`, `minFileSize` (1), `safeName` (true), `publicDir`, `debug`. Full table: `README.md` or `llms-full.txt`.

## Gotchas

- **Default directories are inside `node_modules`.** `tmpDir`, `publicDir`, `uploadDir` default to paths under the package folder. Always pass explicit absolute paths.
- **`validate` is `false` by default.** Size and type limits do nothing until you set `validate: true`.
- **GraphicsMagick (`gm` binary) is required** for `resize`, `crop` and `thumbnails`. Without it, image files fail with an error starting `GraphicsMagick not found`.
- **An upstream parser is required.** Put `multer(...)` (or similar) before the handler. Without it you get `Not files found!`.
- **Raw XHR path:** `req.xhr` is true and `req.files` is empty. The client sends the file as the request body with `x-file-name` and numeric `x-file-size` headers; otherwise `Invalid upload headers`. Do not put a body parser in front.
- **Form path always returns an array;** other paths return one object. Use `normalizeResult`.
- **`uploadUrl` only builds URLs.** Serve `uploadDir` yourself (e.g. `express.static`).
- **Next.js:** Pages Router only, and `bodyParser: false` is mandatory.
- **A failed thumbnail does not fail the upload;** the size is just missing from `thumbnails`.

## Security notes

- `safeName` (on by default) strips path prefixes and leading dots, and numbers collisions. This blocks `../` traversal and hidden files. Do not turn it off for untrusted input: with `safeName: false` the stored name comes from the temp file name instead of the client name.
- Set `validate: true`, `maxFileSize` and `acceptFileTypes` for any public endpoint. `acceptFileTypes` checks the file **name** only, not the content or MIME type; do not serve uploads from an executable or script-handling path.
- Also cap request size in the parser (`multer({ limits })`, or `multerLimits` in Next.js).
- Serve uploads from a dedicated directory outside your source tree, and require authentication before accepting uploads unless the endpoint is meant to be public.
- `removeFile(name)` sanitizes the name too, but pass only stored names (`UploadResult.name`), never raw user input you have not authorized.

## Troubleshooting

| Symptom                                              | Cause and fix                                                                                                                                                                                                                                                   |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `error: 'Not files found!'`                          | No parsed files on `req.files`. Add `multer(...).any()` (or `FilesInterceptor`) before the handler and send `multipart/form-data`. For raw streams, send `x-file-name` / `x-file-size` and make `req.xhr` true (`X-Requested-With: XMLHttpRequest` in Express). |
| `error` starts with `GraphicsMagick not found`       | Install GraphicsMagick so `gm version` works on the host, or disable `resize`, `crop` and `thumbnails`.                                                                                                                                                         |
| Files appear under `node_modules/express-uploader/…` | You did not set `uploadDir` / `tmpDir` / `publicDir`. Pass absolute paths. The constructor also prints a one-time warning.                                                                                                                                      |
| Oversized or wrong-type files are accepted           | `validate` is `false`. Set `validate: true`.                                                                                                                                                                                                                    |
| `File is too big` / `Filetype not allowed`           | Validation worked. Raise `maxFileSize` or widen `acceptFileTypes`.                                                                                                                                                                                              |
| `Invalid upload headers`                             | XHR path without a usable `x-file-name` or numeric `x-file-size`.                                                                                                                                                                                               |
| Next.js request hangs or body is empty               | Add `export const config = { api: { bodyParser: false } }` to the API route.                                                                                                                                                                                    |

## Mandatory start-of-work synchronization

Before every task, heartbeat, or resumed run, before editing files, installing dependencies, building, testing, or preparing a PR, run:

```bash
bash scripts/repo-sync-preflight.sh
```

The check refuses to continue with a dirty tree, fetches and prunes `origin`, determines the actual default branch, safely fast-forwards the default branch or merges the fresh default into a clean feature branch, and verifies that `origin/<default>` is an ancestor of `HEAD`. A failed fetch, missing default branch, conflict, or failed ancestry check is a hard stop. Do not use `reset --hard`, `git clean`, or force-push to bypass it. Record the emitted fetch timestamp, default SHA, HEAD SHA, and `ancestry=PASS` in the task/PR evidence. QA must reject work without this evidence and repeat the check before final handoff.
