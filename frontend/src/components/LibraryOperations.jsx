import React, { useEffect, useState } from 'react'
import { api } from '../services/api'

const requestStatusLabel = {
  pending: '待审批',
  approved: '已批准',
  rejected: '已拒绝',
}

const loanStatusLabel = {
  active: '借阅中',
  returned: '已归还',
}

const fineStatusLabel = {
  pending: '待支付',
  paid: '已支付',
}

const loanTermLabel = {
  demo_overdue: '逾期演示',
  7: '7天',
  14: '14天',
  30: '30天',
}

const todayIso = () => new Date().toISOString().slice(0, 10)
const centsToYuan = (cents) => (Number(cents || 0) / 100).toFixed(2)

const LibraryOperations = () => {
  const [activeTab, setActiveTab] = useState('books')
  const [books, setBooks] = useState([])
  const [requests, setRequests] = useState([])
  const [loans, setLoans] = useState([])
  const [fines, setFines] = useState([])
  const [loading, setLoading] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [newBook, setNewBook] = useState({ isbn: '', title: '', author: '', description: '', copyCount: 1 })
  const [copyForm, setCopyForm] = useState({ bookTitleId: '', copyCount: 1 })
  const [returnForm, setReturnForm] = useState({ barcode: '', returnedAt: todayIso() })
  const [selectedBookDetails, setSelectedBookDetails] = useState(null)

  useEffect(() => {
    loadAll()
  }, [])

  const loadAll = async () => {
    setLoading(true)
    try {
      const [bookData, requestData, loanData, fineData] = await Promise.all([
        api.getBooks(),
        api.getBorrowRequests(),
        api.getLoans(),
        api.getFines(),
      ])
      setBooks(bookData)
      setRequests(requestData)
      setLoans(loanData)
      setFines(fineData)
    } catch (err) {
      setMessage(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleAddBook = async (e) => {
    e.preventDefault()
    setMessage('')
    try {
      await api.addBook({ ...newBook, copyCount: Number(newBook.copyCount) })
      setNewBook({ isbn: '', title: '', author: '', description: '', copyCount: 1 })
      setMessage('新书目与初始副本已添加')
      await loadAll()
    } catch (err) {
      setMessage(err.message)
    }
  }

  const handleAddCopies = async (e) => {
    e.preventDefault()
    setMessage('')
    const selectedBook = books.find((book) => String(book.id) === String(copyForm.bookTitleId))
    if (!selectedBook) {
      setMessage('请选择已有书目')
      return
    }

    try {
      await api.addBook({
        isbn: selectedBook.isbn,
        title: selectedBook.title,
        author: selectedBook.author,
        description: selectedBook.description || '',
        copyCount: Number(copyForm.copyCount),
      })
      setCopyForm({ bookTitleId: '', copyCount: 1 })
      setMessage(`已为《${selectedBook.title}》追加副本`)
      await loadAll()
    } catch (err) {
      setMessage(err.message)
    }
  }

  const openBookDetails = async (bookId) => {
    setDetailLoading(true)
    setMessage('')
    try {
      setSelectedBookDetails(await api.getBook(bookId))
    } catch (err) {
      setMessage(err.message)
    } finally {
      setDetailLoading(false)
    }
  }

  const handleApprove = async (id) => {
    setMessage('')
    try {
      const loan = await api.approveBorrowRequest(id)
      setMessage(`已批准借出，条码：${loan.barcode}，应还日：${loan.due_at}`)
      await loadAll()
    } catch (err) {
      setMessage(err.message)
    }
  }

  const handleReject = async (id) => {
    setMessage('')
    try {
      await api.rejectBorrowRequest(id, '馆员拒绝')
      setMessage('申请已拒绝')
      await loadAll()
    } catch (err) {
      setMessage(err.message)
    }
  }

  const handleReturn = async (e) => {
    e.preventDefault()
    setMessage('')
    try {
      const result = await api.returnLoan(returnForm.barcode, returnForm.returnedAt)
      const fineText = result.fine ? `，生成罚款 ${centsToYuan(result.fine.amount_cents)} 元` : ''
      setMessage(`归还成功，逾期 ${result.daysOverdue} 天${fineText}`)
      setReturnForm({ barcode: '', returnedAt: todayIso() })
      await loadAll()
    } catch (err) {
      setMessage(err.message)
    }
  }

  const tabs = [
    { key: 'books', label: '书目与副本' },
    { key: 'requests', label: '借阅审批' },
    { key: 'returns', label: '归还办理' },
    { key: 'loans', label: '借阅记录' },
    { key: 'fines', label: '罚款记录' },
  ]

  const pendingRequests = requests.filter((item) => item.status === 'pending')
  const activeLoans = loans.filter((loan) => loan.status === 'active')
  const pendingFines = fines.filter((fine) => fine.status === 'pending')
  const loanByRequestId = loans.reduce((acc, loan) => {
    if (loan.borrow_request_id) acc[loan.borrow_request_id] = loan
    return acc
  }, {})

  return (
    <div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <Metric label="书目数量" value={books.length} tone="blue" />
        <Metric label="待审批申请" value={pendingRequests.length} tone="amber" />
        <Metric label="借阅中" value={activeLoans.length} tone="green" />
        <Metric label="待支付罚款" value={pendingFines.length} tone="red" />
      </div>

      <div className="flex gap-2 mb-6 flex-wrap">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-5 py-2 rounded-lg font-medium ${activeTab === tab.key ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-100'}`}
          >
            {tab.label}
          </button>
        ))}
        <button onClick={loadAll} className="px-5 py-2 rounded-lg font-medium bg-blue-100 text-blue-700 hover:bg-blue-200">
          刷新
        </button>
      </div>

      {message && <div className="mb-4 p-3 bg-blue-50 text-blue-700 rounded-lg">{message}</div>}
      {loading && <div className="mb-4 p-3 bg-white rounded-lg text-gray-600">加载中...</div>}

      {activeTab === 'books' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl shadow-md p-6">
            <h2 className="text-lg font-semibold mb-4">新增书目</h2>
            <form onSubmit={handleAddBook} className="space-y-4">
              <Input label="ISBN *" value={newBook.isbn} onChange={(value) => setNewBook({ ...newBook, isbn: value })} required />
              <Input label="书名 *" value={newBook.title} onChange={(value) => setNewBook({ ...newBook, title: value })} required />
              <Input label="作者 *" value={newBook.author} onChange={(value) => setNewBook({ ...newBook, author: value })} required />
              <Input label="初始副本数 *" type="number" min="1" max="50" value={newBook.copyCount} onChange={(value) => setNewBook({ ...newBook, copyCount: value })} required />
              <div>
                <label className="block text-sm text-gray-600 mb-1">描述</label>
                <textarea
                  value={newBook.description}
                  onChange={(e) => setNewBook({ ...newBook, description: e.target.value })}
                  rows={3}
                  className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button type="submit" className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                创建书目
              </button>
            </form>
          </div>

          <div className="bg-white rounded-xl shadow-md p-6">
            <h2 className="text-lg font-semibold mb-4">追加副本</h2>
            <form onSubmit={handleAddCopies} className="space-y-4">
              <div>
                <label className="block text-sm text-gray-600 mb-1">已有书目 *</label>
                <select
                  value={copyForm.bookTitleId}
                  onChange={(e) => setCopyForm({ ...copyForm, bookTitleId: e.target.value })}
                  className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                  required
                >
                  <option value="">选择书目</option>
                  {books.map((book) => (
                    <option key={book.id} value={book.id}>
                      {book.title} / {book.isbn}
                    </option>
                  ))}
                </select>
              </div>
              <Input label="追加副本数 *" type="number" min="1" max="50" value={copyForm.copyCount} onChange={(value) => setCopyForm({ ...copyForm, copyCount: value })} required />
              {copyForm.bookTitleId && (
                <SelectedBookSummary book={books.find((book) => String(book.id) === String(copyForm.bookTitleId))} />
              )}
              <button type="submit" className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                追加副本
              </button>
            </form>
          </div>

          <div className="lg:col-span-2">
            <Table title={`书目目录 (${books.length})`} empty={books.length === 0}>
            <thead className="bg-gray-50">
              <tr>
                <Th>书名</Th>
                <Th>ISBN</Th>
                <Th>总副本</Th>
                <Th>可借</Th>
                <Th>已借</Th>
                <Th>副本</Th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {books.map((book) => (
                <tr key={book.id}>
                  <Td>{book.title}</Td>
                  <Td mono>{book.isbn}</Td>
                  <Td>{book.totalCopies}</Td>
                  <Td>{book.availableCopies}</Td>
                  <Td>{book.borrowedCopies}</Td>
                  <Td>
                    <button onClick={() => openBookDetails(book.id)} className="px-3 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200">
                      查看
                    </button>
                  </Td>
                </tr>
              ))}
            </tbody>
            </Table>
          </div>

          <div className="lg:col-span-2">
            <CopyDetails details={selectedBookDetails} loading={detailLoading} />
          </div>
        </div>
      )}

      {activeTab === 'requests' && (
        <Table title="借阅申请" empty={requests.length === 0}>
          <thead className="bg-gray-50">
            <tr>
              <Th>读者</Th>
              <Th>图书</Th>
              <Th>ISBN</Th>
              <Th>借期</Th>
              <Th>建议条码</Th>
              <Th>最终条码</Th>
              <Th>应还日</Th>
              <Th>状态</Th>
              <Th>操作</Th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {requests.map((item) => (
              <RequestRow
                key={item.id}
                item={item}
                loan={loanByRequestId[item.id]}
                onApprove={handleApprove}
                onReject={handleReject}
              />
            ))}
          </tbody>
        </Table>
      )}

      {activeTab === 'returns' && (
        <div className="bg-white rounded-xl shadow-md p-6 max-w-xl">
          <h2 className="text-lg font-semibold mb-4">归还办理</h2>
          <form onSubmit={handleReturn} className="space-y-4">
            <Input label="图书条码 *" value={returnForm.barcode} onChange={(value) => setReturnForm({ ...returnForm, barcode: value })} required />
            <Input label="归还日期 *" type="date" value={returnForm.returnedAt} onChange={(value) => setReturnForm({ ...returnForm, returnedAt: value })} required />
            <button type="submit" className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
              确认归还
            </button>
          </form>
          {activeLoans.length > 0 && (
            <div className="mt-6 border-t pt-4">
              <h3 className="font-medium text-gray-800 mb-3">当前借阅中条码</h3>
              <div className="space-y-2">
                {activeLoans.map((loan) => (
                  <button
                    key={loan.id}
                    onClick={() => setReturnForm({ ...returnForm, barcode: loan.barcode })}
                    className="block w-full text-left px-3 py-2 bg-gray-50 rounded-lg hover:bg-gray-100"
                  >
                    <span className="font-mono text-sm">{loan.barcode}</span>
                    <span className="ml-3 text-sm text-gray-600">{loan.title} / {loan.reader_email}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'loans' && (
        <Table title="借阅记录" empty={loans.length === 0}>
          <thead className="bg-gray-50">
            <tr>
              <Th>读者</Th>
              <Th>图书</Th>
              <Th>ISBN</Th>
              <Th>条码</Th>
              <Th>借出日</Th>
              <Th>应还日</Th>
              <Th>归还日</Th>
              <Th>状态</Th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loans.map((loan) => (
              <tr key={loan.id}>
                <Td>{loan.reader_email}</Td>
                <Td>{loan.title}</Td>
                <Td mono>{loan.isbn}</Td>
                <Td mono>{loan.barcode}</Td>
                <Td>{loan.borrowed_at}</Td>
                <Td>{loan.due_at}</Td>
                <Td>{loan.returned_at || '-'}</Td>
                <Td>{loanStatusLabel[loan.status]}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {activeTab === 'fines' && (
        <Table title="罚款记录" empty={fines.length === 0}>
          <thead className="bg-gray-50">
            <tr>
              <Th>读者</Th>
              <Th>图书</Th>
              <Th>ISBN</Th>
              <Th>条码</Th>
              <Th>应还日</Th>
              <Th>归还日</Th>
              <Th>逾期天数</Th>
              <Th>金额</Th>
              <Th>状态</Th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {fines.map((fine) => (
              <tr key={fine.id}>
                <Td>{fine.reader_email}</Td>
                <Td>{fine.title}</Td>
                <Td mono>{fine.isbn}</Td>
                <Td mono>{fine.barcode}</Td>
                <Td>{fine.due_at}</Td>
                <Td>{fine.returned_at}</Td>
                <Td>{fine.days_overdue}</Td>
                <Td>{centsToYuan(fine.amount_cents)} 元</Td>
                <Td>{fineStatusLabel[fine.status]}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  )
}

const Input = ({ label, value, onChange, type = 'text', ...props }) => (
  <div>
    <label className="block text-sm text-gray-600 mb-1">{label}</label>
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
      {...props}
    />
  </div>
)

const Metric = ({ label, value, tone }) => {
  const toneClass = {
    blue: 'bg-blue-50 text-blue-700',
    amber: 'bg-yellow-50 text-yellow-700',
    green: 'bg-green-50 text-green-700',
    red: 'bg-red-50 text-red-700',
  }[tone]

  return (
    <div className="bg-white rounded-xl shadow-md p-5">
      <p className="text-sm text-gray-500">{label}</p>
      <p className={`mt-2 inline-flex min-w-12 justify-center rounded-lg px-3 py-1 text-2xl font-bold ${toneClass}`}>{value}</p>
    </div>
  )
}

const CopyDetails = ({ details, loading }) => {
  if (loading) {
    return <div className="bg-white rounded-xl shadow-md p-6 text-gray-600">副本加载中...</div>
  }
  if (!details) {
    return <div className="bg-white rounded-xl shadow-md p-6 text-gray-500">选择书目后查看每份 copy 的 barcode 与状态。</div>
  }

  return (
    <Table title={`${details.title} 的副本`} empty={!details.copies || details.copies.length === 0}>
      <thead className="bg-gray-50">
        <tr>
          <Th>Barcode</Th>
          <Th>状态</Th>
          <Th>创建时间</Th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {details.copies.map((copy) => (
          <tr key={copy.id}>
            <Td mono>{copy.barcode}</Td>
            <Td>{copy.status === 'available' ? '可借' : '已借出'}</Td>
            <Td>{copy.created_at}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  )
}

const SelectedBookSummary = ({ book }) => {
  if (!book) return null

  return (
    <div className="rounded-lg bg-gray-50 p-4 text-sm text-gray-700">
      <div className="font-medium text-gray-800">{book.title}</div>
      <div className="mt-1 font-mono text-xs text-gray-500">{book.isbn}</div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <div>
          <p className="text-gray-500">总副本</p>
          <p className="font-semibold">{book.totalCopies}</p>
        </div>
        <div>
          <p className="text-gray-500">可借</p>
          <p className="font-semibold">{book.availableCopies}</p>
        </div>
        <div>
          <p className="text-gray-500">已借</p>
          <p className="font-semibold">{book.borrowedCopies}</p>
        </div>
      </div>
    </div>
  )
}

const RequestRow = ({ item, loan, onApprove, onReject }) => (
  <tr>
    <Td>{item.reader_email}</Td>
    <Td>{item.title}</Td>
    <Td mono>{item.isbn}</Td>
    <Td>{loanTermLabel[item.loan_term]}</Td>
    <Td mono>{item.suggested_barcode || '-'}</Td>
    <Td mono>{loan?.barcode || '-'}</Td>
    <Td>{loan?.due_at || '-'}</Td>
    <Td>{requestStatusLabel[item.status]}</Td>
    <Td>
      {item.status === 'pending' && (
        <div className="flex gap-2">
          <button onClick={() => onApprove(item.id)} className="px-3 py-1 bg-green-100 text-green-700 rounded hover:bg-green-200">
            批准
          </button>
          <button onClick={() => onReject(item.id)} className="px-3 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200">
            拒绝
          </button>
        </div>
      )}
    </Td>
  </tr>
)

const Table = ({ title, empty, children }) => (
  <div className="bg-white rounded-xl shadow-md p-6 overflow-x-auto">
    <h2 className="text-lg font-semibold mb-4">{title}</h2>
    {empty ? <div className="text-center py-8 text-gray-500">暂无数据</div> : <table className="w-full">{children}</table>}
  </div>
)

const Th = ({ children }) => <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">{children}</th>
const Td = ({ children, mono }) => <td className={`px-4 py-3 text-gray-700 ${mono ? 'font-mono text-sm' : ''}`}>{children}</td>

export default LibraryOperations
