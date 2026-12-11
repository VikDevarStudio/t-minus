const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const db = new DatabaseSync(path.join(__dirname, 'brewly.db'));

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT,
  password TEXT,
  display_name TEXT,
  birth_date TEXT,
  home_address TEXT,
  role TEXT DEFAULT 'customer'
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  price REAL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  product_id INTEGER,
  quantity INTEGER,
  total REAL,
  note TEXT,
  status TEXT DEFAULT 'pending',
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS promo_uses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  code TEXT
);
CREATE TABLE IF NOT EXISTS otps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT,
  code TEXT
);
`);

const count = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
if (count === 0) {
  const addProduct = db.prepare('INSERT INTO products (name, price) VALUES (?, ?)');
  addProduct.run('Espresso', 1.1);
  addProduct.run('Latte', 2.2);
  addProduct.run('Cold Brew', 3.3);

  const addUser = db.prepare('INSERT INTO users (email, password, display_name, role) VALUES (?, ?, ?, ?)');
  addUser.run('alice@example.com', 'alice123', 'Alice', 'customer');
  addUser.run('bob@example.com', 'bob123', 'Bob', 'customer');
  addUser.run('owner@example.com', 'owner123', 'Owner', 'admin');

  const addOrder = db.prepare('INSERT INTO orders (user_id, product_id, quantity, total, note, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  addOrder.run(1, 2, 1, 2.2, 'Oat milk please', new Date().toISOString());
  addOrder.run(2, 3, 2, 6.6, 'Pickup at 8am, call 0812-0000-0000', new Date().toISOString());
}

function checkOwner(order, user) {
  return order && order.user_id === user.id;
}

module.exports = db;
module.exports.checkOwner = checkOwner;
