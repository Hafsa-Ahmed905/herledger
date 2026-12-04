(function () {
  'use strict';

  const state = { country: 'PK', cfg: null, aiEnabled: false, parsed: [] };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) =>
    String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => Math.round(n).toLocaleString('en-US');
  const cur = () => (state.cfg ? state.cfg[state.country].currency : '');
  const q = () => '?country=' + state.country;

  async function api(path, opts) {
    const res = await fetch(path, opts);
    if (!res.ok) {
      let msg = 'Request failed';
      try { msg = (await res.json()).error || msg; } catch (e) { /* ignore */ }
      throw new Error(msg);
    }
    return res.json();
  }
  const post = (path, body) =>
    api(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2400);
  }

  // ---------- samples ----------
  const SAMPLES = {
    PK: [
      'Ayesha: Assalam o alaikum! 2 dabbe chocolate dates chahiye kal tak',
      'Sana: ek gift hamper bhej dena parso, Lahore DHA',
      'Hira: salam, kaise hain? 3 almond dates box please, aaj hi',
      'Maham: 4 box classic dates Rs 6000 mein ho jaye? kal',
      'Zainab: thanks for the last order, it was lovely!'
    ].join('\n'),
    LK: [
      'Dilani: mata batik scarf deka oni heta',
      'Kasun: 1 handloom saree Rs 7000 today please',
      'Priya: hi! I need 2 coconut shell bowl sets by tomorrow',
      'Shanika: saree eka thuna oni parso',
      'Ruwan: thank you, received safely'
    ].join('\n')
  };

  // ---------- navigation ----------
  function showTab(name) {
    $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
    $$('.panel').forEach((p) => p.classList.toggle('on', p.id === 'tab-' + name));
    if (name === 'dashboard') renderDashboard();
    if (name === 'orders') renderOrders();
    if (name === 'expenses') renderExpenses();
    if (name === 'report') renderReport();
  }
  function currentTab() {
    const b = $('#tabs button.on');
    return b ? b.dataset.tab : 'dashboard';
  }

  // ---------- dashboard ----------
  function gauge(score) {
    const r = 42, c = 2 * Math.PI * r, off = c * (1 - score / 100);
    return `<svg width="104" height="104" viewBox="0 0 104 104" aria-label="Score ${score} out of 100">
      <circle cx="52" cy="52" r="${r}" fill="none" stroke="#eadfd8" stroke-width="10"/>
      <circle cx="52" cy="52" r="${r}" fill="none" stroke="#c4553a" stroke-width="10" stroke-linecap="round"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 52 52)"/>
      <text x="52" y="58" text-anchor="middle" font-size="24" font-weight="800" fill="#5b2a4e">${score}</text>
    </svg>`;
  }

  function monthChart(monthly) {
    if (!monthly.length) return '<p class="muted">No data yet.</p>';
    const W = 460, H = 190, pad = 28;
    const max = Math.max(...monthly.map((m) => Math.max(m.revenue, m.expenses)), 1);
    const gw = (W - pad * 2) / monthly.length;
    const bw = Math.min(34, gw / 2.6);
    let out = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Monthly sales and expenses">`;
    out += `<line x1="${pad}" y1="${H - 26}" x2="${W - pad}" y2="${H - 26}" stroke="#eadfd8"/>`;
    monthly.forEach((m, i) => {
      const x = pad + gw * i + gw / 2;
      const hr = ((H - 60) * m.revenue) / max;
      const he = ((H - 60) * m.expenses) / max;
      out += `<rect x="${x - bw - 2}" y="${H - 26 - hr}" width="${bw}" height="${hr}" rx="4" fill="#c4553a"/>`;
      out += `<rect x="${x + 2}" y="${H - 26 - he}" width="${bw}" height="${he}" rx="4" fill="#5b2a4e"/>`;
      out += `<text x="${x}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#6b6670">${esc(m.month.slice(2))}</text>`;
      out += `<text x="${x - bw / 2 - 2}" y="${H - 30 - hr}" text-anchor="middle" font-size="10" fill="#2a2230">${(m.revenue / 1000).toFixed(0)}k</text>`;
    });
    return out + '</svg><div class="legend"><span><i style="background:#c4553a"></i>Sales</span><span><i style="background:#5b2a4e"></i>Expenses</span></div>';
  }

  async function renderDashboard() {
    const el = $('#tab-dashboard');
    const d = await api('/api/summary' + q());
    const s = d.summary, r = d.readiness, c = cur();
    const orders = (await api('/api/orders' + q())).slice(0, 6);
    el.innerHTML = `
      <div class="grid g4" style="margin-bottom:16px">
        <div class="kpi"><div class="l">Total sales</div><div class="v">${c} ${money(s.revenue)}</div><div class="s">${s.ordersCount} orders · avg ${c} ${money(s.avgOrder)}</div></div>
        <div class="kpi"><div class="l">Expenses</div><div class="v">${c} ${money(s.expenses)}</div><div class="s">${s.expenseCount} entries</div></div>
        <div class="kpi"><div class="l">Net profit</div><div class="v ${s.profit >= 0 ? 'pos' : 'neg'}">${c} ${money(s.profit)}</div><div class="s">margin ${(s.margin * 100).toFixed(0)}%</div></div>
        <div class="kpi"><div class="l">Customers</div><div class="v">${s.customers}</div><div class="s">${s.repeatCustomers} repeat buyers</div></div>
      </div>
      <div class="grid g2">
        <div class="card">
          <h3>Loan readiness</h3>
          <div class="gauge">${gauge(r.score)}
            <div><div class="band">${esc(r.band)}</div>
            <p class="muted" style="margin:4px 0 8px">Based on ${s.spanDays} days of records.</p>
            <button class="chip" data-go="report">View full report →</button></div>
          </div>
        </div>
        <div class="card"><h3>Sales vs expenses by month</h3>${monthChart(s.monthly)}</div>
      </div>
      <div class="grid g2">
        <div class="card"><h3>Best sellers</h3>
          ${s.topItems.map((t) => `<div class="row sb" style="padding:6px 0;border-bottom:1px solid #f3ebe5"><span>${esc(t.item)}</span><b>${c} ${money(t.revenue)}</b></div>`).join('') || '<p class="muted">No orders yet.</p>'}
        </div>
        <div class="card"><h3>Latest orders</h3>
          ${orders.map((o) => `<div class="row sb" style="padding:6px 0;border-bottom:1px solid #f3ebe5"><span>${esc(o.customer)} · ${o.quantity}× ${esc(o.item)}</span><b>${c} ${money(o.total)}</b></div>`).join('') || '<p class="muted">No orders yet.</p>'}
        </div>
      </div>`;
    $$('[data-go]', el).forEach((b) => b.addEventListener('click', () => showTab(b.dataset.go)));
  }

  // ---------- chat -> order ----------
  function renderParsed(result) {
    const box = $('#parsed');
    state.parsed = result.orders;
    const c = cur();
    if (!result.orders.length) {
      box.hidden = false;
      box.innerHTML = '<h2>No orders found</h2><p class="muted">Try adding the product name and quantity, for example “2 box classic dates kal tak”.</p>';
      return;
    }
    box.hidden = false;
    const banner = result.source === 'ai'
      ? '<div class="banner ok">Extracted with Claude AI. Please review before saving.</div>'
      : `<div class="banner">${esc(result.warning || 'Offline parser used.')} Please review before saving.</div>`;
    box.innerHTML = `
      <h2>${result.orders.length} order${result.orders.length > 1 ? 's' : ''} found</h2>
      ${banner}
      <div class="tablewrap"><table>
        <thead><tr><th>Customer</th><th>Item</th><th>Qty</th><th>Total (${c})</th><th>Due</th><th></th></tr></thead>
        <tbody>
        ${result.orders.map((o, i) => `
          <tr data-i="${i}">
            <td><input data-f="customer" value="${esc(o.customer)}"></td>
            <td><input data-f="item" value="${esc(o.item)}"></td>
            <td style="width:70px"><input data-f="quantity" type="number" min="1" value="${o.quantity}"></td>
            <td style="width:120px"><input data-f="total" type="number" min="1" value="${o.total}"></td>
            <td style="width:150px"><input data-f="due_date" type="date" value="${esc(o.due_date)}"></td>
            <td><button class="link" data-del="${i}">remove</button></td>
          </tr>`).join('')}
        </tbody></table></div>
      <div class="row gap" style="margin-top:14px">
        <button class="btn" id="saveParsed">Save ${result.orders.length} order${result.orders.length > 1 ? 's' : ''}</button>
      </div>`;
    $$('input', box).forEach((inp) =>
      inp.addEventListener('input', () => {
        const i = Number(inp.closest('tr').dataset.i);
        const f = inp.dataset.f;
        state.parsed[i][f] = ['quantity', 'total'].includes(f) ? Number(inp.value) : inp.value;
      })
    );
    $$('[data-del]', box).forEach((b) =>
      b.addEventListener('click', () => {
        state.parsed.splice(Number(b.dataset.del), 1);
        renderParsed({ ...result, orders: state.parsed });
      })
    );
    $('#saveParsed').addEventListener('click', async () => {
      const list = state.parsed.map((o) => ({ ...o, unit_price: Math.round(o.total / Math.max(1, o.quantity)) }));
      const res = await post('/api/orders', { country: state.country, orders: list });
      toast(res.saved + ' order(s) saved');
      box.hidden = true;
      $('#chatText').value = '';
      showTab('orders');
    });
  }

  async function doParse() {
    const text = $('#chatText').value.trim();
    if (!text) { toast('Paste a chat first'); return; }
    const btn = $('#parseBtn');
    btn.disabled = true;
    $('#parseStatus').textContent = 'Reading the chat…';
    try {
      renderParsed(await post('/api/parse', { country: state.country, text }));
    } catch (e) {
      toast(e.message);
    } finally {
      btn.disabled = false;
      $('#parseStatus').textContent = '';
    }
  }

  // ---------- orders ----------
  async function renderOrders() {
    const el = $('#tab-orders');
    const orders = await api('/api/orders' + q());
    const c = cur();
    el.innerHTML = `<div class="card"><h2>Orders</h2>
      <p class="muted">Tap a status badge to switch between pending and delivered. Showing the latest ${orders.length}.</p>
      <div class="tablewrap"><table>
        <thead><tr><th>Date</th><th>Customer</th><th>Item</th><th class="num">Qty</th><th class="num">Total (${c})</th><th>Status</th><th></th></tr></thead>
        <tbody>${orders.map((o) => `
          <tr>
            <td>${esc(o.order_date)}</td><td>${esc(o.customer)}</td><td>${esc(o.item)}</td>
            <td class="num">${o.quantity}</td><td class="num">${money(o.total)}</td>
            <td><span class="badge ${o.status}" data-st="${o.id}" data-cur="${o.status}">${o.status}</span></td>
            <td><button class="link" data-del="${o.id}">delete</button></td>
          </tr>`).join('') || '<tr><td colspan="7" class="muted">No orders yet. Use Chat → Order to add some.</td></tr>'}
        </tbody></table></div></div>`;
    $$('[data-st]', el).forEach((b) =>
      b.addEventListener('click', async () => {
        await api('/api/orders/' + b.dataset.st, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ status: b.dataset.cur === 'pending' ? 'delivered' : 'pending' })
        });
        renderOrders();
      })
    );
    $$('[data-del]', el).forEach((b) =>
      b.addEventListener('click', async () => {
        await api('/api/orders/' + b.dataset.del, { method: 'DELETE' });
        renderOrders();
      })
    );
  }

  // ---------- expenses ----------
  async function renderExpenses() {
    const el = $('#tab-expenses');
    const list = await api('/api/expenses' + q());
    const c = cur();
    const today = new Date().toISOString().slice(0, 10);
    el.innerHTML = `
      <div class="card"><h2>Add an expense</h2>
        <p class="muted">Lenders look at profit, not only sales. Record materials, packaging, delivery and ads.</p>
        <form id="expForm" class="form-row">
          <input name="category" placeholder="Category (e.g. Packaging)" required list="cats">
          <input name="amount" type="number" min="1" placeholder="Amount (${c})" required>
          <input name="date" type="date" value="${today}">
          <input name="note" placeholder="Note (optional)">
          <button class="btn" type="submit">Add</button>
        </form>
        <datalist id="cats"><option>Ingredients / Materials</option><option>Packaging</option><option>Delivery</option><option>Marketing</option><option>Utilities</option></datalist>
      </div>
      <div class="card"><h2>Recent expenses</h2>
        <div class="tablewrap"><table>
          <thead><tr><th>Date</th><th>Category</th><th class="num">Amount (${c})</th><th>Note</th><th></th></tr></thead>
          <tbody>${list.slice(0, 40).map((e) => `
            <tr><td>${esc(e.date)}</td><td>${esc(e.category)}</td><td class="num">${money(e.amount)}</td><td>${esc(e.note)}</td>
            <td><button class="link" data-del="${e.id}">delete</button></td></tr>`).join('')}
          </tbody></table></div></div>`;
    $('#expForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries(new FormData(ev.target).entries());
      try {
        await post('/api/expenses', { ...f, country: state.country });
        toast('Expense added');
        renderExpenses();
      } catch (e) { toast(e.message); }
    });
    $$('[data-del]', el).forEach((b) =>
      b.addEventListener('click', async () => {
        await api('/api/expenses/' + b.dataset.del, { method: 'DELETE' });
        renderExpenses();
      })
    );
  }

  // ---------- report ----------
  async function renderReport() {
    const el = $('#tab-report');
    const d = await api('/api/summary' + q());
    const s = d.summary, r = d.readiness, c = cur();
    el.innerHTML = `
      <div class="card">
        <div class="row sb gap">
          <div class="gauge">${gauge(r.score)}
            <div><div class="band">${esc(r.band)}</div>
            <p class="muted" style="margin:4px 0 0">Loan readiness for ${esc(d.country.business.name)}</p></div>
          </div>
          <a class="btn alt" href="/api/report.pdf${q()}" style="text-decoration:none">Download PDF report</a>
        </div>
      </div>
      <div class="grid g2">
        <div class="card"><h3>Score breakdown</h3>
          ${r.components.map((k) => `
            <div class="comp"><span>${esc(k.label)}</span>
              <div class="bar"><i style="width:${(k.score / k.max) * 100}%"></i></div>
              <b class="num">${k.score.toFixed(1)}/${k.max}</b>
              <small>${esc(k.detail)}</small></div>`).join('')}
        </div>
        <div>
          <div class="card"><h3>How to strengthen this score</h3>
            <ul class="reco">${r.recommendations.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
          <div class="card"><h3>What a lender sees</h3>
            <div class="row sb" style="padding:5px 0"><span>Average monthly profit</span><b>${c} ${money(r.avgMonthlyProfit)}</b></div>
            <div class="row sb" style="padding:5px 0"><span>Indicative monthly repayment capacity</span><b>${c} ${money(r.indicativeRepayment)}</b></div>
            <div class="row sb" style="padding:5px 0"><span>Records span</span><b>${s.spanDays} days</b></div>
            <p class="muted" style="margin-top:10px">Self-reported figures. An indicator to support, not replace, a lender's own assessment.</p>
          </div>
        </div>
      </div>`;
  }

  // ---------- header / country ----------
  function renderBizbar() {
    const b = state.cfg[state.country].business;
    $('#bizbar').innerHTML = `<b>${esc(b.name)}</b> &nbsp;·&nbsp; ${esc(b.owner)} &nbsp;·&nbsp; ${esc(b.city)}, ${esc(state.cfg[state.country].country)}`;
  }

  function setCountry(c) {
    state.country = c;
    $$('#countrySwitch button').forEach((b) => b.classList.toggle('on', b.dataset.c === c));
    renderBizbar();
    $('#parsed').hidden = true;
    showTab(currentTab());
  }

  async function init() {
    const cfg = await api('/api/config');
    state.cfg = cfg.countries;
    state.aiEnabled = cfg.aiEnabled;

    $$('#countrySwitch button').forEach((b) => b.addEventListener('click', () => setCountry(b.dataset.c)));
    $$('#tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
    $('#sampleBtn').addEventListener('click', () => { $('#chatText').value = SAMPLES[state.country]; });
    $('#clearBtn').addEventListener('click', () => { $('#chatText').value = ''; $('#parsed').hidden = true; });
    $('#parseBtn').addEventListener('click', doParse);

    renderBizbar();
    showTab('dashboard');
  }

  init().catch((e) => {
    document.body.insertAdjacentHTML('afterbegin', '<div class="banner">Could not load: ' + esc(e.message) + '</div>');
  });
})();
