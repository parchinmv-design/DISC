const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());

// Простой rate limiting
const rateLimit = new Map();
const RATE_LIMIT_WINDOW = 60000; // 1 минута
const RATE_LIMIT_MAX = 100; // максимум 100 запросов в минуту

app.use((req, res, next) => {
  const ip = req.ip;
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW;

  if (!rateLimit.has(ip)) {
    rateLimit.set(ip, []);
  }

  const requests = rateLimit.get(ip).filter(time => time > windowStart);
  requests.push(now);
  rateLimit.set(ip, requests);

  if (requests.length > RATE_LIMIT_MAX) {
    return res.status(429).json({ error: 'Too many requests' });
  }

  next();
});

// Логирование ошибок
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const JWT_SECRET = process.env.JWT_SECRET || 'disc-mvp-secret-dev-only';

// 5 философских реакций
const REACTIONS = {
  aware: { label: 'Осознанно', score: 1 },
  chaotic: { label: 'Хаотично', score: -1 },
  conceptual: { label: 'Концептуально', score: 0 },
  monotonous: { label: 'Однообразно', score: 0 },
  insane: { label: 'Безумно', score: 0 }
};

// Auth middleware
const auth = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
};

// Optional auth — для гостевого режима
const optionalAuth = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (token) {
    try {
      req.user = jwt.verify(token, JWT_SECRET);
    } catch {
      // Токен невалиден, но это ок для гостя
    }
  }
  next();
};

// Register
app.post('/api/auth/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  if (username.length < 3) return res.status(400).json({ error: 'Username must be at least 3 characters' });
  if (username.length > 30) return res.status(400).json({ error: 'Username must be at most 30 characters' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  if (password.length > 100) return res.status(400).json({ error: 'Password must be at most 100 characters' });

  const hash = await bcrypt.hash(password, 10);
  db.run('INSERT INTO users (username, password) VALUES (?, ?)', [username, hash], function(err) {
    if (err) return res.status(409).json({ error: 'Username already exists' });
    const token = jwt.sign({ id: this.lastID, username }, JWT_SECRET);
    res.json({ token, user: { id: this.lastID, username, role: 'newcomer' } });
  });
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
    if (!user || !await bcrypt.compare(password, user.password)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET);
    res.json({ token, user: { id: user.id, username: user.username, role: user.role } });
  });
});

// Get current user
app.get('/api/auth/me', auth, (req, res) => {
  db.get('SELECT id, username, role, created_at FROM users WHERE id = ?', [req.user.id], (err, user) => {
    res.json(user);
  });
});

// Get all objects (объекты наблюдения) — публичный для гостей
app.get('/api/objects', optionalAuth, (req, res) => {
  db.all(`
    SELECT o.*, u.username as author_name,
      (SELECT COUNT(*) FROM reflexions r WHERE r.object_id = o.id) as reflexion_count
    FROM objects o
    JOIN users u ON o.author_id = u.id
    ORDER BY o.created_at DESC
  `, [], (err, objects) => {
    if (err) return res.status(500).json({ error: err.message });

    // Получаем реакции для всех объектов
    db.all(`
      SELECT object_id, type, COUNT(*) as count
      FROM reactions
      GROUP BY object_id, type
    `, [], (err, reactionRows) => {
      // Группируем реакции по object_id
      const reactionsByObject = {};
      reactionRows.forEach(r => {
        if (!reactionsByObject[r.object_id]) reactionsByObject[r.object_id] = {};
        reactionsByObject[r.object_id][r.type] = r.count;
      });

      res.json(objects.map(o => ({
        ...o,
        artifacts: JSON.parse(o.artifacts || '[]'),
        reactions: reactionsByObject[o.id] || {}
      })));
    });
  });
});

// Get single object — публичный для гостей
app.get('/api/objects/:id', optionalAuth, (req, res) => {
  db.get(`
    SELECT o.*, u.username as author_name
    FROM objects o
    JOIN users u ON o.author_id = u.id
    WHERE o.id = ?
  `, [req.params.id], (err, obj) => {
    if (!obj) return res.status(404).json({ error: 'Not found' });
    obj.artifacts = JSON.parse(obj.artifacts || '[]');

    db.all(`
      SELECT r.*, u.username as author_name
      FROM reflexions r
      JOIN users u ON r.author_id = u.id
      WHERE r.object_id = ?
      ORDER BY r.created_at DESC
    `, [req.params.id], (err, reflexions) => {
      res.json({ ...obj, reflexions });
    });
  });
});

