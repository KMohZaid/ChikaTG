import { Moon, Sun } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { useTheme } from '../../context/ThemeContext'
import { cn } from '../../lib/utils'
import { AccountSwitcher } from './AccountSwitcher'

export function Navbar() {
  const { theme, toggleTheme } = useTheme()

  return (
    <header className="sticky top-0 z-40 border-b border-primary-300/20 bg-background-50/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5 group">
            <img
              src="/favicon.svg"
              alt="ChikaTG logo"
              className="size-8 rounded-lg shadow-sm transition-transform group-hover:scale-105"
            />
            <span className="font-heading text-xl tracking-tight text-text-950">
              ChikaTG
            </span>
          </Link>

          <nav className="flex items-center gap-1">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                cn(
                  'hidden rounded-lg px-3 py-1.5 text-sm font-medium transition sm:inline-flex',
                  isActive
                    ? 'bg-primary-100 text-text-950'
                    : 'text-text-700 hover:bg-background-100 hover:text-text-950',
                )
              }
            >
              Home
            </NavLink>
            <NavLink
              to="/delete-all-in-group"
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 sm:text-sm',
                  isActive
                    ? 'bg-primary-100 text-text-950'
                    : 'text-text-700 hover:bg-background-100 hover:text-text-950',
                )
              }
            >
              Delete in Group
            </NavLink>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex size-9 items-center justify-center rounded-xl border border-primary-300/25 bg-background-100 text-text-800 transition hover:border-primary-300/50 hover:text-text-950"
          >
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>

          <AccountSwitcher />
        </div>
      </div>
    </header>
  )
}
