const config = require('./config');

// Small deterministic random generator so demo data is the same every time
function rng(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CUSTOMERS = {
  PK: ['Ayesha', 'Sana', 'Hira', 'Maham', 'Zainab', 'Fatima', 'Areeba', 'Noor', 'Sidra', 'Mehwish', 'Rabia', 'Iqra'],
  LK: ['Dilani', 'Kasun', 'Shanika', 'Tharushi', 'Ishara', 'Malini', 'Priya', 'Sanduni', 'Ruwan', 'Anjali', 'Chamari', 'Nadeesha']
};

const EXPENSE_CATS = {
  PK: [
    ['Ingredients (dates, chocolate)', 0.52],
    ['Packaging', 0.10],
    ['Delivery', 0.09]
  ],
  LK: [
    ['Materials (yarn, dyes)', 0.50],
    ['Packaging', 0.09],
    ['Delivery', 0.09]
  ]
};

function pool(names) {
  const out = [];
  ['K.', 'M.', 'S.'].forEach((i) => names.forEach((n) => out.push(n + ' ' + i)));
  return out;
}

function iso(d) {
  return d.toISOString().slice(0, 10);
}

function buildSeed(today = new Date()) {
  const orders = [];
  const expenses = [];
  let id = 1;

  for (const code of ['PK', 'LK']) {
    // Datté has ~2 months of records; the Sri Lankan seller is newer (~6 weeks)
    const DAYS = code === 'PK' ? 62 : 40;
    const profile = config[code];
    const rand = rng(code === 'PK' ? 7 : 21);
    const customers = pool(CUSTOMERS[code]);
    const weekRevenue = {};

    for (let back = DAYS; back >= 0; back--) {
      const d = new Date(today);
      d.setDate(d.getDate() - back);
      // Business grows slowly over time: more orders in recent weeks
      const growth = 0.4 + 0.3 * ((DAYS - back) / DAYS);
      const nOrders = rand() < growth ? (rand() < 0.3 ? 2 : 1) : 0;
      for (let k = 0; k < nOrders; k++) {
        // Skewed pick so some customers repeat often
        const ci = Math.floor(Math.pow(rand(), 1.3) * customers.length);
        const item = profile.catalog[Math.floor(rand() * profile.catalog.length)];
        const quantity = 1 + Math.floor(rand() * 3);
        const total = quantity * item.price;
        orders.push({
          id: id++,
          country: code,
          customer: customers[ci],
          item: item.name,
          quantity,
          unit_price: item.price,
          total,
          order_date: iso(d),
          due_date: iso(d),
          status: back < 3 ? 'pending' : 'delivered',
          notes: ''
        });
        const wk = Math.floor((DAYS - back) / 7);
        weekRevenue[wk] = (weekRevenue[wk] || 0) + total;
      }
    }

    // Weekly expenses based on that week's revenue
    for (const [wk, rev] of Object.entries(weekRevenue)) {
      const d = new Date(today);
      d.setDate(d.getDate() - (DAYS - Number(wk) * 7 - 6));
      EXPENSE_CATS[code].forEach(([cat, ratio], i) => {
        const jitter = 0.9 + rand() * 0.2;
        expenses.push({
          id: id++,
          country: code,
          category: cat,
          amount: Math.round((rev * ratio * jitter) / 10) * 10,
          date: iso(d),
          note: ''
        });
      });
    }
    // Monthly marketing spend
    for (let m = 0; m < (code === 'PK' ? 3 : 2); m++) {
      const d = new Date(today);
      d.setDate(d.getDate() - m * 28 - 3);
      expenses.push({
        id: id++,
        country: code,
        category: 'Marketing (Instagram ads)',
        amount: 1500 + Math.floor(rand() * 4) * 250,
        date: iso(d),
        note: ''
      });
    }
  }

  return { orders, expenses, nextId: id };
}

module.exports = { buildSeed };
