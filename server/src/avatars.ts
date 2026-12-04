import express, { type Express, type RequestHandler } from 'express';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import type { AccountService } from './accounts.js';
import { currentUser } from './auth.js';
import type { Database } from './db.js';
import { HttpError, id, route } from './http.js';

interface AvatarImage {
  data: Buffer;
  version: string;
}
export interface AvatarStore {
  read(userId: number, version: string): Promise<AvatarImage | undefined>;
  write(userId: number, image: AvatarImage | null): Promise<void>;
}
export class DatabaseAvatarStore implements AvatarStore {
  constructor(private readonly db: Database) {}
  async read(userId: number, version: string) {
    return this.db.get<AvatarImage>(
      'SELECT avatar_data AS data, avatar_version AS version FROM users WHERE id = ? AND avatar_version = ? AND avatar_data IS NOT NULL',
      [userId, version],
    );
  }
  async write(userId: number, image: AvatarImage | null) {
    const result = await this.db.run('UPDATE users SET avatar_data = ?, avatar_version = ? WHERE id = ?', [
      image?.data ?? null,
      image?.version ?? null,
      userId,
    ]);
    if (!result.changes) throw new HttpError(404, 'Пользователь не найден.');
  }
}
const formats = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp' } as const;
function matchesSignature(data: Buffer, format: string) {
  if (format === 'png') return data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (format === 'jpeg') return data[0] === 255 && data[1] === 216 && data[2] === 255;
  return data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
}
export class AvatarService {
  constructor(private readonly store: AvatarStore) {}
  async save(userId: number, input: Buffer, mime: string) {
    const format = formats[mime as keyof typeof formats];
    if (!format) throw new HttpError(415, 'Выберите изображение JPEG, PNG или WebP.', 'AVATAR_FORMAT');
    if (!Buffer.isBuffer(input) || !input.length || !matchesSignature(input, format))
      throw new HttpError(400, 'Не удалось прочитать изображение. Выберите другой файл.', 'AVATAR_INVALID');
    let data: Buffer;
    try {
      const image = sharp(input, { limitInputPixels: 20_000_000, failOn: 'warning' });
      const metadata = await image.metadata();
      if (metadata.format !== format || (metadata.pages ?? 1) > 1) throw new Error('Unsupported image');
      // Decode and encode a single static image; orientation is applied and metadata is stripped.
      data = await image
        .rotate()
        .resize(512, 512, { fit: 'cover', position: 'centre' })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new HttpError(
        400,
        'Изображение повреждено или слишком большое. Максимум — 20 мегапикселей.',
        'AVATAR_INVALID',
      );
    }
    await this.store.write(userId, { data, version: createHash('sha256').update(data).digest('hex') });
  }
  remove(userId: number) {
    return this.store.write(userId, null);
  }
}
export function configureAvatars(
  app: Express,
  required: RequestHandler,
  accounts: AccountService,
  store: AvatarStore,
) {
  const service = new AvatarService(store);
  app.get(
    '/api/avatars/:id/:version',
    route(async (req, res) => {
      const userId = id(req.params.id);
      const version = req.params.version as string;
      if (!/^[a-f0-9]{64}$/.test(version)) throw new HttpError(404, 'Аватарка не найдена.');
      const image = await store.read(userId, version);
      if (!image) throw new HttpError(404, 'Аватарка не найдена.');
      res.set({
        'Content-Type': 'image/webp',
        'Cache-Control': 'public, max-age=31536000, immutable',
        ETag: `"${version}"`,
      });
      res.send(image.data);
    }),
  );
  app.put(
    '/api/me/avatar',
    required,
    express.raw({ type: Object.keys(formats), limit: '5mb', inflate: false }),
    route(async (req, res) => {
      const userId = currentUser(req).id;
      await service.save(
        userId,
        req.body as Buffer,
        req.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '',
      );
      res.json(await accounts.get(userId));
    }),
  );
  app.delete(
    '/api/me/avatar',
    required,
    route(async (req, res) => {
      const userId = currentUser(req).id;
      await service.remove(userId);
      res.json(await accounts.get(userId));
    }),
  );
}