// Create object (объект наблюдения)
app.post('/api/objects', auth, (req, res) => {
  const { title, description, artifacts, tags } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: 'Title is required' });
  if (title.length > 200) return res.status(400).json({ error: 'Title must be at most 200 characters' });
  if (description && description.length > 2000) return res.status(400).json({ error: 'Description must be at most 2000 characters' });

  const artifactsJson = JSON.stringify(artifacts || []);
  const tagsJson = JSON.stringify(tags || []);

  db.run(
    'INSERT INTO objects (author_id, title, description, artifacts, tags) VALUES (?, ?, ?, ?, ?)',
    [req.user.id, title.trim(), description || '', artifactsJson, tagsJson],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      const obj = {
        id: this.lastID,
        author_id: req.user.id,
        title: title.trim(),
        description: description || '',
        artifacts: artifacts || [],
        tags: tags || [],
        author_name: req.user.username
      };
      io.emit('new_object', obj);
      res.json(obj);
    }
  );
});

// Add reflexion (рефлексия — комментарий)
app.post('/api/objects/:id/reflexions', auth, (req, res) => {
  const { content } = req.body;
  if (!content || !content.trim()) return res.status(400).json({ error: 'Content is required' });
  if (content.length > 1000) return res.status(400).json({ error: 'Content must be at most 1000 characters' });

  db.run(
    'INSERT INTO reflexions (object_id, author_id, content) VALUES (?, ?, ?)',
    [req.params.id, req.user.id, content.trim()],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      const reflexion = {
        id: this.lastID,
        object_id: parseInt(req.params.id),
        author_id: req.user.id,
        content: content.trim(),
        author_name: req.user.username,
        created_at: new Date().toISOString()
      };
      io.emit('new_reflexion', { object_id: req.params.id, reflexion });
      res.json(reflexion);
    }
  );
});

// React to object — 5 философских реакций
app.post('/api/objects/:id/react', auth, (req, res) => {
  const { type } = req.body;
  if (!REACTIONS[type]) {
    return res.status(400).json({ error: 'Invalid reaction type', valid: Object.keys(REACTIONS) });
  }

  db.get('SELECT * FROM reactions WHERE user_id = ? AND object_id = ?', [req.user.id, req.params.id], (err, existing) => {
    if (existing) {
      if (existing.type === type) {
        // Убрать реакцию
        db.run('DELETE FROM reactions WHERE user_id = ? AND object_id = ?', [req.user.id, req.params.id]);
      } else {
        // Сменить реакцию
        db.run('UPDATE reactions SET type = ? WHERE user_id = ? AND object_id = ?', [type, req.user.id, req.params.id]);
      }
    } else {
      // Новая реакция
      db.run('INSERT INTO reactions (user_id, object_id, type) VALUES (?, ?, ?)', [req.user.id, req.params.id, type]);
    }

    // Получаем обновлённую статистику реакций
    db.all('SELECT type, COUNT(*) as count FROM reactions WHERE object_id = ? GROUP BY type', [req.params.id], (err, rows) => {
      const stats = {};
      rows.forEach(r => { stats[r.type] = r.count; });
      io.emit('reaction_update', { object_id: parseInt(req.params.id), reactions: stats });
      res.json({ reactions: stats });
    });
  });
});

// Get user reflection stats (отражение — профиль) — публичный для гостей
app.get('/api/users/:id/reflection', optionalAuth, (req, res) => {
  const userId = req.params.id;
  db.get('SELECT COUNT(*) as total FROM objects WHERE author_id = ?', [userId], (err, objCount) => {
    db.get('SELECT COUNT(*) as total FROM reflexions WHERE author_id = ?', [userId], (err, refCount) => {
      // Считаем реакции на объекты пользователя
      db.all(`
        SELECT r.type, COUNT(*) as count
        FROM reactions r
        JOIN objects o ON r.object_id = o.id
        WHERE o.author_id = ?
        GROUP BY r.type
      `, [userId], (err, reactionRows) => {
        const reactions = {};
        reactionRows.forEach(r => { reactions[r.type] = r.count; });
        res.json({
          objects_created: objCount.total,
          reflexions_given: refCount.total,
          reactions_received: reactions
        });
      });
    });
  });
});

// Запрос на диалог
app.post('/api/dialog-requests', auth, (req, res) => {
  const { targetUserId } = req.body;

  // Проверяем, не отправлен ли уже запрос
  db.get(
    'SELECT * FROM dialog_requests WHERE from_user_id = ? AND to_user_id = ? AND status = "pending"',
    [req.user.id, targetUserId],
    (err, existing) => {
      if (existing) {
        return res.status(409).json({ error: 'Запрос уже отправлен', status: 'pending' });
      }

      db.run(
        'INSERT INTO dialog_requests (from_user_id, to_user_id) VALUES (?, ?)',
        [req.user.id, targetUserId],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });
          io.emit('new_dialog_request', { to_user_id: targetUserId, from_user_id: req.user.id });
          res.json({ id: this.lastID, message: 'Запрос отправлен' });
        }
      );
    }
  );
});

