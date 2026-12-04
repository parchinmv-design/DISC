import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Express, RequestHandler } from 'express';
import type { Server } from 'socket.io';
import { CHRONICLE_WEEK, type ChronicleCurrent, type ChronicleManagement } from '../../shared/chronicles.js';
import { currentUser } from './auth.js';
import { content, HttpError, id, route } from './http.js';
import { DatabaseChronicleStore, type ProgramRow } from './chronicle-store.js';
import { advanceChronicle } from './chronicle-cycle.js';
import { defaultChronicleTopics } from './chronicle-topics.js';
import { assertAllowed, isOwner } from './access.js';
import { audit } from './admin-auth.js';

const managementInput = z
  .object({
    version: z.number().int().positive(),
    topics: z.array(z.object({ title: content(160), description: content(1000) }).strict()).length(5),
  })
  .strict()
  .refine(
    ({ topics }) => new Set(topics.map((t) => t.title.normalize('NFC').toLocaleLowerCase('ru'))).size === 5,
    { message: 'Все пять тем должны отличаться.' },
  );

export class ChronicleService {
  constructor(
    private readonly store: DatabaseChronicleStore,
    private readonly now: () => number,
  ) {}
  private async program(): Promise<ProgramRow> {
    let program = await this.store.program();
    if (!program) {
      const db = this.store.db;
      // Dedicated publisher, never an existing person's identity. The random password is discarded.
      const password = await bcrypt.hash(randomBytes(48).toString('base64url'), 10);
      let name = 'Хроники CSID';
      while (await db.get('SELECT 1 FROM users WHERE username=?', [name]))
        name = `Хроники CSID ${randomBytes(3).toString('hex')}`;
      const publisher = await db.run('INSERT INTO users(username,password,bio,created_at) VALUES(?,?,?,?)', [
        name,
        password,
        'Обсуждения недели и память сообщества CSID.',
        new Date(this.now()).toISOString(),
      ]);
      await db.run('INSERT INTO chronicle_program(id,starts_at,publisher_id) VALUES(1,?,?)', [
        this.now(),
        publisher.lastID,
      ]);
      program = (await this.store.program())!;
    }
    return program;
  }
  async current(userId?: number): Promise<ChronicleCurrent> {
    return this.store.db.transaction(async () => {
      const program = await this.program();
      const now = this.now();
      const { current } = await advanceChronicle(this.store, program, now);
      return {
        serverNow: now,
        current: await this.store.snapshot(current, now, userId),
        canManage: await this.store.canManage(userId),
      };
    });
  }
  async tick() {
    return this.store.db.transaction(async () => {
      const program = await this.store.program();
      return program ? (await advanceChronicle(this.store, program, this.now())).changed : false;
    });
  }
  async suggestionWindow(userId: number) {
    return this.store.db.transaction(async () => {
      const program = await this.program();
      const now = this.now();
      const { current } = await advanceChronicle(this.store, program, now);
      return {
        serverNow: now,
        opensAt: current.voting_ends_at,
        closesAt: current.ends_at,
        suggestion:
          (await this.store.db.get<import('../../shared/chronicles.js').TopicSuggestion>(
            'SELECT id,round_id,user_id,title,description,created_at,status FROM chronicle_suggestions WHERE round_id=? AND user_id=?',
            [current.id, userId],
          )) ?? null,
      };
    });
  }
  async suggest(userId: number, body: unknown) {
    const input = z
      .object({ title: content(160).min(3), description: content(1000) })
      .strict()
      .parse(body);
    return this.store.db.transaction(async () => {
      const db = this.store.db;
      const now = this.now();
      await assertAllowed(db, userId, now, true);
      const { current } = await advanceChronicle(this.store, await this.program(), now);
      if (now < current.voting_ends_at || now >= current.ends_at)
        throw new HttpError(
          409,
          'Предложить тему можно после голосования, в течение 144 часов обсуждения.',
          'SUGGESTIONS_CLOSED',
        );
      const result = await db.run(
        `INSERT INTO chronicle_suggestions(id,round_id,user_id,title,description,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(round_id,user_id) DO NOTHING`,
        [randomUUID(), current.id, userId, input.title, input.description, now],
      );
      if (!result.changes)
        throw new HttpError(409, 'Вы уже предложили тему на этой неделе.', 'TOPIC_ALREADY_SUGGESTED');
      return { ok: true };
    });
  }
  async vote(roundId: number, optionId: number, userId: number) {
    return this.store.db.transaction(async () => {
      await assertAllowed(this.store.db, userId, this.now(), true);
      const program = await this.program();
      const now = this.now();
      const { current } = await advanceChronicle(this.store, program, now);
      if (current.id !== roundId || now >= current.voting_ends_at)
        throw new HttpError(
          409,
          'Голосование уже завершено. Посмотрите результаты и присоединяйтесь к обсуждению.',
          'VOTING_CLOSED',
        );
      if (
        !(await this.store.db.get('SELECT 1 FROM chronicle_options WHERE id=? AND round_id=?', [
          optionId,
          roundId,
        ]))
      )
        throw new HttpError(400, 'Выберите одну из пяти тем этого голосования.', 'INVALID_OPTION');
      await this.store.db.run(
        `INSERT INTO chronicle_votes(round_id,user_id,option_id) VALUES(?,?,?)
        ON CONFLICT(round_id,user_id) DO UPDATE SET option_id=excluded.option_id`,
        [roundId, userId, optionId],
      );
      return {
        serverNow: now,
        current: await this.store.snapshot(current, now, userId),
        canManage: await this.store.canManage(userId),
      };
    });
  }
  async archive(offset: number, limit: number, userId?: number) {
    await this.tick();
    return this.store.db.transaction(async () => {
      const now = this.now();
      const rows = await this.store.db.all<import('./chronicle-store.js').RoundRow>(
        'SELECT * FROM chronicle_rounds WHERE ends_at<=? ORDER BY ends_at DESC LIMIT ? OFFSET ?',
        [now, limit + 1, offset],
      );
      return {
        items: await Promise.all(rows.slice(0, limit).map((row) => this.store.snapshot(row, now, userId))),
        hasMore: rows.length > limit,
      };
    });
  }
  async management(userId: number): Promise<ChronicleManagement> {
    return this.store.db.transaction(async () => {
      await this.requireCurator(userId);
      const program = await this.program();
      const { current } = await advanceChronicle(this.store, program, this.now());
      const fresh = (await this.store.program())!;
      return this.managementView(fresh, current.cycle_index + 1);
    });
  }
  async updateManagement(userId: number, body: unknown) {
    const input = managementInput.parse(body);
    return this.store.db.transaction(async () => {
      await this.requireCurator(userId);
      const program = await this.program();
      const { current } = await advanceChronicle(this.store, program, this.now());
      const result = await this.store.db.run(
        `UPDATE chronicle_program SET next_topics=?,next_index=?,version=version+1
        WHERE id=1 AND version=?`,
        [JSON.stringify(input.topics), current.cycle_index + 1, input.version],
      );
      if (!result.changes)
        throw new HttpError(
          409,
          'План тем уже изменился. Обновите данные перед повторным сохранением.',
          'CHRONICLE_CONFLICT',
        );
      await audit(this.store.db, userId, 'chronicles.update', 'chronicles', null, this.now(), '', {
        version: input.version + 1,
      });
      return this.managementView((await this.store.program())!, current.cycle_index + 1);
    });
  }
  private managementView(program: ProgramRow, index: number): ChronicleManagement {
    const custom = Boolean(program.next_topics && program.next_index === index);
    return {
      version: program.version,
      nextStartsAt: program.starts_at + index * CHRONICLE_WEEK,
      topics: custom ? JSON.parse(program.next_topics!) : defaultChronicleTopics(index),
      custom,
    };
  }
  private async requireCurator(userId: number) {
    if (!(await this.store.canManage(userId)))
      throw new HttpError(403, 'Управление темами доступно кураторам хроник.', 'CURATOR_REQUIRED');
  }
}

