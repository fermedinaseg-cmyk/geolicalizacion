const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      id            TEXT PRIMARY KEY,
      slug          TEXT UNIQUE NOT NULL,
      status        TEXT NOT NULL DEFAULT 'pending',   -- pending | paid | ready | expired
      amount_bob    TEXT NOT NULL,
      provider      TEXT NOT NULL,
      qr_id         TEXT,
      qr_image      TEXT,
      qr_expires_at TEXT,
      character_id  TEXT NOT NULL,
      audience      TEXT NOT NULL,
      sender_name   TEXT NOT NULL,
      recipient_name TEXT NOT NULL,
      recipient_phonetic TEXT,
      movie         TEXT,
      show_at       TEXT,
      cinema        TEXT,
      seats         TEXT,
      message       TEXT NOT NULL,
      email         TEXT NOT NULL,
      whatsapp      TEXT,
      accepted_at   TEXT,
      paid_at       TEXT,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_orders_qr ON orders(qr_id);
  `);
  return db;
}

module.exports = { openDb };
