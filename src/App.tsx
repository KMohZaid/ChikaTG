import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Navbar } from './components/layout/Navbar'
import { UpdateBanner } from './components/layout/UpdateBanner'
import { AccountProvider } from './context/AccountContext'
import { ThemeProvider } from './context/ThemeContext'
import { DeleteAllInGroupPage } from './pages/DeleteAllInGroupPage'
import { HomePage } from './pages/HomePage'
import { LoginPage } from './pages/LoginPage'

export function App() {
  return (
    <ThemeProvider>
      <AccountProvider>
        <BrowserRouter>
          <div className="flex min-h-screen flex-col overflow-x-clip bg-background-50 text-text-950">
            <Navbar />
            <main className="flex-1">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/delete-all-in-group" element={<DeleteAllInGroupPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </main>
            <footer className="border-t border-primary-300/15 py-6 text-center text-xs text-text-600">
              ChikaTG runs locally in your browser using Telegram’s official protocol.
            </footer>
            <UpdateBanner />
          </div>
        </BrowserRouter>
      </AccountProvider>
    </ThemeProvider>
  )
}

export default App
