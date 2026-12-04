import type { Express, RequestHandler } from 'express';
import type {
  Achievement,
  Achievements,
  Rank,
  ReactionType,
  Reflexion,
  ReflectionStats,
  PrivacySettings,
  PublicProfile,
  User,
} from '../../shared/types.js';
import type { Database } from './db.js';
import { requireUser } from './dialogs.js';
import { HttpError, id, route } from './http.js';
import { userObjects } from './objects.js';
import type { SettingsService } from './settings.js';
import type { InvitationService } from './invitations.js';
import { listReflexions } from './reflexions.js';
import { avatarUrl } from './avatar-url.js';

async function count(db: Database, sql: string, userId: number): Promise<number> {
  return (await db.get<{ total: number }>(sql, [userId]))?.total ?? 0;
}
export async function interlocutors(db: Database, userId: number): Promise<User[]> {
  const rows = await db.all<User & { avatar_version: string | null }>(
    `SELECT DISTINCT u.id, u.username, u.role, u.avatar_version FROM dialog_requests dr JOIN users u
    ON u.id = CASE WHEN dr.from_user_id = ? THEN dr.to_user_id ELSE dr.from_user_id END
    WHERE (dr.from_user_id = ? OR dr.to_user_id = ?) AND dr.status = 'accepted' ORDER BY u.username`,
    [userId, userId, userId],
  );
  return rows.map(({ avatar_version, ...user }) => ({
    ...user,
    avatar_url: avatarUrl(user.id, avatar_version),
  }));
}
export function configureProfiles(
  app: Express,
  db: Database,
  optional: RequestHandler,
  settings: SettingsService,
  invitations: InvitationService,
) {
  async function visible(userId: number, viewerId: number | undefined, section: keyof PrivacySettings) {
    await requireUser(db, userId);
    if (viewerId !== userId && !(await settings.privacy(userId))[section])
      throw new HttpError(403, 'Пользователь скрыл этот раздел профиля.', 'PROFILE_SECTION_PRIVATE');
  }
  app.get(
    '/api/users/:id/profile',
    optional,
    route(async (req, res) => {
      const userId = id(req.params.id);
      const user = await requireUser(db, userId);
      const own = req.user?.id === userId;
      const privacy = await settings.privacy(userId);
      const visibility = {
        showPersonalInfo: own || privacy.showPersonalInfo,
        showAchievements: own || privacy.showAchievements,
        showReflexions: own || privacy.showReflexions,
        showInterlocutors: own || privacy.showInterlocutors,
      };
      const profile: PublicProfile = {
        id: user.id,
        username: user.username,
        role: user.role,
        avatar_url: user.avatar_url,
        visibility,
        relationship: own ? 'self' : req.user ? await invitations.relationship(req.user.id, userId) : 'none',
        invitations: await invitations.availability(userId),
      };
      if (visibility.showPersonalInfo) {
        profile.created_at = user.created_at;
        const details = (await db.get<{
          bio: string;
          philosophy: string;
          gender: 'male' | 'female' | null;
          interests: string;
        }>('SELECT bio,philosophy,gender,interests FROM users WHERE id = ?', [userId]))!;
        profile.bio = details.bio;
        profile.philosophy = details.philosophy;
        profile.gender = details.gender;
        profile.interests = JSON.parse(details.interests) as string[];
      }
      res.json(profile);
    }),
  );
  app.get(
    '/api/users/:id/objects',
    optional,
    route(async (req, res) => {
      const userId = id(req.params.id);
      await requireUser(db, userId);
      res.json(await userObjects(db, userId, req.user?.id));
    }),
  );
  app.get(
    '/api/users/:id/reflexions',
    optional,
    route(async (req, res) => {
      const userId = id(req.params.id);
      await visible(userId, req.user?.id, 'showReflexions');
      res.json(await listReflexions(db, 'author', userId, req.user?.id));
    }),
  );
  app.get(
    '/api/users/:id/interlocutors',
    optional,
    route(async (req, res) => {
      const userId = id(req.params.id);
      await visible(userId, req.user?.id, 'showInterlocutors');
      res.json(await interlocutors(db, userId));
    }),
  );
  app.get(
    '/api/users/:id/reflection',
    optional,
    route(async (req, res) => {
      const userId = id(req.params.id);
      await visible(userId, req.user?.id, 'showPersonalInfo');
      const [objects, reflexions, rows] = await Promise.all([
        count(db, 'SELECT COUNT(*) AS total FROM objects WHERE author_id = ?', userId),
        count(db, 'SELECT COUNT(*) AS total FROM reflexions WHERE author_id = ? AND removed=0', userId),
        db.all<{ type: ReactionType; count: number }>(
          'SELECT r.type, COUNT(*) AS count FROM reactions r JOIN objects o ON o.id = r.object_id WHERE o.author_id = ? GROUP BY r.type',
          [userId],
        ),
      ]);
      const stats: ReflectionStats = {
        objects_created: objects,
        reflexions_given: reflexions,
        reactions_received: Object.fromEntries(rows.map((row) => [row.type, row.count])),
      };
      res.json(stats);
    }),
  );
  app.get(
    '/api/users/:id/achievements',
    optional,
    route(async (req, res) => {
      const userId = id(req.params.id);
      await visible(userId, req.user?.id, 'showAchievements');
      const [objects, reflexions, reactions, people] = await Promise.all([
        count(db, 'SELECT COUNT(*) AS total FROM objects WHERE author_id = ?', userId),
        count(db, 'SELECT COUNT(*) AS total FROM reflexions WHERE author_id = ? AND removed=0', userId),
        count(db, 'SELECT COUNT(*) AS total FROM reactions WHERE user_id = ?', userId),
        interlocutors(db, userId),
      ]);
      const groups: { count: number; entries: [string, string, string, string, number][] }[] = [
        {
          count: objects,
          entries: [
            ['first_object', 'Первый шаг', 'Создать первое наблюдение', '🌱', 1],
            ['five_objects', 'Наблюдатель', 'Создать 5 наблюдений', '👁', 5],
            ['ten_objects', 'Хроникёр', 'Создать 10 наблюдений', '📖', 10],
            ['twenty_five_objects', 'Архивариус', 'Создать 25 наблюдений', '📚', 25],
          ],
        },
        {
          count: reflexions,
          entries: [
            ['first_reflexion', 'Первый отклик', 'Оставить первую рефлексию', '💬', 1],
            ['ten_reflexions', 'Собеседник', 'Оставить 10 рефлексий', '🗣', 10],
            ['twenty_five_reflexions', 'Диалогист', 'Оставить 25 рефлексий', '💭', 25],
            ['fifty_reflexions', 'Полемист', 'Оставить 50 рефлексий', '🗨', 50],
          ],
        },
        {
          count: reactions,
          entries: [
            ['first_reaction', 'Первое чувство', 'Оставить первую реакцию', '🌿', 1],
            ['ten_reactions', 'Осознанный', 'Оставить 10 реакций', '✨', 10],
            ['twenty_five_reactions', 'Чувствующий', 'Оставить 25 реакций', '💫', 25],
            ['fifty_reactions', 'Проницательный', 'Оставить 50 реакций', '🔮', 50],
          ],
        },
        {
          count: people.length,
          entries: [
            ['first_dialog', 'Первый диалог', 'Начать первый принятый диалог', '✉', 1],
            ['five_dialogs', 'Связующий', 'Начать 5 диалогов', '🤝', 5],
            ['ten_interlocutors', 'Общительный', 'Найти 10 собеседников', '👥', 10],
          ],
        },
      ];
      const achievements: Achievement[] = groups.flatMap((group) =>
        group.entries.map(([achievementId, title, desc, icon, threshold]) => ({
          id: achievementId,
          title,
          desc,
          icon,
          unlocked: group.count >= threshold,
        })),
      );
      const ranks: Rank[] = [
        { id: 'awakening', name: 'Пробуждение', minAchievements: 0, desc: 'Начало пути осознанности' },
        { id: 'body', name: 'Осознание тела', minAchievements: 3, desc: 'Понимание физических ощущений' },
        { id: 'thought', name: 'Осознание мыслей', minAchievements: 6, desc: 'Наблюдение за потоком мыслей' },
        { id: 'feeling', name: 'Осознание чувств', minAchievements: 9, desc: 'Глубокое понимание эмоций' },
        {
          id: 'motive',
          name: 'Осознание мотивов',
          minAchievements: 12,
          desc: 'Понимание собственных мотивов',
        },
        { id: 'presence', name: 'Глубокое присутствие', minAchievements: 15, desc: 'Присутствие в моменте' },
      ];
      const unlockedCount = achievements.filter((a) => a.unlocked).length;
      const response: Achievements = {
        achievements,
        unlockedCount,
        currentRank: ranks.filter((rank) => unlockedCount >= rank.minAchievements).at(-1)!,
        nextRank: ranks.find((rank) => unlockedCount < rank.minAchievements) ?? null,
      };
      res.json(response);
    }),
  );
}
