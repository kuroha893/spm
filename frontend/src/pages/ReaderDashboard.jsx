import React, { useState, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { api } from '../services/api'
import BookDetail from '../components/BookDetail'
import ProfileModal from '../components/ProfileModal'

const statusLabel = {
  pending: '待审批',
  approved: '已批准',
  rejected: '已拒绝',
  active: '借阅中',
  returned: '已归还',
  paid: '已支付',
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

const centsToYuan = (cents) => (Number(cents || 0) / 100).toFixed(2)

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

const ReaderDashboard = () => {
  const { user, logout, updateUser } = useAuth()
  const [books, setBooks] = useState([])
  const [requests, setRequests] = useState([])
  const [loans, setLoans] = useState([])
  const [fines, setFines] = useState([])
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState('books')
  const [selectedBook, setSelectedBook] = useState(null)
  const [showProfile, setShowProfile] = useState(false)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    loadAll()
    const params = new URLSearchParams(window.location.search)
    const outTradeNo = params.get('outTradeNo')
    if (outTradeNo) {
      verifyPayment(outTradeNo)
    }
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
      setNotice(err.message)
    } finally {
      setLoading(false)
    }
  }

  const fetchBooks = async (searchQuery = '') => {
    setLoading(true)
    try {
      setBooks(await api.getBooks(searchQuery))
    } catch (err) {
      setNotice(err.message)
    } finally {
      setLoading(false)
    }
  }

  const verifyPayment = async (outTradeNo) => {
    try {
      const result = await api.verifyPayment(outTradeNo)
      setNotice(result.status === 'paid' ? '罚款支付已确认' : `支付状态：${result.tradeStatus}`)
      window.history.replaceState({}, '', window.location.pathname)
      const fineData = await api.getFines()
      setFines(fineData)
    } catch (err) {
      setNotice(err.message)
    }
  }

  const handleSearch = (e) => {
    e.preventDefault()
    fetchBooks(search)
  }

  const handleBorrow = async (bookTitleId, loanTerm) => {
    await api.createBorrowRequest(bookTitleId, loanTerm)
    setRequests(await api.getBorrowRequests())
    setBooks(await api.getBooks(search))
  }

  const handlePayFine = async (fineId) => {
    try {
      const result = await api.payFine(fineId)
      window.location.href = result.paymentUrl
    } catch (err) {
      setNotice(err.message)
    }
  }

  const tabs = [
    { key: 'books', label: '图书申请' },
    { key: 'requests', label: '我的申请' },
    { key: 'loans', label: '我的借阅' },
    { key: 'fines', label: '我的罚款' },
  ]

  const loanByRequestId = loans.reduce((acc, loan) => {
    if (loan.borrow_request_id) acc[loan.borrow_request_id] = loan
    return acc
  }, {})
  const pendingRequestCount = requests.filter((item) => item.status === 'pending').length
  const activeLoanCount = loans.filter((loan) => loan.status === 'active').length
  const pendingFineCount = fines.filter((fine) => fine.status === 'pending').length

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-xl font-bold text-gray-800">读者仪表板</h1>
          <div className="flex items-center gap-4">
            <span className="text-gray-600">欢迎，{user?.name}</span>
            <button onClick={() => setShowProfile(true)} className="px-4 py-2 text-blue-600 hover:bg-blue-50 rounded-lg">
              个人资料
            </button>
            <button onClick={logout} className="px-4 py-2 bg-red-100 text-red-600 hover:bg-red-200 rounded-lg">
              退出
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <Metric label="可申请书目" value={books.filter((book) => book.availableCopies > 0).length} tone="blue" />
          <Metric label="待审批申请" value={pendingRequestCount} tone="amber" />
          <Metric label="借阅中" value={activeLoanCount} tone="green" />
          <Metric label="待支付罚款" value={pendingFineCount} tone="red" />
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

        {notice && <div className="mb-4 p-3 bg-blue-50 text-blue-700 rounded-lg">{notice}</div>}

        {activeTab === 'books' && (
          <>
            <form onSubmit={handleSearch} className="flex gap-4 mb-8">
              <input
                type="text"
                placeholder="搜索书名、作者或 ISBN..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500"
              />
              <button type="submit" className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                搜索
              </button>
              <button type="button" onClick={() => { setSearch(''); fetchBooks('') }} className="px-6 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300">
                重置
              </button>
            </form>

            {loading ? (
              <div className="text-center py-12">加载中...</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {books.map((book) => (
                  <div key={book.id} onClick={() => setSelectedBook(book)} className="bg-white rounded-xl shadow-md p-6 hover:shadow-lg cursor-pointer transition-shadow">
                    <h3 className="text-lg font-semibold text-gray-800 mb-2">{book.title}</h3>
                    <p className="text-gray-600 mb-3">作者：{book.author}</p>
                    <p className="text-sm text-gray-500 mb-3 line-clamp-2">{book.description}</p>
                    <div className="flex justify-between items-center text-sm">
                      <span className="inline-flex items-center rounded-lg border border-green-200 bg-green-50 px-3 py-1 font-semibold text-green-700">
                        可借：{book.availableCopies}
                      </span>
                      <span className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 font-semibold text-blue-700">
                        总副本：{book.totalCopies}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 mt-3">ISBN: {book.isbn}</p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === 'requests' && (
          <TableEmpty empty={requests.length === 0} text="暂无借阅申请">
            <table className="w-full bg-white rounded-xl shadow-md overflow-hidden">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left">图书</th>
                  <th className="px-4 py-3 text-left">ISBN</th>
                  <th className="px-4 py-3 text-left">借期</th>
                  <th className="px-4 py-3 text-left">建议条码</th>
                  <th className="px-4 py-3 text-left">最终条码</th>
                  <th className="px-4 py-3 text-left">应还日</th>
                  <th className="px-4 py-3 text-left">状态</th>
                  <th className="px-4 py-3 text-left">申请时间</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {requests.map((item) => {
                  const loan = loanByRequestId[item.id]
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3">{item.title}</td>
                      <td className="px-4 py-3 font-mono text-sm">{item.isbn}</td>
                      <td className="px-4 py-3">{loanTermLabel[item.loan_term]}</td>
                      <td className="px-4 py-3 font-mono text-sm">{item.suggested_barcode || '-'}</td>
                      <td className="px-4 py-3 font-mono text-sm">{loan?.barcode || '-'}</td>
                      <td className="px-4 py-3">{loan?.due_at || '-'}</td>
                      <td className="px-4 py-3">{statusLabel[item.status]}</td>
                      <td className="px-4 py-3">{item.created_at}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </TableEmpty>
        )}

        {activeTab === 'loans' && (
          <TableEmpty empty={loans.length === 0} text="暂无借阅记录">
            <table className="w-full bg-white rounded-xl shadow-md overflow-hidden">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left">图书</th>
                  <th className="px-4 py-3 text-left">ISBN</th>
                  <th className="px-4 py-3 text-left">条码</th>
                  <th className="px-4 py-3 text-left">借出日</th>
                  <th className="px-4 py-3 text-left">应还日</th>
                  <th className="px-4 py-3 text-left">归还日</th>
                  <th className="px-4 py-3 text-left">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {loans.map((loan) => (
                  <tr key={loan.id}>
                    <td className="px-4 py-3">{loan.title}</td>
                    <td className="px-4 py-3 font-mono text-sm">{loan.isbn}</td>
                    <td className="px-4 py-3 font-mono text-sm">{loan.barcode}</td>
                    <td className="px-4 py-3">{loan.borrowed_at}</td>
                    <td className="px-4 py-3">{loan.due_at}</td>
                    <td className="px-4 py-3">{loan.returned_at || '-'}</td>
                    <td className="px-4 py-3">{statusLabel[loan.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableEmpty>
        )}

        {activeTab === 'fines' && (
          <TableEmpty empty={fines.length === 0} text="暂无罚款">
            <table className="w-full bg-white rounded-xl shadow-md overflow-hidden">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left">图书</th>
                  <th className="px-4 py-3 text-left">条码</th>
                  <th className="px-4 py-3 text-left">应还日</th>
                  <th className="px-4 py-3 text-left">归还日</th>
                  <th className="px-4 py-3 text-left">逾期天数</th>
                  <th className="px-4 py-3 text-left">金额</th>
                  <th className="px-4 py-3 text-left">状态</th>
                  <th className="px-4 py-3 text-left">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {fines.map((fine) => (
                  <tr key={fine.id}>
                    <td className="px-4 py-3">{fine.title}</td>
                    <td className="px-4 py-3 font-mono text-sm">{fine.barcode}</td>
                    <td className="px-4 py-3">{fine.due_at}</td>
                    <td className="px-4 py-3">{fine.returned_at}</td>
                    <td className="px-4 py-3">{fine.days_overdue}</td>
                    <td className="px-4 py-3">{centsToYuan(fine.amount_cents)} 元</td>
                    <td className="px-4 py-3">{fineStatusLabel[fine.status]}</td>
                    <td className="px-4 py-3">
                      {fine.status === 'pending' && (
                        <button onClick={() => handlePayFine(fine.id)} className="px-3 py-1 bg-blue-600 text-white rounded hover:bg-blue-700">
                          支付宝缴纳
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableEmpty>
        )}
      </main>

      {selectedBook && (
        <BookDetail book={selectedBook} onClose={() => setSelectedBook(null)} onBorrow={handleBorrow} />
      )}

      {showProfile && (
        <ProfileModal user={user} onClose={() => setShowProfile(false)} onUpdate={updateUser} />
      )}
    </div>
  )
}

const TableEmpty = ({ empty, text, children }) => {
  if (empty) return <div className="text-center py-12 bg-white rounded-xl shadow-md text-gray-500">{text}</div>
  return <div className="overflow-x-auto">{children}</div>
}

export default ReaderDashboard
