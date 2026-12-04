import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Database } from './db.js';

// Demo accounts deliberately have random, undisclosed passwords.
export async function seedDatabase(db: Database): Promise<void> {
  await db.exec('BEGIN IMMEDIATE');
  try {
    for (const table of ['users', 'objects', 'reflexions', 'reactions', 'dialog_requests', 'messages']) {
      const count = await db.get<{ total: number }>(`SELECT COUNT(*) AS total FROM ${table}`);
      if (count?.total) throw new Error('База данных не пуста. Демо-данные не добавлены.');
    }
    const names = ['Анна Тихонова', 'Михаил Лесной', 'Лера Север', 'Никита Орлов'];
    const userIds: number[] = [];
    for (const username of names) {
      const password = await bcrypt.hash(randomBytes(48).toString('hex'), 10);
      userIds.push(
        (await db.run('INSERT INTO users (username, password) VALUES (?, ?)', [username, password])).lastID,
      );
    }
    const entries = [
      {
        title: 'Утренний свет ничего не просит',
        description:
          'Сегодня солнце легло на край стола так точно, будто кто-то оставил там записку. Я отложила телефон. Десять минут ничего не происходило, и это оказалось самым ясным моментом утра.',
        tags: ['Повседневность', 'Внутренний мир'],
        artifacts: [{ title: 'Полоса света', description: 'На тёплой поверхности деревянного стола' }],
      },
      {
        title: 'Мы встречаемся в одних и тех же местах',
        description:
          'Каждый вторник человек в синем шарфе читает на остановке бумажную книгу. Мы ни разу не разговаривали. Но когда его не было сегодня, улица показалась немного другой. Как много связей существует без знакомства?',
        tags: ['Люди', 'Повседневность'],
        artifacts: [{ title: 'Синий шарф', description: 'Маленькая примета чужого распорядка' }],
      },
      {
        title: 'Красота незаконченного',
        description:
          'В мастерской увидела холст, на котором художник оставил только подмалёвок. Незакрашенные места работали сильнее готовых деталей. Подумала, что право остановиться тоже бывает частью замысла.',
        tags: ['Искусство'],
        artifacts: [{ title: 'Незакрашенный холст', description: 'Пространство для взгляда' }],
      },
      {
        title: 'Тишина между двумя сообщениями',
        description:
          'Написал другу длинный ответ, стёр его и спросил: «Как ты на самом деле?» Впервые за долгое время наш разговор перестал быть обменом новостями. Иногда нужно убрать слова, чтобы услышать человека.',
        tags: ['Люди', 'Внутренний мир'],
        artifacts: [],
      },
      {
        title: 'Город замедляется после дождя',
        description:
          'В лужах двор выглядел просторнее самого двора. Люди осторожно обходили отражения, не замечая их. Я пошла длинной дорогой домой: хотелось ещё немного побыть внутри этого другого города.',
        tags: ['Повседневность'],
        artifacts: [{ title: 'Отражение дома', description: 'Перевёрнутый фасад в неглубокой луже' }],
      },
      {
        title: 'У каждой вещи есть свой ритм',
        description:
          'Старая кофемолка у родителей работает медленно и слишком громко. Раньше это раздражало. Сегодня я заметила, как этот звук собирает всех на кухне ещё до первого глотка. Неудобство стало семейным сигналом.',
        tags: ['Повседневность', 'Люди'],
        artifacts: [{ title: 'Кофемолка', description: 'Предмет, который созывает людей' }],
      },
      {
        title: 'Пауза в музыке тоже звучит',
        description:
          'На концерте пианист задержал руки над клавишами после последнего аккорда. Зал ещё несколько секунд молчал. В этой общей паузе было больше согласия, чем в аплодисментах, которые последовали потом.',
        tags: ['Искусство', 'Люди'],
        artifacts: [],
      },
      {
        title: 'Что меняется, когда перестаёшь спешить',
        description:
          'Вышел на одну остановку раньше и заметил маленький сад, мимо которого ездил два года. Наверное, внимание не всегда нужно тренировать. Иногда ему достаточно дать немного времени.',
        tags: ['Внутренний мир', 'Повседневность'],
        artifacts: [{ title: 'Сад за оградой', description: 'Несколько яблонь между домами' }],
      },
    ];
    const objectIds: number[] = [];
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index]!;
      objectIds.push(
        (
          await db.run(
            `INSERT INTO objects (author_id, title, description, tags, artifacts, created_at) VALUES (?, ?, ?, ?, ?, datetime('now', ?))`,
            [
              userIds[index % userIds.length]!,
              entry.title,
              entry.description,
              JSON.stringify(entry.tags),
              JSON.stringify(entry.artifacts),
              `-${index * 5 + 1} hours`,
            ],
          )
        ).lastID,
      );
    }
    const reflections = [
      'Иногда самая точная мысль приходит, когда перестаёшь её искать.',
      'Узнаю это ощущение. Спасибо, что нашли для него слова.',
      'А если попробовать заметить это ещё раз завтра?',
      'Мне нравится, сколько пространства вы оставили для своего ответа.',
    ];
    for (let index = 0; index < objectIds.length; index++) {
      const objectId = objectIds[index]!;
      for (let j = 0; j < 2 + (index % 3); j++) {
        const userId = userIds[(index + j + 1) % userIds.length]!;
        await db.run('INSERT INTO reflexions (object_id, author_id, content) VALUES (?, ?, ?)', [
          objectId,
          userId,
          reflections[j % reflections.length]!,
        ]);
      }
      for (let j = 0; j < 1 + (index % 4); j++) {
        await db.run('INSERT INTO reactions (user_id, object_id, type) VALUES (?, ?, ?)', [
          userIds[j]!,
          objectId,
          j % 2 === 0 ? 'aware' : 'conceptual',
        ]);
      }
    }
    await db.exec('COMMIT');
  } catch (error) {
    await db.exec('ROLLBACK');
    throw error;
  }
}
