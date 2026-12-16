import * as path from 'path';
import express, { Request, Response } from 'express';
import multer from 'multer';
import { Uploader } from '../lib/express-uploader';

const app = express();

// multer parses the multipart body and places the files on req.files
const upload = multer({ dest: path.join(__dirname, 'tmp') });

app.post('/upload', upload.any(), (req: Request, res: Response) => {
  const uploader = new Uploader({
    validate: true,
    maxFileSize: 5 * 1024 * 1024,
    tmpDir: path.join(__dirname, 'tmp'),
    uploadDir: path.join(__dirname, 'public', 'files'),
    uploadUrl: '/files/',
  });

  uploader.uploadFile(req, (data: unknown) => {
    if (Array.isArray(data)) {
      res.json({ files: data });
    } else {
      res.json(data);
    }
  });
});

app.listen(3000, '127.0.0.1', () => {
  console.log('Listening on http://127.0.0.1:3000/upload');
});
