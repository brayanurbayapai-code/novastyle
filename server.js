const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const sessions = new Map();

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

function ensureDatabase() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({ users: [], orders: [], complaints: [], newsletter: [] }, null, 2));
  }
}

function readDatabase() {
  ensureDatabase();
  try {
    const data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return {
      users: Array.isArray(data.users) ? data.users : [],
      orders: Array.isArray(data.orders) ? data.orders : [],
      complaints: Array.isArray(data.complaints) ? data.complaints : [],
      newsletter: Array.isArray(data.newsletter) ? data.newsletter : []
    };
  } catch {
    return { users: [], orders: [], complaints: [], newsletter: [] };
  }
}

function writeDatabase(data) {
  ensureDatabase();
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, originalHash] = String(stored || '').split(':');
  if (!salt || !originalHash) return false;
  const testHash = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHash, 'hex');
  return original.length === testHash.length && crypto.timingSafeEqual(original, testHash);
}

function publicUser(user) {
  return { id: user.id, name: user.name, lastName: user.lastName, email: user.email, phone: user.phone || '' };
}

function parseCookies(req) {
  return Object.fromEntries(
    String(req.headers.cookie || '')
      .split(';')
      .map(part => part.trim())
      .filter(Boolean)
      .map(part => {
        const index = part.indexOf('=');
        return index === -1 ? [part, ''] : [decodeURIComponent(part.slice(0, index)), decodeURIComponent(part.slice(index + 1))];
      })
  );
}

function createSession(res, userId, remember = false) {
  const token = crypto.randomBytes(32).toString('hex');
  const maxAgeSeconds = remember ? 60 * 60 * 24 * 30 : 60 * 60 * 8;
  sessions.set(token, { userId, expiresAt: Date.now() + maxAgeSeconds * 1000 });
  res.setHeader('Set-Cookie', `novastyle_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`);
}

