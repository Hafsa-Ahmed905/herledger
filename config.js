// Country profiles: currency, demo business, product catalog (used for pricing + AI prompt)
module.exports = {
  PK: {
    code: 'PK',
    country: 'Pakistan',
    currency: 'PKR',
    business: { name: 'Datté — Refined Sweetness', owner: 'Hafsa Ahmad', city: 'Lahore' },
    catalog: [
      { name: 'Classic Chocolate Dates Box', price: 1500, keys: ['chocolate date', 'choco date', 'classic', 'dates', 'khajoor', 'khajur', 'dabba', 'dabbe', 'box'] },
      { name: 'Almond Stuffed Dates Box', price: 1800, keys: ['almond', 'badam'] },
      { name: 'Gift Hamper', price: 3500, keys: ['hamper', 'gift'] }
    ],
    tips: [
      'Keep payments flowing through a bank account or mobile wallet (Easypaisa, JazzCash and similar). A transaction trail is the strongest proof of income.',
      'Record every sale the same day you receive the order. Even a rough record beats memory.'
    ]
  },
  LK: {
    code: 'LK',
    country: 'Sri Lanka',
    currency: 'LKR',
    business: { name: "Nimali's Handloom", owner: 'Nimali Perera', city: 'Kandy' },
    catalog: [
      { name: 'Handloom Saree', price: 6500, keys: ['saree', 'sari', 'handloom'] },
      { name: 'Batik Scarf', price: 1800, keys: ['batik', 'scarf'] },
      { name: 'Coconut Shell Bowl Set', price: 1200, keys: ['bowl', 'coconut', 'set'] }
    ],
    tips: [
      'Keep payments flowing through a bank account or a mobile payment app. A transaction trail is the strongest proof of income.',
      'Record every sale the same day you receive the order. Even a rough record beats memory.'
    ]
  }
};
