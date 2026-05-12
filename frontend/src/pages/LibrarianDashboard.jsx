import React from 'react'
import { useAuth } from '../contexts/AuthContext'
import LibraryOperations from '../components/LibraryOperations'

const LibrarianDashboard = () => {
  const { user, logout } = useAuth()

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-xl font-bold text-gray-800">图书管理员仪表板</h1>
          <div className="flex items-center gap-4">
            <span className="text-gray-600">欢迎，{user?.name}</span>
            <button onClick={logout} className="px-4 py-2 bg-red-100 text-red-600 hover:bg-red-200 rounded-lg">
              退出
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-8">
        <LibraryOperations />
      </main>
    </div>
  )
}

export default LibrarianDashboard
