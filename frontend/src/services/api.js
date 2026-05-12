const API_BASE = '/api'

const request = async (endpoint, options = {}) => {
  const token = localStorage.getItem('token')
  const headers = {
    'Content-Type': 'application/json',
    ...(token && { Authorization: `Bearer ${token}` }),
    ...options.headers,
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  })

  const text = await response.text()
  let data = {}
  if (text) {
    try {
      data = JSON.parse(text)
    } catch (err) {
      data = { error: text }
    }
  }
  if (!response.ok) throw new Error(data.error || 'Request failed')
  return data
}

export const api = {
  login: (email, password) => request('/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  register: (name, email, password, role) => request('/register', { method: 'POST', body: JSON.stringify({ name, email, password, role }) }),
  getBooks: (search) => request(`/books${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  getBook: (id) => request(`/books/${id}`),
  addBook: (book) => request('/books', { method: 'POST', body: JSON.stringify(book) }),
  createBorrowRequest: (bookTitleId, loanTerm) => request('/borrow-requests', { method: 'POST', body: JSON.stringify({ bookTitleId, loanTerm }) }),
  getBorrowRequests: () => request('/borrow-requests'),
  approveBorrowRequest: (id) => request(`/borrow-requests/${id}/approve`, { method: 'POST', body: JSON.stringify({}) }),
  rejectBorrowRequest: (id, reason) => request(`/borrow-requests/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }),
  getLoans: () => request('/loans'),
  returnLoan: (barcode, returnedAt) => request('/loans/return', { method: 'POST', body: JSON.stringify({ barcode, returnedAt }) }),
  getFines: () => request('/fines'),
  payFine: (id) => request(`/fines/${id}/pay`, { method: 'POST', body: JSON.stringify({}) }),
  verifyPayment: (outTradeNo) => request(`/payments/${encodeURIComponent(outTradeNo)}/verify`),
  getUsers: () => request('/users'),
  updateUser: (id, data) => request(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  getProfile: () => request('/users/profile'),
}
