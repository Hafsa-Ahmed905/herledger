const fs = require('fs');
const path = require('path');
const express = require('express');
const PDFDocument = require('pdfkit');

const config = require('./lib/config');
const { parseChat } = require('./lib/parser');
const { buildSeed } = require('./lib/seed');
const { computeSummary, computeReadiness, writeReportPdf } = require('./lib/report');

// Optional .env support (no extra package needed)
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach((line) => {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    });
  }
} catch (e) { /* ignore */ }

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'data', 'db.json');

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- tiny JSON "database" (swap for MongoDB later if needed) ----------
function loadDb() {
  if (!fs.existsSync(DB_PATH)) {
    const seed = buildSeed();
    saveDb(seed);
    return seed;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}
function saveDb(db) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(db));
}
function countryOf(req) {
  const c = String(req.query.country || req.body?.country || 'PK').toUpperCase();
  return config[c] ? c : 'PK';
}
function scoped(db, code) {
  return {
    orders: db.orders.filter((o) => o.country === code),
    expenses: db.expenses.filter((e) => e.country === code)
  };
}

// ---------- API ----------
app.get('/api/config', (req, res) => {
  const hasAI = !!process.env.ANTHROPIC_API_KEY;
  res.json({ aiEnabled: hasAI, countries: config });
});

app.get('/api/summary', (req, res) => {
  const code = countryOf(req);
  const { orders, expenses } = scoped(loadDb(), code);
  const summary = computeSummary(orders, expenses);
  const readiness = computeReadiness(summary);
  res.json({ country: config[code], summary, readiness });
});

app.get('/api/orders', (req, res) => {
  const code = countryOf(req);
  const { orders } = scoped(loadDb(), code);
  res.json(orders.sort((a, b) => b.order_date.localeCompare(a.order_date) || b.id - a.id).slice(0, 200));
});

app.post('/api/orders', (req, res) => {
  const code = countryOf(req);
  const db = loadDb();
  const list = Array.isArray(req.body.orders) ? req.body.orders : [req.body];
  const today = new Date().toISOString().slice(0, 10);
  const saved = list
    .filter((o) => o && o.item && Number(o.total) > 0)
    .map((o) => ({
      id: db.nextId++,
      country: code,
      customer: String(o.customer || 'Customer').slice(0, 60),
      item: String(o.item).slice(0, 80),
      quantity: Math.max(1, Number(o.quantity) || 1),
      unit_price: Number(o.unit_price) || Math.round(Number(o.total) / Math.max(1, Number(o.quantity) || 1)),
      total: Number(o.total),
      order_date: today,
      due_date: o.due_date || today,
      status: 'pending',
      notes: String(o.notes || '').slice(0, 200)
    }));
  db.orders.push(...saved);
  saveDb(db);
  res.json({ saved: saved.length });
});

app.patch('/api/orders/:id', (req, res) => {
  const db = loadDb();
  const o = db.orders.find((x) => x.id === Number(req.params.id));
  if (!o) return res.status(404).json({ error: 'Not found' });
  if (['pending', 'delivered'].includes(req.body.status)) o.status = req.body.status;
  saveDb(db);
  res.json(o);
});

app.delete('/api/orders/:id', (req, res) => {
  const db = loadDb();
  db.orders = db.orders.filter((x) => x.id !== Number(req.params.id));
  saveDb(db);
  res.json({ ok: true });
});

app.get('/api/expenses', (req, res) => {
  const code = countryOf(req);
  const { expenses } = scoped(loadDb(), code);
  res.json(expenses.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).slice(0, 200));
});

app.post('/api/expenses', (req, res) => {
  const code = countryOf(req);
  const { category, amount, date, note } = req.body;
  if (!category || !(Number(amount) > 0)) return res.status(400).json({ error: 'Category and positive amount required' });
  const db = loadDb();
  const e = {
    id: db.nextId++,
    country: code,
    category: String(category).slice(0, 60),
    amount: Number(amount),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10),
    note: String(note || '').slice(0, 200)
  };
  db.expenses.push(e);
  saveDb(db);
  res.json(e);
});

app.delete('/api/expenses/:id', (req, res) => {
  const db = loadDb();
  db.expenses = db.expenses.filter((x) => x.id !== Number(req.params.id));
  saveDb(db);
  res.json({ ok: true });
});

// The core feature: messy multilingual chat -> structured orders
app.post('/api/parse', async (req, res) => {
  const code = countryOf(req);
  const text = String(req.body.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Paste a chat first' });
  const result = await parseChat(text, code);
  res.json(result);
});

app.get('/api/report.pdf', (req, res) => {
  const code = countryOf(req);
  const { orders, expenses } = scoped(loadDb(), code);
  const summary = computeSummary(orders, expenses);
  const readiness = computeReadiness(summary);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="HerLedger-Loan-Readiness-${code}.pdf"`);
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  doc.pipe(res);
  writeReportPdf(doc, code, summary, readiness);
  doc.end();
});

// Reset demo data (handy before recording the demo video)
app.post('/api/reset', (req, res) => {
  saveDb(buildSeed());
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`HerLedger running at http://localhost:${PORT}`);
  console.log(process.env.ANTHROPIC_API_KEY ? 'AI parsing: ON (Claude API)' : 'AI parsing: OFF (offline demo parser). Add ANTHROPIC_API_KEY to .env to enable.');
});
