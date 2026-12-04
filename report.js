const config = require('./config');

const DAY = 86400000;

function toDate(s) {
  return new Date(s + 'T00:00:00Z');
}

function iso(d) {
  return d.toISOString().slice(0, 10);
}

function fmt(n) {
  return Math.round(n).toLocaleString('en-US');
}

function computeSummary(orders, expenses, today = new Date()) {
  const todayStr = iso(today);
  const t0 = toDate(todayStr).getTime();

  const revenue = orders.reduce((s, o) => s + o.total, 0);
  const expenseTotal = expenses.reduce((s, e) => s + e.amount, 0);
  const profit = revenue - expenseTotal;
  const margin = revenue > 0 ? profit / revenue : 0;

  const byCustomer = {};
  orders.forEach((o) => {
    byCustomer[o.customer] = (byCustomer[o.customer] || 0) + 1;
  });
  const customerNames = Object.keys(byCustomer);
  const repeatCustomers = customerNames.filter((c) => byCustomer[c] >= 2).length;
  const repeatRate = customerNames.length ? repeatCustomers / customerNames.length : 0;

  // Monthly series (last 4 months that have data)
  const monthMap = {};
  orders.forEach((o) => {
    const k = o.order_date.slice(0, 7);
    monthMap[k] = monthMap[k] || { month: k, revenue: 0, expenses: 0, orders: 0 };
    monthMap[k].revenue += o.total;
    monthMap[k].orders += 1;
  });
  expenses.forEach((e) => {
    const k = e.date.slice(0, 7);
    monthMap[k] = monthMap[k] || { month: k, revenue: 0, expenses: 0, orders: 0 };
    monthMap[k].expenses += e.amount;
  });
  const monthly = Object.values(monthMap)
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-4)
    .map((m) => ({ ...m, profit: m.revenue - m.expenses }));

  // Top items
  const itemMap = {};
  orders.forEach((o) => {
    itemMap[o.item] = itemMap[o.item] || { item: o.item, orders: 0, revenue: 0 };
    itemMap[o.item].orders += 1;
    itemMap[o.item].revenue += o.total;
  });
  const topItems = Object.values(itemMap).sort((a, b) => b.revenue - a.revenue);

  // Growth: last 30 days vs previous 30 days
  let last30 = 0;
  let prev30 = 0;
  orders.forEach((o) => {
    const age = Math.floor((t0 - toDate(o.order_date).getTime()) / DAY);
    if (age >= 0 && age < 30) last30 += o.total;
    else if (age >= 30 && age < 60) prev30 += o.total;
  });
  const growth30 = prev30 > 0 ? (last30 - prev30) / prev30 : last30 > 0 ? 1 : 0;

  // Record history + consistency
  const dates = orders.map((o) => o.order_date).sort();
  const firstDate = dates[0] || null;
  const lastDate = dates[dates.length - 1] || null;
  const spanDays = firstDate ? Math.floor((t0 - toDate(firstDate).getTime()) / DAY) + 1 : 0;

  let activeWeeks = 0;
  for (let w = 0; w < 8; w++) {
    const hit = orders.some((o) => {
      const age = Math.floor((t0 - toDate(o.order_date).getTime()) / DAY);
      return age >= w * 7 && age < (w + 1) * 7;
    });
    if (hit) activeWeeks++;
  }

  const expenseCats = {};
  expenses.forEach((e) => {
    expenseCats[e.category] = (expenseCats[e.category] || 0) + e.amount;
  });

  return {
    revenue,
    expenses: expenseTotal,
    profit,
    margin,
    ordersCount: orders.length,
    avgOrder: orders.length ? revenue / orders.length : 0,
    customers: customerNames.length,
    repeatCustomers,
    repeatRate,
    monthly,
    topItems,
    expenseCats,
    expenseCount: expenses.length,
    last30,
    prev30,
    growth30,
    firstDate,
    lastDate,
    spanDays,
    activeWeeks
  };
}

function clamp(x, lo, hi) {
  return Math.max(lo, Math.min(hi, x));
}