function clearSession(req, res) {
  const token = parseCookies(req).novastyle_session;
  if (token) sessions.delete(token);
  res.setHeader('Set-Cookie', 'novastyle_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
}

function getAuthenticatedUser(req) {
  const token = parseCookies(req).novastyle_session;
  const session = token ? sessions.get(token) : null;
  if (!session || session.expiresAt < Date.now()) {
    if (token) sessions.delete(token);
    return null;
  }
  return readDatabase().users.find(user => user.id === session.userId) || null;
}

function requireAuth(req, res, next) {
  const user = getAuthenticatedUser(req);
  if (!user) return res.status(401).json({ ok: false, message: 'Debes iniciar sesión para continuar.' });
  req.user = user;
  next();
}

function code(prefix) {
  return `${prefix}-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'NovaStyle Express' }));

app.post('/api/auth/register', (req, res) => {
  const name = String(req.body.name || '').trim();
  const lastName = String(req.body.lastName || '').trim();
  const email = normalizeEmail(req.body.email);
  const phone = String(req.body.phone || '').trim();
  const password = String(req.body.password || '');

  if (name.length < 2 || lastName.length < 2) return res.status(400).json({ ok: false, message: 'Ingresa nombres y apellidos válidos.' });
  if (!validEmail(email)) return res.status(400).json({ ok: false, message: 'Ingresa un correo electrónico válido.' });
  if (password.length < 6) return res.status(400).json({ ok: false, message: 'La contraseña debe tener al menos 6 caracteres.' });

  const db = readDatabase();
  if (db.users.some(user => user.email === email)) return res.status(409).json({ ok: false, message: 'Este correo ya se encuentra registrado.' });

  const user = {
    id: code('USR'),
    name,
    lastName,
    email,
    phone,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString()
  };
  db.users.push(user);
  writeDatabase(db);
  createSession(res, user.id, true);
  res.status(201).json({ ok: true, message: 'Cuenta creada correctamente.', user: publicUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = String(req.body.password || '');
  const remember = Boolean(req.body.remember);
  const user = readDatabase().users.find(item => item.email === email);

  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ ok: false, message: 'Correo o contraseña incorrectos.' });
  }

  createSession(res, user.id, remember);
  res.json({ ok: true, message: 'Sesión iniciada correctamente.', user: publicUser(user) });
});

app.get('/api/auth/session', (req, res) => {
  const user = getAuthenticatedUser(req);
  res.json({ ok: true, user: user ? publicUser(user) : null });
});

app.post('/api/auth/logout', (req, res) => {
  clearSession(req, res);
  res.json({ ok: true, message: 'Sesión cerrada correctamente.' });
});

app.post('/api/orders', requireAuth, (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ ok: false, message: 'El carrito no contiene productos.' });

  const normalizedItems = items.map(item => ({
    id: String(item.id || ''),
    name: String(item.name || ''),
    price: Number(item.price || 0),
    qty: Math.max(1, Number(item.qty || 1))
  })).filter(item => item.id && item.name && Number.isFinite(item.price));

  if (!normalizedItems.length) return res.status(400).json({ ok: false, message: 'Los productos enviados no son válidos.' });

  const subtotal = normalizedItems.reduce((sum, item) => sum + item.price * item.qty, 0);
  const shipping = subtotal >= 199 ? 0 : 12.9;
  const order = {
    id: code('PED'),
    userId: req.user.id,
    customer: publicUser(req.user),
    items: normalizedItems,
    subtotal: Number(subtotal.toFixed(2)),
    shipping,
    total: Number((subtotal + shipping).toFixed(2)),
    status: 'Registrado',
    createdAt: new Date().toISOString()
  };

  const db = readDatabase();
  db.orders.push(order);
  writeDatabase(db);
  res.status(201).json({ ok: true, message: 'Pedido registrado correctamente.', orderNumber: order.id });
});

app.post('/api/complaints', (req, res) => {
  const required = ['name', 'lastName', 'documentType', 'documentNumber', 'email', 'claimType', 'description', 'request'];
  const missing = required.some(field => !String(req.body[field] || '').trim());
  if (missing) return res.status(400).json({ ok: false, message: 'Completa todos los campos obligatorios.' });

  const email = normalizeEmail(req.body.email);
  if (!validEmail(email)) return res.status(400).json({ ok: false, message: 'Ingresa un correo electrónico válido.' });

  const complaint = {
    id: code('REC'),
    name: String(req.body.name).trim(),
    lastName: String(req.body.lastName).trim(),
    documentType: String(req.body.documentType).trim(),
    documentNumber: String(req.body.documentNumber).trim(),
    email,
    phone: String(req.body.phone || '').trim(),
    address: String(req.body.address || '').trim(),
    goodType: String(req.body.goodType || 'Producto').trim(),
    amount: Number(req.body.amount || 0),
    claimType: String(req.body.claimType).trim(),
    description: String(req.body.description).trim(),
    request: String(req.body.request).trim(),
    status: 'Recibido',
    createdAt: new Date().toISOString()
  };

  const db = readDatabase();
  db.complaints.push(complaint);
  writeDatabase(db);
  res.status(201).json({ ok: true, message: 'Tu solicitud fue registrada.', complaintCode: complaint.id });
});

app.post('/api/newsletter', (req, res) => {
  const email = normalizeEmail(req.body.email);
  if (!validEmail(email)) return res.status(400).json({ ok: false, message: 'Ingresa un correo válido.' });
  const db = readDatabase();
  if (!db.newsletter.some(item => item.email === email)) {
    db.newsletter.push({ id: code('NEWS'), email, createdAt: new Date().toISOString() });
    writeDatabase(db);
  }
  res.json({ ok: true, message: 'Correo registrado correctamente.' });
});

app.use('/css', express.static(path.join(ROOT, 'css')));
app.use('/js', express.static(path.join(ROOT, 'js')));
app.use('/img', express.static(path.join(ROOT, 'img')));
app.use('/vendor', express.static(path.join(ROOT, 'vendor')));
app.use('/pages', express.static(path.join(ROOT, 'pages'), { extensions: ['html'] }));
app.get(['/', '/index.html'], (_req, res) => res.sendFile(path.join(ROOT, 'index.html')));

app.use('/api', (_req, res) => res.status(404).json({ ok: false, message: 'Ruta de API no encontrada.' }));
app.use((_req, res) => res.status(404).sendFile(path.join(ROOT, 'index.html')));

ensureDatabase();
app.listen(PORT, () => {
  console.log(`NovaStyle disponible en http://localhost:${PORT}`);
});