// Получить входящие запросы на диалог
app.get('/api/dialog-requests/incoming', auth, (req, res) => {
  db.all(`
    SELECT dr.*, u.username as from_username, u.role as from_role
    FROM dialog_requests dr
    JOIN users u ON dr.from_user_id = u.id
    WHERE dr.to_user_id = ? AND dr.status = 'pending'
    ORDER BY dr.created_at DESC
  `, [req.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Принять запрос на диалог
app.post('/api/dialog-requests/:id/accept', auth, (req, res) => {
  db.run(
    'UPDATE dialog_requests SET status = ? WHERE id = ? AND to_user_id = ?',
    ['accepted', req.params.id, req.user.id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Запрос не найден' });
      res.json({ message: 'Запрос принят' });
    }
  );
});

// Отклонить запрос на диалог
app.post('/api/dialog-requests/:id/reject', auth, (req, res) => {
  db.run(
    'UPDATE dialog_requests SET status = ? WHERE id = ? AND to_user_id = ?',
    ['rejected', req.params.id, req.user.id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Запрос не найден' });
      res.json({ message: 'Запрос отклонён' });
    }
  );
});

// Получить объекты пользователя — публичный для гостей
app.get('/api/users/:id/objects', optionalAuth, (req, res) => {
  db.all(`
    SELECT o.*, u.username as author_name,
      (SELECT COUNT(*) FROM reflexions r WHERE r.object_id = o.id) as reflexion_count
    FROM objects o
    JOIN users u ON o.author_id = u.id
    WHERE o.author_id = ?
    ORDER BY o.created_at DESC
  `, [req.params.id], (err, objects) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(objects.map(o => ({ ...o, artifacts: JSON.parse(o.artifacts || '[]') })));
  });
});

// Поиск и фильтрация объектов — публичный для гостей
app.get('/api/objects/search', optionalAuth, (req, res) => {
  const { q, tag, author, sort, order, limit, offset } = req.query;

  let sql = `
    SELECT o.*, u.username as author_name,
      (SELECT COUNT(*) FROM reflexions r WHERE r.object_id = o.id) as reflexion_count
    FROM objects o
    JOIN users u ON o.author_id = u.id
    WHERE 1=1
  `;
  const params = [];

  if (q) {
    sql += ` AND (o.title LIKE ? OR o.description LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`);
  }

  if (tag) {
    sql += ` AND o.tags LIKE ?`;
    params.push(`%${tag}%`);
  }

  if (author) {
    sql += ` AND u.username = ?`;
    params.push(author);
  }

  // Сортировка
  const allowedSorts = ['created_at', 'reflexion_count', 'likes', 'dislikes'];
  const sortBy = allowedSorts.includes(sort) ? sort : 'created_at';
  const sortOrder = order === 'asc' ? 'ASC' : 'DESC';

  if (sortBy === 'reflexion_count') {
    sql += ` ORDER BY reflexion_count ${sortOrder}`;
  } else {
    sql += ` ORDER BY o.${sortBy} ${sortOrder}`;
  }

  // Пагинация
  const lim = Math.min(parseInt(limit) || 20, 100);
  const off = parseInt(offset) || 0;
  sql += ` LIMIT ? OFFSET ?`;
  params.push(lim, off);

  db.all(sql, params, (err, objects) => {
    if (err) return res.status(500).json({ error: err.message });

    // Получаем реакции для всех объектов
    db.all(`
      SELECT object_id, type, COUNT(*) as count
      FROM reactions
      GROUP BY object_id, type
    `, [], (err, reactionRows) => {
      const reactionsByObject = {};
      reactionRows.forEach(r => {
        if (!reactionsByObject[r.object_id]) reactionsByObject[r.object_id] = {};
        reactionsByObject[r.object_id][r.type] = r.count;
      });

      res.json(objects.map(o => ({
        ...o,
        artifacts: JSON.parse(o.artifacts || '[]'),
        tags: JSON.parse(o.tags || '[]'),
        reactions: reactionsByObject[o.id] || {}
      })));
    });
  });
});

// Случайный объект — публичный для гостей
app.get('/api/objects/random', optionalAuth, (req, res) => {
  db.get(`
    SELECT o.*, u.username as author_name,
      (SELECT COUNT(*) FROM reflexions r WHERE r.object_id = o.id) as reflexion_count
    FROM objects o
    JOIN users u ON o.author_id = u.id
    ORDER BY RANDOM()
    LIMIT 1
  `, [], (err, obj) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!obj) return res.status(404).json({ error: 'No objects yet' });
    obj.artifacts = JSON.parse(obj.artifacts || '[]');
    res.json(obj);
  });
});