function computeReadiness(s) {
  const components = [
    {
      key: 'history',
      label: 'Record history',
      max: 25,
      score: clamp(s.spanDays / 90, 0, 1) * 25,
      detail: `${s.spanDays} days of records (target: 90+)`,
      tip: 'Keep logging every order. Lenders like to see at least 3 months of records.'
    },
    {
      key: 'consistency',
      label: 'Sales consistency',
      max: 20,
      score: (s.activeWeeks / 8) * 20,
      detail: `Sales in ${s.activeWeeks} of the last 8 weeks`,
      tip: 'Aim for sales every week. Run small weekly offers to avoid quiet weeks.'
    },
    {
      key: 'profit',
      label: 'Profitability',
      max: 20,
      score: s.margin <= 0 ? 0 : clamp(s.margin / 0.3, 0, 1) * 20,
      detail: `Profit margin ${(s.margin * 100).toFixed(0)}% (target: 30%+)`,
      tip: 'Review your prices and your biggest cost lines. A small price rise can lift margin a lot.'
    },
    {
      key: 'loyalty',
      label: 'Customer loyalty',
      max: 15,
      score: clamp(s.repeatRate / 0.4, 0, 1) * 15,
      detail: `${s.repeatCustomers} of ${s.customers} customers ordered more than once`,
      tip: 'Reach out to past customers with a thank-you offer to build repeat orders.'
    },
    {
      key: 'growth',
      label: 'Growth trend',
      max: 10,
      score: clamp((s.growth30 + 0.1) / 0.3, 0, 1) * 10,
      detail: `${s.growth30 >= 0 ? '+' : ''}${(s.growth30 * 100).toFixed(0)}% sales vs the previous 30 days`,
      tip: 'Share your best sellers on Instagram or WhatsApp status to grow steadily.'
    },
    {
      key: 'expenses',
      label: 'Expense tracking',
      max: 10,
      score: clamp(s.expenseCount / 8, 0, 1) * 10,
      detail: `${s.expenseCount} expenses recorded`,
      tip: 'Record materials, packaging, delivery and ads. Lenders need to see real profit, not only sales.'
    }
  ].map((c) => ({ ...c, score: Math.round(c.score * 10) / 10 }));

  const score = Math.round(components.reduce((a, c) => a + c.score, 0));
  const band = score >= 80 ? 'Strong' : score >= 55 ? 'Developing' : 'Early stage';

  // Three weakest components (by % of max) become the recommendations
  const recommendations = [...components]
    .sort((a, b) => a.score / a.max - b.score / b.max)
    .slice(0, 3)
    .map((c) => c.tip);

  const months = Math.max(1, s.spanDays / 30);
  const avgMonthlyProfit = s.profit / months;
  const indicativeRepayment = Math.max(0, avgMonthlyProfit * 0.3);

  return { score, band, components, recommendations, avgMonthlyProfit, indicativeRepayment };
}

