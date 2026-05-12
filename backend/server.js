const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const AlipaySdkModule = require('alipay-sdk');
const { db, initDatabase } = require('./database');

const AlipaySdk = AlipaySdkModule.default || AlipaySdkModule;

const app = express();
const PORT = Number(process.env.PORT || 3001);
const JWT_SECRET = process.env.JWT_SECRET || 'library-secret-key-2024';
const FINE_PER_DAY_CENTS = 100;
const LOAN_TERMS = new Set(['demo_overdue', '7', '14', '30']);

app.use(cors());
app.use(bodyParser.json());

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

const dayDiff = (startIso, endIso) => {
  const start = new Date(`${startIso}T00:00:00.000Z`);
  const end = new Date(`${endIso}T00:00:00.000Z`);
  return Math.floor((end - start) / 86400000);
};

const barcodeFromId = (id) => `XDU-COPY-${String(id).padStart(6, '0')}`;

const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'No token provided' });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(403).json({ error: 'Invalid token' });
  }
};

const requireRoles = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
};

const getAvailableCopy = (bookTitleId) => get(
  `SELECT * FROM BookCopies
   WHERE book_title_id = ? AND status = 'available'
   ORDER BY id
   LIMIT 1`,
  [bookTitleId]
);

const normalizeBook = (book) => ({
  ...book,
  totalCopies: Number(book.totalCopies || 0),
  availableCopies: Number(book.availableCopies || 0),
  borrowedCopies: Number(book.borrowedCopies || 0),
  status: Number(book.availableCopies || 0) > 0 ? 'available' : 'borrowed'
});

const bookListQuery = (where = '', params = []) => all(
  `SELECT
     bt.id,
     bt.isbn,
     bt.title,
     bt.author,
     bt.description,
     COUNT(bc.id) AS totalCopies,
     SUM(CASE WHEN bc.status = 'available' THEN 1 ELSE 0 END) AS availableCopies,
     SUM(CASE WHEN bc.status = 'borrowed' THEN 1 ELSE 0 END) AS borrowedCopies
   FROM BookTitles bt
   LEFT JOIN BookCopies bc ON bc.book_title_id = bt.id
   ${where}
   GROUP BY bt.id
   ORDER BY bt.id DESC`,
  params
);

const buildDueDate = (borrowedAt, loanTerm) => {
  if (loanTerm === 'demo_overdue') return addDays(borrowedAt, -1);
  return addDays(borrowedAt, Number(loanTerm));
};

const getAlipaySdk = () => {
  const required = [
    'ALIPAY_APP_ID',
    'ALIPAY_PRIVATE_KEY',
    'ALIPAY_PUBLIC_KEY',
    'ALIPAY_GATEWAY',
    'ALIPAY_RETURN_URL'
  ];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    const error = new Error(`Missing Alipay config: ${missing.join(', ')}`);
    error.statusCode = 500;
    throw error;
  }

  return new AlipaySdk({
    appId: process.env.ALIPAY_APP_ID,
    privateKey: process.env.ALIPAY_PRIVATE_KEY.replace(/\\n/g, '\n'),
    alipayPublicKey: process.env.ALIPAY_PUBLIC_KEY.replace(/\\n/g, '\n'),
    gateway: process.env.ALIPAY_GATEWAY
  });
};

const extractAlipayTrade = (result) => {
  const payload = result?.alipay_trade_query_response || result?.response || result;
  return {
    status: payload?.trade_status,
    tradeNo: payload?.trade_no,
    raw: payload
  };
};

app.post('/api/register', asyncHandler(async (req, res) => {
  const { name, email, password, role = 'reader' } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email and password are required' });
  }
  if (!['reader', 'admin', 'librarian'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }

  const hashedPassword = bcrypt.hashSync(password, 10);
  try {
    const result = await run('INSERT INTO Users (name, email, password, role) VALUES (?, ?, ?, ?)',
      [name, email, hashedPassword, role]);
    const token = jwt.sign({ userId: result.lastID, email, role }, JWT_SECRET);
    res.json({ token, user: { id: result.lastID, name, email, role } });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(400).json({ error: 'Email already exists' });
    }
    throw err;
  }
}));

