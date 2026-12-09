import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Navbar } from './components/layout/Navbar'
import { UpdateBanner } from './components/layout/UpdateBanner'
import { AccountProvider } from './context/AccountContext'
import { DeleteAllInGroupPage } from './pages/DeleteAllInGroupPage'
import { HomePage } from './pages/HomePage'
import { LoginPage } from './pages/LoginPage'
import { UnreadsAcrossGroupsPage } from './pages/UnreadsAcrossGroupsPage'

export function App() {
  return (
    <AccountProvider>
      <BrowserRouter>
        <div className="flex min-h-screen flex-col overflow-x-clip bg-zinc-950 text-zinc-100">
          <Navbar />
          <main className="flex-1">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/delete-all-in-group" element={<DeleteAllInGroupPage />} />
              <Route path="/unreads-across-groups" element={<UnreadsAcrossGroupsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <footer className="border-t border-zinc-800/80 py-6 text-center text-xs text-zinc-500">
            ChikaTG runs locally in your browser using Telegram’s official protocol.
          </footer>
          <UpdateBanner />
        </div>
      </BrowserRouter>
    </AccountProvider>
  )
}

export default App