export function configureChronicles(
  app: Express,
  service: ChronicleService,
  io: Server,
  optional: RequestHandler,
  required: RequestHandler,
  adminGuard: RequestHandler,
  db: import('./db.js').Database,
) {
  const managementGuard: RequestHandler = (req, res, next) =>
    required(req, res, (error) => {
      if (error) return next(error);
      void isOwner(db, currentUser(req).id)
        .then((owner) => (owner ? adminGuard(req, res, next) : next()))
        .catch(next);
    });
  app.get(
    '/api/me/topic-suggestion',
    required,
    route(async (req, res) => res.json(await service.suggestionWindow(currentUser(req).id))),
  );
  app.post(
    '/api/chronicles/topic-suggestions',
    required,
    route(async (req, res) => {
      await service.suggest(currentUser(req).id, req.body);
      res.status(201).json({ ok: true });
    }),
  );
  app.get(
    '/api/admin/topic-suggestions',
    adminGuard,
    route(async (req, res) => {
      const query = z
        .object({
          offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
          status: z.enum(['new', 'reviewed']).default('new'),
        })
        .parse(req.query);
      const items = await db.all(
        `SELECT s.id,s.round_id,s.user_id,s.title,s.description,s.created_at,s.status,u.username FROM chronicle_suggestions s JOIN users u ON u.id=s.user_id WHERE s.status=? ORDER BY s.created_at DESC,s.id LIMIT 20 OFFSET ?`,
        [query.status, query.offset],
      );
      const total = (await db.get<{ n: number }>(
        'SELECT COUNT(*) AS n FROM chronicle_suggestions WHERE status=?',
        [query.status],
      ))!.n;
      res.json({ items, total, limit: 20, offset: query.offset });
    }),
  );
  app.patch(
    '/api/admin/topic-suggestions/:id',
    adminGuard,
    route(async (req, res) => {
      const target = z.uuid().parse(req.params.id);
      const { status } = z
        .object({ status: z.enum(['new', 'reviewed']) })
        .strict()
        .parse(req.body);
      await db.transaction(async () => {
        const actor = currentUser(req).id;
        if (!(await isOwner(db, actor))) throw new HttpError(403, 'Доступ только владельцу сайта.');
        const result = await db.run('UPDATE chronicle_suggestions SET status=? WHERE id=?', [status, target]);
        if (!result.changes) throw new HttpError(404, 'Предложение не найдено.');
        await audit(db, actor, 'suggestion.review', 'chronicles', null, Date.now(), '', {
          suggestionId: target,
          status,
        });
      });
      res.json({ ok: true });
    }),
  );
  app.get(
    '/api/chronicles/current',
    optional,
    route(async (req, res) => res.json(await service.current(req.user?.id))),
  );
  app.get(
    '/api/chronicles',
    optional,
    route(async (req, res) => {
      const query = z
        .object({
          offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
          limit: z.coerce.number().int().min(1).max(50).default(12),
        })
        .parse(req.query);
      res.json(await service.archive(query.offset, query.limit, req.user?.id));
    }),
  );
  app.get(
    '/api/chronicles/manage',
    managementGuard,
    route(async (req, res) => res.json(await service.management(currentUser(req).id))),
  );
  app.patch(
    '/api/chronicles/manage',
    managementGuard,
    route(async (req, res) => res.json(await service.updateManagement(currentUser(req).id, req.body))),
  );
  app.post(
    '/api/chronicles/:id/vote',
    required,
    route(async (req, res) => {
      const input = z.object({ optionId: z.number().int().positive().safe() }).strict().parse(req.body);
      const result = await service.vote(id(req.params.id), input.optionId, currentUser(req).id);
      io.emit('chronicle_update');
      res.json(result);
    }),
  );
  app.get(
    '/api/admin/chronicles',
    adminGuard,
    route(async (req, res) => res.json(await service.management(currentUser(req).id))),
  );
  app.patch(
    '/api/admin/chronicles',
    adminGuard,
    route(async (req, res) => res.json(await service.updateManagement(currentUser(req).id, req.body))),
  );
}
