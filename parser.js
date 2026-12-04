const config = require('./config');

const NUM_WORDS = {
  // English
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dozen: 12,
  // Roman Urdu
  ek: 1, aik: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6,
  saat: 7, aath: 8, nau: 9, das: 10, darjan: 12,
  // Romanized Sinhala
  eka: 1, deka: 2, thuna: 3, hathara: 4, paha: 5
};

const SKIP_SENDERS = /^(me|you|seller|admin|owner|reply)$/i;

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

function addDays(base, n) {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return d;
}

function detectDate(text, today) {
  const t = text.toLowerCase();
  if (/\b(parso|day after tomorrow|ada paha)\b/.test(t)) return isoDate(addDays(today, 2));
  if (/\b(kal|tomorrow|heta|hetta)\b/.test(t)) return isoDate(addDays(today, 1));
  if (/\b(aaj|aj|today|ada)\b/.test(t)) return isoDate(today);
  const m = t.match(/\b(\d{1,2})\s*(din|days?|dawas)\b/);
  if (m) return isoDate(addDays(today, parseInt(m[1], 10)));
  return isoDate(addDays(today, 1));
}

function detectQty(text) {
  const t = text.toLowerCase();
  // "2 box", "x3", "3 pieces"
  let m = t.match(/(?:^|[\s(x×])(\d{1,3})\s*(?:x\s*)?(?:box(?:es)?|dabb[ae]|dabba|pcs?|pieces?|sets?|sarees?|saris?|scarf|scarves|hampers?|nos?)\b/);
  if (m) return parseInt(m[1], 10);
  m = t.match(/(?:x|×)\s*(\d{1,3})\b/);
  if (m) return parseInt(m[1], 10);
  for (const w of Object.keys(NUM_WORDS)) {
    if (new RegExp('\\b' + w + '\\b').test(t)) return NUM_WORDS[w];
  }
  // First small standalone number that is not a price
  const nums = [...t.matchAll(/\b(\d{1,2})\b/g)].map((x) => parseInt(x[1], 10));
  if (nums.length) return nums[0];
  return 1;
}

function detectExplicitTotal(text) {
  const m = text.match(/(?:rs\.?|pkr|lkr|rupees?)\s*([\d,]{3,})|([\d,]{3,})\s*(?:rs\.?|pkr|lkr|rupees?|rupiyay)/i);
  if (!m) return null;
  return parseInt((m[1] || m[2]).replace(/,/g, ''), 10);
}

function stripPrefix(line) {
  // WhatsApp export formats: "12/11/26, 4:32 pm - Ayesha: ..." or "[12/11/26, 4:32 pm] Ayesha: ..."
  return line.replace(/^\[?\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4},?\s*[^\]\-]*?[\]-]\s*/, '').trim();
}

function matchItem(text, catalog) {
  const t = text.toLowerCase();
  // Prefer more specific keys first (longest key wins)
  let best = null;
  let bestLen = 0;
  for (const item of catalog) {
    for (const k of item.keys) {
      if (t.includes(k) && k.length > bestLen) {
        best = item;
        bestLen = k.length;
      }
    }
  }
  return best;
}

function parseWithRules(text, country, today = new Date()) {
  const profile = config[country] || config.PK;
  const orders = [];
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  for (const raw of lines) {
    const line = stripPrefix(raw);
    let customer = 'Customer';
    let body = line;
    const m = line.match(/^([^:]{1,30}):\s*(.+)$/);
    if (m) {
      customer = m[1].trim();
      body = m[2].trim();
    }
    if (SKIP_SENDERS.test(customer)) continue;
    const item = matchItem(body, profile.catalog);
    if (!item) continue;
    const quantity = Math.max(1, detectQty(body));
    const explicit = detectExplicitTotal(body);
    const total = explicit || quantity * item.price;
    orders.push({
      customer,
      item: item.name,
      quantity,
      unit_price: Math.round(total / quantity),
      total,
      due_date: detectDate(body, today),
      notes: ''
    });
  }
  return orders;
}

async function parseWithAI(text, country, today = new Date()) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('No ANTHROPIC_API_KEY set');
  const profile = config[country] || config.PK;
  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

  const system = [
    'You extract customer orders from messy chat messages sent to a small home-based business.',
    'Messages may be in English, Roman Urdu, Urdu, Sinhala, Romanized Sinhala (Singlish) or Tamil, often mixed.',
    `Country: ${profile.country}. Currency: ${profile.currency}. Today's date: ${isoDate(today)}.`,
    'Product catalog (use these exact names and prices unless the customer states another price):',
    ...profile.catalog.map((c) => `- ${c.name}: ${c.price} ${profile.currency}`),
    'Resolve relative dates (kal = tomorrow, parso = day after tomorrow, aaj = today, heta = tomorrow) into YYYY-MM-DD.',
    'Ignore greetings, small talk and messages from the seller. One entry per ordered item.',
    'Respond with ONLY a JSON array, no prose, no markdown. Each element:',
    '{"customer": string, "item": string, "quantity": number, "unit_price": number, "total": number, "due_date": "YYYY-MM-DD", "notes": string}',
    'If there are no orders, respond with [].'
  ].join('\n');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      max_tokens: 2000,
      system,
      messages: [{ role: 'user', content: String(text).slice(0, 12000) }]
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Claude API ${res.status}: ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  const out = (data.content || []).map((b) => b.text || '').join('').trim();
  const jsonText = out.slice(out.indexOf('['), out.lastIndexOf(']') + 1);
  const arr = JSON.parse(jsonText);
  return arr
    .map((o) => {
      const quantity = Math.max(1, Number(o.quantity) || 1);
      const total = Number(o.total) || quantity * (Number(o.unit_price) || 0);
      return {
        customer: String(o.customer || 'Customer'),
        item: String(o.item || 'Item'),
        quantity,
        unit_price: Number(o.unit_price) || Math.round(total / quantity),
        total,
        due_date: /^\d{4}-\d{2}-\d{2}$/.test(o.due_date) ? o.due_date : isoDate(addDays(today, 1)),
        notes: String(o.notes || '')
      };
    })
    .filter((o) => o.total > 0);
}

// Tries Claude first, falls back to the offline rule-based parser so the demo never breaks.
async function parseChat(text, country) {
  const today = new Date();
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const orders = await parseWithAI(text, country, today);
      return { orders, source: 'ai' };
    } catch (e) {
      const orders = parseWithRules(text, country, today);
      return { orders, source: 'rules', warning: 'AI parsing failed, used offline parser: ' + e.message };
    }
  }
  return {
    orders: parseWithRules(text, country, today),
    source: 'rules',
    warning: 'Demo mode: no ANTHROPIC_API_KEY set, so the offline parser was used.'
  };
}

module.exports = { parseChat, parseWithRules };
