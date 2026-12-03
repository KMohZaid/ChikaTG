import { Link } from 'react-router-dom'
import { AccountSwitcher } from './AccountSwitcher'

export function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3">
        <Link to="/" className="group flex shrink-0 items-center gap-2 whitespace-nowrap">
          <img
            src="/logo.png"
            alt="ChikaTG logo"
            className="size-8 shrink-0 rounded-xl object-cover shadow-sm transition-transform group-hover:scale-105"
          />
          <span className="font-heading text-base tracking-tight text-zinc-50 sm:text-lg">
            ChikaTG
          </span>
        </Link>

        <div className="flex min-w-0 shrink-0 items-center">
          <AccountSwitcher />
        </div>
      </div>
    </header>
  )
}