// Ежедневный промпт
const DAILY_PROMPTS = [
  'Что сегодня поразило ваше внимание?',
  'Опишите момент, когда вы почувствовали глубокую связь с незнакомцем.',
  'Какой вопрос вы боитесь задать вслух?',
  'Что бы вы сказали себе пятилетнему?',
  'Опишите звук, который вы слышите прямо сейчас.',
  'Что для вас означает «быть услышанным»?',
  'Какой момент сегодня стоил того, чтобы его прожить?',
  'Что вы узнали о себе на этой неделе?',
  'Опишите место, где вы чувствуете себя в безопасности.',
  'Что бы вы хотели, чтобы другие поняли о вас без слов?',
  'Какой вопрос вы задали себе сегодня утром?',
  'Что вас удивило в последнем разговоре?',
  'Опищите чувство, которое вы испытываете прямо сейчас.',
  'Что бы вы сделали, если бы не боялись ошибиться?',
  'Какой момент сегодня был самым осознанным?'
];

app.get('/api/daily-prompt', auth, (req, res) => {
  const today = new Date();
  const dayOfYear = Math.floor((today - new Date(today.getFullYear(), 0, 0)) / 86400000);
  const prompt = DAILY_PROMPTS[dayOfYear % DAILY_PROMPTS.length];
  res.json({ prompt, date: today.toISOString().split('T')[0] });
});

// Система рангов осознанности
const RANKS = [
  { name: 'Пробуждение', minAchievements: 0, icon: '🌑', desc: 'Начало пути осознанности' },
  { name: 'Осознание Тела', minAchievements: 3, icon: '🌿', desc: 'Понимание физических ощущений' },
  { name: 'Осознание Мыслей', minAchievements: 6, icon: '💭', desc: 'Наблюдение за потоком мыслей' },
  { name: 'Осознание Чувств', minAchievements: 9, icon: '❤️', desc: 'Глубокое понимание эмоций' },
  { name: 'Осознание Мотивов', minAchievements: 12, icon: '🎯', desc: 'Понимание истинных мотивов' },
  { name: 'Глубокое Присутствие', minAchievements: 15, icon: '🧘', desc: 'Полное присутствие в моменте' },
  { name: 'Истинный Наблюдатель', minAchievements: 18, icon: '👁', desc: 'Высшая стадия осознанности' }
];

// Достижения пользователя — публичный для гостей
app.get('/api/users/:id/achievements', optionalAuth, (req, res) => {
  const userId = req.params.id;

  db.get('SELECT COUNT(*) as total FROM objects WHERE author_id = ?', [userId], (err, objCount) => {
    db.get('SELECT COUNT(*) as total FROM reflexions WHERE author_id = ?', [userId], (err, refCount) => {
      db.get('SELECT COUNT(*) as total FROM reactions WHERE user_id = ?', [userId], (err, reactCount) => {
        db.get('SELECT COUNT(*) as total FROM dialog_requests WHERE from_user_id = ? AND status = "accepted"', [userId], (err, dialogCount) => {
          db.get('SELECT COUNT(DISTINCT to_user_id) as total FROM dialog_requests WHERE from_user_id = ? AND status = "accepted"', [userId], (err, interlocutorCount) => {
            const achievements = [
              { id: 'first_object', title: 'Первый шаг', desc: 'Создать первый объект наблюдения', icon: '🌱', unlocked: objCount.total >= 1 },
              { id: 'five_objects', title: 'Наблюдатель', desc: 'Создать 5 объектов наблюдения', icon: '👁', unlocked: objCount.total >= 5 },
              { id: 'ten_objects', title: 'Хроникёр', desc: 'Создать 10 объектов наблюдения', icon: '📖', unlocked: objCount.total >= 10 },
              { id: 'twenty_five_objects', title: 'Архивариус', desc: 'Создать 25 объектов наблюдения', icon: '📚', unlocked: objCount.total >= 25 },
              { id: 'first_reflexion', title: 'Первый отклик', desc: 'Оставить первую рефлексию', icon: '💬', unlocked: refCount.total >= 1 },
              { id: 'ten_reflexions', title: 'Собеседник', desc: 'Оставить 10 рефлексий', icon: '🗣', unlocked: refCount.total >= 10 },
              { id: 'twenty_five_reflexions', title: 'Диалогист', desc: 'Оставить 25 рефлексий', icon: '💭', unlocked: refCount.total >= 25 },
              { id: 'fifty_reflexions', title: 'Полемист', desc: 'Оставить 50 рефлексий', icon: '🗨', unlocked: refCount.total >= 50 },
              { id: 'first_reaction', title: 'Первый отклик', desc: 'Оставить первую реакцию', icon: '🌿', unlocked: reactCount.total >= 1 },
              { id: 'ten_reactions', title: 'Осознанный', desc: 'Оставить 10 реакций', icon: '✨', unlocked: reactCount.total >= 10 },
              { id: 'twenty_five_reactions', title: 'Чувствующий', desc: 'Оставить 25 реакций', icon: '💫', unlocked: reactCount.total >= 25 },
              { id: 'fifty_reactions', title: 'Проницательный', desc: 'Оставить 50 реакций', icon: '🔮', unlocked: reactCount.total >= 50 },
              { id: 'first_dialog', title: 'Первый диалог', desc: 'Отправить первый запрос на диалог', icon: '✉', unlocked: dialogCount.total >= 1 },
              { id: 'five_dialogs', title: 'Связующий', desc: 'Принять 5 запросов на диалог', icon: '🤝', unlocked: dialogCount.total >= 5 },
              { id: 'ten_interlocutors', title: 'Общительный', desc: 'Иметь 10 собеседников', icon: '👥', unlocked: interlocutorCount.total >= 10 }
            ];

            const unlockedCount = achievements.filter(a => a.unlocked).length;
            const currentRank = RANKS.reduce((acc, rank) => unlockedCount >= rank.minAchievements ? rank : acc, RANKS[0]);
            const nextRank = RANKS.find(r => r.minAchievements > unlockedCount);

            res.json({ achievements, unlockedCount, currentRank, nextRank });
          });
        });
      });
    });
  });
});