// ---------- PDF ----------
function writeReportPdf(doc, code, summary, readiness) {
  const profile = config[code];
  const cur = profile.currency;
  const W = doc.page.width - 100;
  const plum = '#5b2a4e';
  const terracotta = '#c4553a';
  const grey = '#6b6670';

  // Header band
  doc.rect(0, 0, doc.page.width, 90).fill(plum);
  doc.fillColor('#ffffff').fontSize(24).font('Helvetica-Bold').text('HerLedger', 50, 28);
  doc.fontSize(11).font('Helvetica').text('Loan Readiness Report  |  From chat to credit', 50, 58);
  doc.fontSize(10).text(`Generated ${iso(new Date())}`, 50, 34, { width: W, align: 'right' });

  // Business block
  let y = 110;
  doc.fillColor('#000').font('Helvetica-Bold').fontSize(16).text(profile.business.name, 50, y);
  doc.font('Helvetica').fontSize(10).fillColor(grey)
    .text(`Owner: ${profile.business.owner}   |   ${profile.business.city}, ${profile.country}   |   Currency: ${cur}`, 50, y + 22);
  doc.text(`Records from ${summary.firstDate || 'n/a'} to ${summary.lastDate || 'n/a'} (${summary.spanDays} days)`, 50, y + 36);

  // Score box
  y = 170;
  doc.roundedRect(50, y, W, 70, 8).fill('#f7efe9');
  doc.fillColor(terracotta).font('Helvetica-Bold').fontSize(40).text(String(readiness.score), 70, y + 12);
  doc.fillColor('#000').fontSize(12).text('/ 100', 130, y + 30);
  doc.font('Helvetica-Bold').fontSize(14).text(readiness.band, 200, y + 16);
  doc.font('Helvetica').fontSize(9).fillColor(grey)
    .text('Score is calculated from recorded sales and expenses. It is an indicator, not a lending decision.', 200, y + 38, { width: W - 160 });

  // Key metrics
  y = 260;
  doc.fillColor(plum).font('Helvetica-Bold').fontSize(13).text('Key figures', 50, y);
  const metrics = [
    ['Total sales', `${cur} ${fmt(summary.revenue)}`],
    ['Total expenses', `${cur} ${fmt(summary.expenses)}`],
    ['Net profit', `${cur} ${fmt(summary.profit)}`],
    ['Profit margin', `${(summary.margin * 100).toFixed(0)}%`],
    ['Orders', String(summary.ordersCount)],
    ['Average order', `${cur} ${fmt(summary.avgOrder)}`],
    ['Customers (repeat)', `${summary.customers} (${summary.repeatCustomers})`],
    ['Indicative monthly repayment capacity', `${cur} ${fmt(readiness.indicativeRepayment)}`]
  ];
  y += 22;
  metrics.forEach((m, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 50 + col * (W / 2);
    const yy = y + row * 30;
    doc.fillColor(grey).font('Helvetica').fontSize(9).text(m[0], x, yy, { width: W / 2 - 10 });
    doc.fillColor('#000').font('Helvetica-Bold').fontSize(12).text(m[1], x, yy + 12, { width: W / 2 - 10 });
  });

  // Score breakdown
  y += 4 * 30 + 8;
  doc.fillColor(plum).font('Helvetica-Bold').fontSize(13).text('Score breakdown', 50, y);
  y += 22;
  readiness.components.forEach((c) => {
    doc.fillColor('#000').font('Helvetica').fontSize(10).text(c.label, 50, y, { width: 130 });
    doc.rect(185, y + 2, 150, 8).fill('#eadfd8');
    doc.rect(185, y + 2, 150 * (c.score / c.max), 8).fill(terracotta);
    doc.fillColor('#000').fontSize(9).text(`${c.score.toFixed(1)} / ${c.max}`, 342, y);
    doc.fillColor(grey).fontSize(9).text(c.detail, 395, y, { width: W - 345 });
    y += 21;
  });

  // Monthly table
  y += 8;
  doc.fillColor(plum).font('Helvetica-Bold').fontSize(13).text('Monthly performance', 50, y);
  y += 20;
  const cols = [50, 140, 250, 360, 450];
  ['Month', `Sales (${cur})`, `Expenses (${cur})`, `Profit (${cur})`, 'Orders'].forEach((h, i) => {
    doc.fillColor(grey).font('Helvetica-Bold').fontSize(9).text(h, cols[i], y);
  });
  y += 14;
  summary.monthly.forEach((m) => {
    [m.month, fmt(m.revenue), fmt(m.expenses), fmt(m.profit), String(m.orders)].forEach((v, i) => {
      doc.fillColor('#000').font('Helvetica').fontSize(10).text(v, cols[i], y);
    });
    y += 16;
  });

  // Recommendations
  y += 10;
  doc.fillColor(plum).font('Helvetica-Bold').fontSize(13).text('How to strengthen this score', 50, y);
  y += 20;
  [...readiness.recommendations, ...profile.tips.slice(0, 1)].forEach((r) => {
    doc.fillColor('#000').font('Helvetica').fontSize(10).text('-  ' + r, 50, y, { width: W });
    y += doc.heightOfString('-  ' + r, { width: W }) + 5;
  });

  // Footer
  doc.page.margins.bottom = 0;
  doc.fillColor(grey).fontSize(8).font('Helvetica')
    .text(
      'Generated by HerLedger from seller-entered records. Figures are self-reported and have not been audited. This report supports, and does not replace, a lender\'s own assessment.',
      50, doc.page.height - 46, { width: W, align: 'center' }
    );
}

module.exports = { computeSummary, computeReadiness, writeReportPdf };