app.post('/api/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = await get('SELECT * FROM Users WHERE email = ?', [email]);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  if (!user.active) {
    return res.status(403).json({ error: 'Account disabled' });
  }

  const token = jwt.sign({ userId: user.id, email: user.email, role: user.role }, JWT_SECRET);
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

app.get('/api/books', asyncHandler(async (req, res) => {
  const { search } = req.query;
  const where = search ? 'WHERE bt.title LIKE ? OR bt.author LIKE ? OR bt.isbn LIKE ?' : '';
  const params = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];
  const books = await bookListQuery(where, params);
  res.json(books.map(normalizeBook));
}));

app.get('/api/books/:id', asyncHandler(async (req, res) => {
  const books = await bookListQuery('WHERE bt.id = ?', [req.params.id]);
  if (books.length === 0) {
    return res.status(404).json({ error: 'Book not found' });
  }

  const copies = await all(
    'SELECT id, barcode, status, created_at FROM BookCopies WHERE book_title_id = ? ORDER BY id',
    [req.params.id]
  );
  res.json({ ...normalizeBook(books[0]), copies });
}));

app.post('/api/books', authenticateToken, requireRoles('admin', 'librarian'), asyncHandler(async (req, res) => {
  const { isbn, title, author, description = '', copyCount = 1 } = req.body;
  const count = Number(copyCount);
  if (!isbn || !title || !author) {
    return res.status(400).json({ error: 'ISBN, title and author are required' });
  }
  if (!Number.isInteger(count) || count < 1 || count > 50) {
    return res.status(400).json({ error: 'copyCount must be an integer from 1 to 50' });
  }

  let bookTitle = await get('SELECT * FROM BookTitles WHERE isbn = ?', [isbn]);
  if (!bookTitle) {
    const result = await run(
      'INSERT INTO BookTitles (isbn, title, author, description) VALUES (?, ?, ?, ?)',
      [isbn, title, author, description]
    );
    bookTitle = { id: result.lastID, isbn, title, author, description };
  }

  const copies = [];
  for (let i = 0; i < count; i++) {
    const result = await run(
      'INSERT INTO BookCopies (book_title_id, barcode, status) VALUES (?, ?, ?)',
      [bookTitle.id, `PENDING-${Date.now()}-${i}`, 'available']
    );
    const barcode = barcodeFromId(result.lastID);
    await run('UPDATE BookCopies SET barcode = ? WHERE id = ?', [barcode, result.lastID]);
    copies.push({ id: result.lastID, barcode, status: 'available' });
  }

  const books = await bookListQuery('WHERE bt.id = ?', [bookTitle.id]);
  res.json({ ...normalizeBook(books[0]), copies });
}));

app.post('/api/borrow-requests', authenticateToken, requireRoles('reader'), asyncHandler(async (req, res) => {
  const { bookTitleId, loanTerm } = req.body;
  if (!bookTitleId || !LOAN_TERMS.has(String(loanTerm))) {
    return res.status(400).json({ error: 'bookTitleId and valid loanTerm are required' });
  }

  const bookTitle = await get('SELECT * FROM BookTitles WHERE id = ?', [bookTitleId]);
  if (!bookTitle) {
    return res.status(404).json({ error: 'Book not found' });
  }

  const copy = await getAvailableCopy(bookTitleId);
  if (!copy) {
    return res.status(400).json({ error: 'No available copy' });
  }

  const result = await run(
    `INSERT INTO BorrowRequests (reader_id, book_title_id, suggested_copy_id, loan_term, status)
     VALUES (?, ?, ?, ?, 'pending')`,
    [req.user.userId, bookTitleId, copy.id, String(loanTerm)]
  );

  res.json({
    id: result.lastID,
    reader_id: req.user.userId,
    book_title_id: Number(bookTitleId),
    suggested_copy_id: copy.id,
    loan_term: String(loanTerm),
    status: 'pending'
  });
}));