// Получить собеседников пользователя — публичный для гостей
app.get('/api/users/:id/interlocutors', optionalAuth, (req, res) => {
  db.all(`
    SELECT DISTINCT u.id, u.username, u.role
    FROM dialog_requests dr
    JOIN users u ON (dr.from_user_id = u.id OR dr.to_user_id = u.id)
    WHERE (dr.from_user_id = ? OR dr.to_user_id = ?)
    AND dr.status = 'accepted'
    AND u.id != ?
  `, [req.params.id, req.params.id, req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Отправить сообщение
app.post('/api/messages', auth, (req, res) => {
  const { toUserId, content } = req.body;
  if (!toUserId) return res.status(400).json({ error: 'Target user is required' });
  if (!content || !content.trim()) return res.status(400).json({ error: 'Content is required' });
  if (content.length > 2000) return res.status(400).json({ error: 'Content must be at most 2000 characters' });

  // Проверяем что диалог принят
  db.get(
    `SELECT * FROM dialog_requests
     WHERE ((from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?))
     AND status = 'accepted'`,
    [req.user.id, toUserId, toUserId, req.user.id],
    (err, dialog) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!dialog) return res.status(403).json({ error: 'You can only message accepted dialogs' });

      db.run(
        'INSERT INTO messages (from_user_id, to_user_id, content) VALUES (?, ?, ?)',
        [req.user.id, toUserId, content.trim()],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });
          const message = {
            id: this.lastID,
            from_user_id: req.user.id,
            to_user_id: toUserId,
            content: content.trim(),
            created_at: new Date().toISOString()
          };
          io.emit('new_message', message);
          res.json(message);
        }
      );
    }
  );
});

// Получить переписку с пользователем — публичный для гостей
app.get('/api/messages/:userId', optionalAuth, (req, res) => {
  db.all(`
    SELECT * FROM messages
    WHERE (from_user_id = ? AND to_user_id = ?)
    OR (from_user_id = ? AND to_user_id = ?)
    ORDER BY created_at ASC
  `, [req.user.id, req.params.userId, req.params.userId, req.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Получить рефлексии пользователя
app.get('/api/users/:id/reflexions', auth, (req, res) => {
  db.all(`
    SELECT r.*, o.title as object_title
    FROM reflexions r
    JOIN objects o ON r.object_id = o.id
    WHERE r.author_id = ?
    ORDER BY r.created_at DESC
  `, [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Публичный профиль пользователя — публичный для гостей
app.get('/api/users/:id/profile', optionalAuth, (req, res) => {
  db.get('SELECT id, username, role, created_at FROM users WHERE id = ?', [req.params.id], (err, user) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  });
});

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);
  socket.on('disconnect', () => console.log('User disconnected:', socket.id));
});

const PORT = 3001;
server.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
