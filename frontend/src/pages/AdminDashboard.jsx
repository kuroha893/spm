import React, { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { api } from '../services/api'
import LibraryOperations from '../components/LibraryOperations'

const roleLabel = { reader: '读者', admin: '管理员', librarian: '图书管理员' }

const AdminDashboard = () => {
  const { user, logout } = useAuth()
  const [users, setUsers] = useState([])
  const [activeTab, setActiveTab] = useState('users')
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')

  useEffect(() => {
    fetchUsers()
  }, [])

  const fetchUsers = async () => {
    setLoading(true)
    try {
      setUsers(await api.getUsers())
    } catch (err) {
      setMessage(err.message)
    } finally {
      setLoading(false)
    }
  }

  const toggleUserStatus = async (userId, currentActive) => {
    try {
      const userToUpdate = users.find((u) => u.id === userId)
      await api.updateUser(userId, { name: userToUpdate.name, active: !currentActive })
      setUsers(users.map((u) => u.id === userId ? { ...u, active: !currentActive } : u))
    } catch (err) {
      setMessage(err.message)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-xl font-bold text-gray-800">管理员仪表板</h1>
          <div className="flex items-center gap-4">
            <span className="text-gray-600">欢迎，{user?.name}</span>
            <button onClick={logout} className="px-4 py-2 bg-red-100 text-red-600 hover:bg-red-200 rounded-lg">
              退出
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="flex gap-2 mb-6">
          <button
            onClick={() => setActiveTab('users')}
            className={`px-6 py-2 rounded-lg font-medium ${activeTab === 'users' ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-100'}`}
          >
            用户管理
          </button>
          <button
            onClick={() => setActiveTab('library')}
            className={`px-6 py-2 rounded-lg font-medium ${activeTab === 'library' ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-100'}`}
          >
            图书流通
          </button>
        </div>

        {message && <div className="mb-4 p-3 bg-blue-50 text-blue-700 rounded-lg">{message}</div>}

        {activeTab === 'users' && (
          <div className="bg-white rounded-xl shadow-md p-6">
            <h2 className="text-lg font-semibold mb-4">用户列表</h2>
            {loading ? (
              <div className="text-center py-8">加载中...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">ID</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">姓名</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">邮箱</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">角色</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">状态</th>
                      <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 text-gray-800">{u.id}</td>
                        <td className="px-4 py-3 text-gray-800">{u.name}</td>
                        <td className="px-4 py-3 text-gray-600">{u.email}</td>
                        <td className="px-4 py-3 text-gray-600">{roleLabel[u.role]}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-1 rounded-full text-xs font-medium ${u.active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                            {u.active ? '启用' : '禁用'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => toggleUserStatus(u.id, u.active)}
                            className={`px-3 py-1 rounded text-sm ${u.active ? 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200' : 'bg-green-100 text-green-700 hover:bg-green-200'}`}
                          >
                            {u.active ? '禁用' : '启用'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'library' && <LibraryOperations />}
      </main>
    </div>
  )
}

export default AdminDashboard
