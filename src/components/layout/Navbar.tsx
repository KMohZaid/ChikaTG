import { Moon, Sun } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTheme } from '../../context/ThemeContext'
import { AccountSwitcher } from './AccountSwitcher'

export function Navbar() {
  const { theme, toggleTheme } = useTheme()

  return (
    <header className="sticky top-0 z-40 border-b border-primary-300/20 bg-background-50/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3">
        <Link to="/" className="group flex shrink-0 items-center gap-2 whitespace-nowrap">
          <img
            src="/logo.png"
            alt="ChikaTG logo"
            className="size-8 shrink-0 rounded-xl object-cover shadow-sm transition-transform group-hover:scale-105"
          />
          <span className="font-heading text-base tracking-tight text-text-950 sm:text-lg">
            ChikaTG
          </span>
        </Link>

        <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-primary-300/25 bg-background-100 text-text-800 transition hover:border-primary-300/50 hover:text-text-950"
          >
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>

          <AccountSwitcher />
        </div>
      </div>
    </header>
  )
}
