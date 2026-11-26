import 'dotenv/config';
import express from 'express';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { verifyPassword } from './src/services/password.js';

const app = express();
const prisma = new PrismaClient();
const port = Number(process.env.API_PORT || 3001);
const sessions = new Map();
const SESSION_TTL = 8 * 60 * 60 * 1000;
app.use(express.json({ limit: '5mb' }));

function readCookie(req, name) {
  const entry = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : '';
}
function requireAuth(req, res, next) {
  const token = readCookie(req, 'tracenet_session');
  const session = token && sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (token) sessions.delete(token);
    return res.status(401).json({ error: 'Authentication required.' });
  }
  req.user = session.user;
  next();
}
function requireRole(role) {
  return (req, res, next) => req.user?.role === role
    ? next()
    : res.status(403).json({ error: 'You do not have permission to perform this action.' });
}

app.post('/api/auth/login', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!username || !password) return res.status(400).json({ error: 'Username and password are required.' });
  try {
    const account = await prisma.user.findUnique({ where: { username } });
    if (!account || !await verifyPassword(password, account.passwordHash)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    const token = randomBytes(32).toString('hex');
    const user = { id: account.id, username: account.username, role: account.role };
    sessions.set(token, { user, expiresAt: Date.now() + SESSION_TTL });
    res.setHeader('Set-Cookie', `tracenet_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL / 1000}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
    return res.json({ user, expiresIn: SESSION_TTL / 1000 });
  } catch (error) {
    console.error('Login lookup failed:', error);
    return res.status(503).json({ error: 'Login service is temporarily unavailable.' });
  }
});
app.post('/api/auth/logout', (req, res) => {
  const token = readCookie(req, 'tracenet_session');
  if (token) sessions.delete(token);
  res.setHeader('Set-Cookie', 'tracenet_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: req.user }));

app.get('/api/health', async (_req, res) => {
  try { await prisma.$queryRaw`SELECT 1`; res.json({ ok: true, database: 'PostgreSQL', orm: 'Prisma' }); }
  catch { res.status(503).json({ ok: false, error: 'PostgreSQL connection failed' }); }
});

app.get('/api/state', requireAuth, async (_req, res) => {
  try {
    const [actors, infrastructure, linkages, reports, settings] = await Promise.all([
      prisma.threatActor.findMany({ orderBy: { id: 'asc' }, select: { data: true } }),
      prisma.infrastructure.findMany({ orderBy: { id: 'asc' }, select: { data: true } }),
      prisma.actorLinkage.findMany({ orderBy: { id: 'asc' }, select: { data: true } }),
      prisma.auditReport.findMany({ orderBy: { id: 'asc' }, select: { data: true } }),
      prisma.appSettings.findUnique({ where: { id: 1 }, select: { data: true } })
    ]);
    res.json({ actors: actors.map(r => r.data), infrastructure: infrastructure.map(r => r.data), linkages: linkages.map(r => r.data), reports: reports.map(r => r.data), settings: settings?.data });
  } catch (error) { console.error(error); res.status(500).json({ error: 'Could not read PostgreSQL data' }); }
});

app.put('/api/state', requireAuth, requireRole('admin'), async (req, res) => {
  const state = req.body;
  if (!state || !Array.isArray(state.actors) || !Array.isArray(state.infrastructure) || !Array.isArray(state.linkages) || !Array.isArray(state.reports)) return res.status(400).json({ error: 'Invalid database snapshot' });
  try {
    await prisma.$transaction(async tx => {
      await tx.infrastructure.deleteMany();
      await tx.actorLinkage.deleteMany();
      await tx.auditReport.deleteMany();
      await tx.threatActor.deleteMany();
      for (const actor of state.actors) await tx.threatActor.create({ data: { id: actor.id, handle: actor.handle, category: actor.category, confidenceScore: actor.confidenceScore ?? 50, data: actor } });
      for (const item of state.infrastructure) await tx.infrastructure.create({ data: { id: item.id, actorId: item.actorId || null, onionAddress: item.onionAddress, data: item } });
      for (const link of state.linkages) await tx.actorLinkage.create({ data: { id: link.id, sourceActorId: link.sourceActorId, targetActorId: link.targetActorId, linkageType: link.linkageType, confidence: link.confidence, data: link } });
      for (const report of state.reports) await tx.auditReport.create({ data: { id: report.id, data: report } });
      if (state.settings) await tx.appSettings.upsert({ where: { id: 1 }, create: { id: 1, data: state.settings }, update: { data: state.settings } });
    });
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: error.code === 'P2003' ? 'A record references an actor that does not exist.' : error.code === 'P2002' ? 'A unique value already exists.' : 'Prisma transaction failed; no changes were saved.' });
  }
});

app.listen(port, () => console.log(`TraceNet Prisma API listening on http://localhost:${port}`));
process.on('SIGINT', async () => { await prisma.$disconnect(); process.exit(0); });