app.get('/api/borrow-requests', authenticateToken, asyncHandler(async (req, res) => {
  const where = req.user.role === 'reader' ? 'WHERE br.reader_id = ?' : '';
  const params = req.user.role === 'reader' ? [req.user.userId] : [];
  if (req.user.role !== 'reader' && !['admin', 'librarian'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const rows = await all(
    `SELECT
       br.*,
       u.name AS reader_name,
       u.email AS reader_email,
       bt.title,
       bt.author,
       bt.isbn,
       bc.barcode AS suggested_barcode
     FROM BorrowRequests br
     JOIN Users u ON u.id = br.reader_id
     JOIN BookTitles bt ON bt.id = br.book_title_id
     LEFT JOIN BookCopies bc ON bc.id = br.suggested_copy_id
     ${where}
     ORDER BY br.id DESC`,
    params
  );
  res.json(rows);
}));

app.post('/api/borrow-requests/:id/approve', authenticateToken, requireRoles('admin', 'librarian'), asyncHandler(async (req, res) => {
  const request = await get('SELECT * FROM BorrowRequests WHERE id = ?', [req.params.id]);
  if (!request) {
    return res.status(404).json({ error: 'Borrow request not found' });
  }
  if (request.status !== 'pending') {
    return res.status(400).json({ error: 'Borrow request is not pending' });
  }

  let copy = request.suggested_copy_id
    ? await get('SELECT * FROM BookCopies WHERE id = ? AND status = ?', [request.suggested_copy_id, 'available'])
    : null;
  if (!copy) {
    copy = await getAvailableCopy(request.book_title_id);
  }
  if (!copy) {
    return res.status(400).json({ error: 'No available copy' });
  }

  const borrowedAt = todayIso();
  const dueAt = buildDueDate(borrowedAt, request.loan_term);
  const loanResult = await run(
    `INSERT INTO Loans (reader_id, book_copy_id, borrow_request_id, borrowed_at, due_at, status)
     VALUES (?, ?, ?, ?, ?, 'active')`,
    [request.reader_id, copy.id, request.id, borrowedAt, dueAt]
  );
  await run("UPDATE BookCopies SET status = 'borrowed' WHERE id = ?", [copy.id]);
  await run(
    `UPDATE BorrowRequests
     SET status = 'approved', decided_at = CURRENT_TIMESTAMP, decided_by = ?, loan_id = ?
     WHERE id = ?`,
    [req.user.userId, loanResult.lastID, request.id]
  );

  res.json({
    id: loanResult.lastID,
    reader_id: request.reader_id,
    book_copy_id: copy.id,
    barcode: copy.barcode,
    borrowed_at: borrowedAt,
    due_at: dueAt,
    status: 'active'
  });
}));

app.post('/api/borrow-requests/:id/reject', authenticateToken, requireRoles('admin', 'librarian'), asyncHandler(async (req, res) => {
  const { reason = '' } = req.body;
  const request = await get('SELECT * FROM BorrowRequests WHERE id = ?', [req.params.id]);
  if (!request) {
    return res.status(404).json({ error: 'Borrow request not found' });
  }
  if (request.status !== 'pending') {
    return res.status(400).json({ error: 'Borrow request is not pending' });
  }

  await run(
    `UPDATE BorrowRequests
     SET status = 'rejected', reason = ?, decided_at = CURRENT_TIMESTAMP, decided_by = ?
     WHERE id = ?`,
    [reason, req.user.userId, request.id]
  );
  res.json({ message: 'Borrow request rejected' });
}));

app.get('/api/loans', authenticateToken, asyncHandler(async (req, res) => {
  const where = req.user.role === 'reader' ? 'WHERE l.reader_id = ?' : '';
  const params = req.user.role === 'reader' ? [req.user.userId] : [];
  if (req.user.role !== 'reader' && !['admin', 'librarian'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const rows = await all(
    `SELECT
       l.*,
       u.name AS reader_name,
       u.email AS reader_email,
       bc.barcode,
       bt.title,
       bt.author,
       bt.isbn
     FROM Loans l
     JOIN Users u ON u.id = l.reader_id
     JOIN BookCopies bc ON bc.id = l.book_copy_id
     JOIN BookTitles bt ON bt.id = bc.book_title_id
     ${where}
     ORDER BY l.id DESC`,
    params
  );
  res.json(rows);
}));

app.post('/api/loans/return', authenticateToken, requireRoles('admin', 'librarian'), asyncHandler(async (req, res) => {
  const { barcode, returnedAt = todayIso() } = req.body;
  if (!barcode) {
    return res.status(400).json({ error: 'barcode is required' });
  }

  const loan = await get(
    `SELECT l.*, bc.barcode
     FROM Loans l
     JOIN BookCopies bc ON bc.id = l.book_copy_id
     WHERE bc.barcode = ? AND l.status = 'active'`,
    [barcode]
  );
  if (!loan) {
    return res.status(404).json({ error: 'Active loan not found for barcode' });
  }

  await run("UPDATE Loans SET status = 'returned', returned_at = ? WHERE id = ?", [returnedAt, loan.id]);
  await run("UPDATE BookCopies SET status = 'available' WHERE id = ?", [loan.book_copy_id]);

  const daysOverdue = Math.max(0, dayDiff(loan.due_at, returnedAt));
  let fine = null;
  if (daysOverdue > 0) {
    const amountCents = daysOverdue * FINE_PER_DAY_CENTS;
    await run(
      `INSERT OR IGNORE INTO Fines (loan_id, reader_id, amount_cents, days_overdue, status)
       VALUES (?, ?, ?, ?, 'pending')`,
      [loan.id, loan.reader_id, amountCents, daysOverdue]
    );
    fine = await get('SELECT * FROM Fines WHERE loan_id = ?', [loan.id]);
  }

  res.json({ message: 'Book returned', daysOverdue, fine });
}));

app.get('/api/fines', authenticateToken, asyncHandler(async (req, res) => {
  const where = req.user.role === 'reader' ? 'WHERE f.reader_id = ?' : '';
  const params = req.user.role === 'reader' ? [req.user.userId] : [];
  if (req.user.role !== 'reader' && !['admin', 'librarian'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const rows = await all(
    `SELECT
       f.*,
       u.name AS reader_name,
       u.email AS reader_email,
       l.borrowed_at,
       l.due_at,
       l.returned_at,
       bc.barcode,
       bt.title,
       bt.author,
       bt.isbn
     FROM Fines f
     JOIN Users u ON u.id = f.reader_id
     JOIN Loans l ON l.id = f.loan_id
     JOIN BookCopies bc ON bc.id = l.book_copy_id
     JOIN BookTitles bt ON bt.id = bc.book_title_id
     ${where}
     ORDER BY f.id DESC`,
    params
  );
  res.json(rows);
}));

app.post('/api/fines/:id/pay', authenticateToken, requireRoles('reader'), asyncHandler(async (req, res) => {
  const fine = await get('SELECT * FROM Fines WHERE id = ? AND reader_id = ?', [req.params.id, req.user.userId]);
  if (!fine) {
    return res.status(404).json({ error: 'Fine not found' });
  }
  if (fine.status !== 'pending') {
    return res.status(400).json({ error: 'Fine is not pending' });
  }

  const existingOrder = await get(
    "SELECT * FROM PaymentOrders WHERE fine_id = ? AND status = 'created' ORDER BY id DESC LIMIT 1",
    [fine.id]
  );
  const outTradeNo = existingOrder?.out_trade_no || `FINE${fine.id}-${Date.now()}`;
  if (!existingOrder) {
    await run(
      `INSERT INTO PaymentOrders (fine_id, reader_id, out_trade_no, amount_cents, status)
       VALUES (?, ?, ?, ?, 'created')`,
      [fine.id, req.user.userId, outTradeNo, fine.amount_cents]
    );
  }

  const sdk = getAlipaySdk();
  const returnUrl = `${process.env.ALIPAY_RETURN_URL}?outTradeNo=${encodeURIComponent(outTradeNo)}`;
  const paymentUrl = sdk.pageExec('alipay.trade.page.pay', {
    method: 'GET',
    returnUrl,
    bizContent: {
      out_trade_no: outTradeNo,
      product_code: 'FAST_INSTANT_TRADE_PAY',
      subject: `图书馆逾期罚款 ${fine.id}`,
      body: `逾期 ${fine.days_overdue} 天`,
      total_amount: (fine.amount_cents / 100).toFixed(2)
    }
  });

  res.json({ outTradeNo, paymentUrl });
}));

app.get('/api/payments/:outTradeNo/verify', authenticateToken, asyncHandler(async (req, res) => {
  const order = await get('SELECT * FROM PaymentOrders WHERE out_trade_no = ?', [req.params.outTradeNo]);
  if (!order) {
    return res.status(404).json({ error: 'Payment order not found' });
  }
  if (req.user.role === 'reader' && order.reader_id !== req.user.userId) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  if (order.status === 'paid') {
    return res.json({ status: 'paid', order });
  }

  const sdk = getAlipaySdk();
  const result = await sdk.exec('alipay.trade.query', {
    bizContent: { out_trade_no: order.out_trade_no }
  });
  const trade = extractAlipayTrade(result);
  const paid = trade.status === 'TRADE_SUCCESS' || trade.status === 'TRADE_FINISHED';

  if (paid) {
    await run(
      `UPDATE PaymentOrders
       SET status = 'paid', alipay_trade_no = ?, paid_at = CURRENT_TIMESTAMP, raw_response = ?
       WHERE id = ?`,
      [trade.tradeNo || '', JSON.stringify(trade.raw || result), order.id]
    );
    await run("UPDATE Fines SET status = 'paid', paid_at = CURRENT_TIMESTAMP WHERE id = ?", [order.fine_id]);
  } else {
    await run('UPDATE PaymentOrders SET raw_response = ? WHERE id = ?', [JSON.stringify(trade.raw || result), order.id]);
  }

  const updatedOrder = await get('SELECT * FROM PaymentOrders WHERE id = ?', [order.id]);
  res.json({ status: updatedOrder.status, tradeStatus: trade.status || 'UNKNOWN', order: updatedOrder });
}));

app.get('/api/users', authenticateToken, requireRoles('admin'), asyncHandler(async (req, res) => {
  const users = await all('SELECT id, name, email, role, active FROM Users ORDER BY id');
  res.json(users);
}));

app.put('/api/users/:id', authenticateToken, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin' && req.user.userId !== Number(req.params.id)) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const { name, active } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'name is required' });
  }

  if (req.user.role === 'admin' && active !== undefined) {
    await run('UPDATE Users SET name = ?, active = ? WHERE id = ?', [name, active ? 1 : 0, req.params.id]);
  } else {
    await run('UPDATE Users SET name = ? WHERE id = ?', [name, req.params.id]);
  }
  res.json({ message: 'User updated' });
}));

app.get('/api/users/profile', authenticateToken, asyncHandler(async (req, res) => {
  const user = await get('SELECT id, name, email, role FROM Users WHERE id = ?', [req.user.userId]);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }
  res.json(user);
}));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(err.statusCode || 500).json({ error: err.message || 'Internal server error' });
});

async function startServer() {
  await initDatabase();
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/api/health`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
