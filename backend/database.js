const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const dbDir = process.env.DB_DIR || __dirname;
const dbPath = path.join(dbDir, 'library.db');
const db = new sqlite3.Database(dbPath);

const run = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function(err) {
    if (err) reject(err);
    else resolve(this);
  });
});

const get = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => {
    if (err) reject(err);
    else resolve(row);
  });
});

const all = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => {
    if (err) reject(err);
    else resolve(rows);
  });
});

const todayIso = () => new Date().toISOString().slice(0, 10);

const addDays = (dateIso, days) => {
  const date = new Date(`${dateIso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const barcodeFromId = (id) => `XDU-COPY-${String(id).padStart(6, '0')}`;

async function createTables() {
  await run(`CREATE TABLE IF NOT EXISTS Users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('reader', 'admin', 'librarian')),
    active INTEGER DEFAULT 1
  )`);

  await run(`CREATE TABLE IF NOT EXISTS Books (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    author TEXT NOT NULL,
    description TEXT,
    isbn TEXT UNIQUE,
    status TEXT DEFAULT 'available' CHECK(status IN ('available', 'checked_out'))
  )`);

  await run(`CREATE TABLE IF NOT EXISTS BookTitles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    isbn TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    author TEXT NOT NULL,
    description TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS BookCopies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    book_title_id INTEGER NOT NULL,
    barcode TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available', 'borrowed')),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (book_title_id) REFERENCES BookTitles(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS BorrowRequests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reader_id INTEGER NOT NULL,
    book_title_id INTEGER NOT NULL,
    suggested_copy_id INTEGER,
    loan_term TEXT NOT NULL CHECK(loan_term IN ('demo_overdue', '7', '14', '30')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
    reason TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    decided_at TEXT,
    decided_by INTEGER,
    loan_id INTEGER,
    FOREIGN KEY (reader_id) REFERENCES Users(id),
    FOREIGN KEY (book_title_id) REFERENCES BookTitles(id),
    FOREIGN KEY (suggested_copy_id) REFERENCES BookCopies(id),
    FOREIGN KEY (decided_by) REFERENCES Users(id),
    FOREIGN KEY (loan_id) REFERENCES Loans(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS Loans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reader_id INTEGER NOT NULL,
    book_copy_id INTEGER NOT NULL,
    borrow_request_id INTEGER,
    borrowed_at TEXT NOT NULL,
    due_at TEXT NOT NULL,
    returned_at TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'returned')),
    FOREIGN KEY (reader_id) REFERENCES Users(id),
    FOREIGN KEY (book_copy_id) REFERENCES BookCopies(id),
    FOREIGN KEY (borrow_request_id) REFERENCES BorrowRequests(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS Fines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    loan_id INTEGER NOT NULL UNIQUE,
    reader_id INTEGER NOT NULL,
    amount_cents INTEGER NOT NULL,
    days_overdue INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid')),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    paid_at TEXT,
    FOREIGN KEY (loan_id) REFERENCES Loans(id),
    FOREIGN KEY (reader_id) REFERENCES Users(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS PaymentOrders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fine_id INTEGER NOT NULL,
    reader_id INTEGER NOT NULL,
    out_trade_no TEXT UNIQUE NOT NULL,
    alipay_trade_no TEXT,
    amount_cents INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'created' CHECK(status IN ('created', 'paid', 'failed')),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    paid_at TEXT,
    raw_response TEXT,
    FOREIGN KEY (fine_id) REFERENCES Fines(id),
    FOREIGN KEY (reader_id) REFERENCES Users(id)
  )`);
}

async function seedLegacyData() {
  const salt = bcrypt.genSaltSync(10);
  const users = [
    { name: '张三 Reader', email: 'reader@library.com', password: bcrypt.hashSync('123456', salt), role: 'reader' },
    { name: '李四 Admin', email: 'admin@library.com', password: bcrypt.hashSync('123456', salt), role: 'admin' },
    { name: '王五 Librarian', email: 'librarian@library.com', password: bcrypt.hashSync('123456', salt), role: 'librarian' }
  ];

  const books = [
    { title: 'JavaScript高级程序设计', author: 'Nicholas C. Zakas', description: '深入理解JavaScript的核心概念', isbn: '978-7-115-27579-0', status: 'available' },
    { title: '代码整洁之道', author: 'Robert C. Martin', description: '软件工程的实践指南', isbn: '978-7-115-21687-8', status: 'available' },
    { title: '设计模式：可复用面向对象软件的基础', author: 'Gang of Four', description: '经典设计模式著作', isbn: '978-7-111-07575-2', status: 'checked_out' },
    { title: '深入理解计算机系统', author: 'Randal E. Bryant', description: '计算机系统原理', isbn: '978-7-111-54493-7', status: 'available' },
    { title: '算法导论', author: 'Thomas H. Cormen', description: '算法领域经典教材', isbn: '978-7-111-40701-0', status: 'available' },
    { title: '人月神话', author: 'Frederick P. Brooks', description: '软件工程随笔', isbn: '978-7-302-15546-9', status: 'checked_out' },
    { title: '重构：改善既有代码的设计', author: 'Martin Fowler', description: '代码重构技术', isbn: '978-7-115-50864-5', status: 'available' },
    { title: '程序员修炼之道', author: 'Andrew Hunt', description: '从工匠到大师的修行之路', isbn: '978-7-121-19588-4', status: 'available' },
    { title: '领域驱动设计', author: 'Eric Evans', description: '软件核心复杂性应对之道', isbn: '978-7-115-36349-7', status: 'available' },
    { title: '测试驱动开发', author: 'Kent Beck', description: 'TDD实战指南', isbn: '978-7-5083-4395-0', status: 'available' }
  ];

  for (const user of users) {
    await run('INSERT OR IGNORE INTO Users (name, email, password, role) VALUES (?, ?, ?, ?)',
      [user.name, user.email, user.password, user.role]);
  }

  for (const book of books) {
    await run('INSERT OR IGNORE INTO Books (title, author, description, isbn, status) VALUES (?, ?, ?, ?, ?)',
      [book.title, book.author, book.description, book.isbn, book.status]);
  }
}

async function migrateLegacyBooks() {
  const existingTitles = await get('SELECT COUNT(*) AS count FROM BookTitles');
  if (existingTitles.count > 0) return;

  const reader = await get("SELECT id FROM Users WHERE role = 'reader' ORDER BY id LIMIT 1");
  const legacyBooks = await all('SELECT * FROM Books ORDER BY id');
  const borrowedAt = todayIso();

  for (const book of legacyBooks) {
    const titleResult = await run(
      'INSERT INTO BookTitles (isbn, title, author, description) VALUES (?, ?, ?, ?)',
      [book.isbn, book.title, book.author, book.description]
    );
    const copyStatus = book.status === 'checked_out' ? 'borrowed' : 'available';
    const copyResult = await run(
      'INSERT INTO BookCopies (book_title_id, barcode, status) VALUES (?, ?, ?)',
      [titleResult.lastID, `PENDING-${Date.now()}-${book.id}`, copyStatus]
    );
    await run('UPDATE BookCopies SET barcode = ? WHERE id = ?', [barcodeFromId(copyResult.lastID), copyResult.lastID]);

    if (copyStatus === 'borrowed' && reader) {
      await run(
        'INSERT INTO Loans (reader_id, book_copy_id, borrowed_at, due_at, status) VALUES (?, ?, ?, ?, ?)',
        [reader.id, copyResult.lastID, borrowedAt, addDays(borrowedAt, 14), 'active']
      );
    }
  }
}

async function initDatabase() {
  await run('PRAGMA foreign_keys = ON');
  await createTables();
  await seedLegacyData();
  await migrateLegacyBooks();
  console.log('Database initialized with Release 2 schema and mock data');
}

module.exports = { db, initDatabase };
