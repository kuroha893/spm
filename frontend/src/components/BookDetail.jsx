import React, { useState } from 'react'

const loanTermLabel = {
  demo_overdue: '逾期演示',
  7: '7天',
  14: '14天',
  30: '30天',
}

const BookDetail = ({ book, onClose, onBorrow }) => {
  const [loanTerm, setLoanTerm] = useState('14')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const canBorrow = book.availableCopies > 0 && onBorrow

  const handleBorrow = async () => {
    setSubmitting(true)
    setMessage('')
    setError('')
    try {
      await onBorrow(book.id, loanTerm)
      setMessage(`已提交借阅申请，借期：${loanTermLabel[loanTerm]}`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex justify-between items-start mb-4">
            <h2 className="text-2xl font-bold text-gray-800">{book.title}</h2>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl">&times;</button>
          </div>

          <div className="space-y-4">
            <div>
              <span className="text-gray-500 text-sm">作者</span>
              <p className="text-gray-800 font-medium">{book.author}</p>
            </div>

            <div>
              <span className="text-gray-500 text-sm">ISBN</span>
              <p className="text-gray-800 font-mono">{book.isbn}</p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500">总副本</p>
                <p className="text-lg font-semibold text-gray-800">{book.totalCopies}</p>
              </div>
              <div className="bg-green-50 rounded-lg p-3">
                <p className="text-xs text-gray-500">可借</p>
                <p className="text-lg font-semibold text-green-700">{book.availableCopies}</p>
              </div>
              <div className="bg-yellow-50 rounded-lg p-3">
                <p className="text-xs text-gray-500">已借</p>
                <p className="text-lg font-semibold text-yellow-700">{book.borrowedCopies}</p>
              </div>
            </div>

            <div>
              <span className="text-gray-500 text-sm">描述</span>
              <p className="text-gray-700 mt-1 leading-relaxed">{book.description}</p>
            </div>

            {onBorrow && (
              <div className="border-t pt-4 space-y-3">
                <label className="block text-sm text-gray-600">借期</label>
                <select
                  value={loanTerm}
                  onChange={(e) => setLoanTerm(e.target.value)}
                  className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="demo_overdue">逾期演示</option>
                  <option value="7">7天</option>
                  <option value="14">14天</option>
                  <option value="30">30天</option>
                </select>
                <button
                  onClick={handleBorrow}
                  disabled={!canBorrow || submitting}
                  className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting ? '提交中...' : '申请借阅'}
                </button>
                {!canBorrow && <p className="text-sm text-red-600">当前没有可借副本</p>}
                {message && <p className="text-sm text-green-600">{message}</p>}
                {error && <p className="text-sm text-red-600">{error}</p>}
              </div>
            )}
          </div>

          <button
            onClick={onClose}
            className="w-full mt-6 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}

export default BookDetail
