import { ArrowRight, CheckCircle2, Lock, Shield, Sparkles, Sticker, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAccounts } from '../context/AccountContext'

export function HomePage() {
  const { activeAccount } = useAccounts()

  return (
    <div className="mx-auto max-w-6xl space-y-16 px-4 py-10 sm:px-6 sm:py-14">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-primary-300/20 bg-gradient-to-br from-background-100 via-background-100 to-secondary-100/60 p-8 shadow-xl sm:p-12">
        <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-accent-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-12 size-64 rounded-full bg-primary-400/10 blur-3xl" />

        <div className="relative max-w-2xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary-300/30 bg-background-50/80 px-3.5 py-1 text-xs font-medium text-text-800">
            <Shield className="size-3.5 text-accent-500" />
            <span>100% browser-based · Zero backend servers</span>
          </div>

          <h1 className="font-heading text-4xl leading-tight tracking-tight text-text-950 sm:text-5xl">
            Quick Telegram tools the official app forgot to build.
          </h1>

          <p className="text-base leading-relaxed text-text-700 sm:text-lg">
            ChikaTG lets you clean up your Telegram history and manage everyday tasks without installing a custom client. Everything runs privately inside your own browser — your chats never touch our servers.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/delete-all-in-group"
              className="inline-flex items-center gap-2 rounded-2xl bg-accent-500 px-6 py-3.5 text-sm font-semibold text-[#f5f0f0] shadow-lg transition hover:bg-accent-600"
            >
              <Trash2 className="size-4" />
              <span>Delete All My Messages in a Group</span>
              <ArrowRight className="size-4" />
            </Link>

            <Link
              to={activeAccount ? '/login?add=1' : '/login'}
              className="inline-flex items-center gap-2 rounded-2xl border border-primary-300/35 bg-background-50 px-5 py-3.5 text-sm font-semibold text-text-950 transition hover:border-primary-300/60 hover:bg-background-200/50"
            >
              <span>{activeAccount ? 'Add another account' : 'Connect Telegram account'}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Trust Strip */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-primary-300/20 bg-background-100 p-5">
          <Lock className="size-5 text-accent-500" />
          <h2 className="mt-3 font-heading text-xl text-text-950">Stays on your device</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-text-700">
            Your login lives locally inside your browser. Sign out anytime to wipe it completely.
          </p>
        </div>

        <div className="rounded-2xl border border-primary-300/20 bg-background-100 p-5">
          <CheckCircle2 className="size-5 text-accent-500" />
          <h2 className="mt-3 font-heading text-xl text-text-950">Double-checked cleanup</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-text-700">
            Every purge waits for Telegram to settle, verifies zero messages remain, and sweeps stragglers.
          </p>
        </div>

        <div className="rounded-2xl border border-primary-300/20 bg-background-100 p-5">
          <Sparkles className="size-5 text-accent-500" />
          <h2 className="mt-3 font-heading text-xl text-text-950">Multiple accounts</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-text-700">
            Connect more than one Telegram account and switch between them from the top-right menu.
          </p>
        </div>
      </section>

      {/* Tools Grid */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-heading text-3xl text-text-950">Available Tools</h2>
            <p className="mt-1 text-sm text-text-700">
              Focused helpers built for normal Telegram users — no developer setup required.
            </p>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          <Link
            to="/delete-all-in-group"
            className="group flex flex-col justify-between rounded-3xl border border-primary-300/30 bg-background-100 p-6 transition hover:-translate-y-0.5 hover:border-accent-500/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-accent-500/15 text-accent-500">
                  <Trash2 className="size-5" />
                </span>
                <span className="rounded-full bg-accent-500 px-2.5 py-0.5 text-xs font-semibold text-[#f5f0f0]">
                  Live
                </span>
              </div>
              <h3 className="mt-5 font-heading text-2xl text-text-950">
                Delete All in Group
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-text-700">
                Pick any basic group, supergroup, or forum, see how many messages you sent, and remove all of them for everyone with a 4-second safety hold.
              </p>
            </div>
            <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-accent-500 group-hover:underline">
              Open tool <ArrowRight className="size-4" />
            </span>
          </Link>

          <div className="flex flex-col justify-between rounded-3xl border border-primary-300/20 bg-background-100/70 p-6 opacity-90">
            <div>
              <div className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-primary-200/70 text-text-900">
                  <Sticker className="size-5" />
                </span>
                <span className="rounded-full bg-secondary-200 px-2.5 py-0.5 text-xs font-semibold text-text-900">
                  Coming soon
                </span>
              </div>
              <h3 className="mt-5 font-heading text-2xl text-text-950">
                Sticker Pack Manager
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-text-700">
                Create, reorder, clean up, and manage your custom sticker packs cleanly without fighting clunky bot menus.
              </p>
            </div>
            <span className="mt-6 text-xs font-medium text-text-600">
              In development
            </span>
          </div>

          <div className="flex flex-col justify-between rounded-3xl border border-primary-300/15 bg-background-100/50 p-6 opacity-80">
            <div>
              <div className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-primary-200/50 text-text-900">
                  <Sparkles className="size-5" />
                </span>
                <span className="rounded-full bg-background-200 px-2.5 py-0.5 text-xs font-semibold text-text-800">
                  Planned
                </span>
              </div>
              <h3 className="mt-5 font-heading text-2xl text-text-950">
                More Everyday Utilities
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-text-700">
                Bulk leave inactive groups, export saved media lists, and clean up old drafts — all from one calm workspace.
              </p>
            </div>
            <span className="mt-6 text-xs font-medium text-text-600">
              More tools on the way
            </span>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="rounded-3xl border border-primary-300/20 bg-background-100 p-6 sm:p-8">
        <h2 className="font-heading text-2xl text-text-950 sm:text-3xl">
          How deleting group messages works
        </h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-accent-500">Step 1</p>
            <h3 className="mt-1 font-heading text-xl text-text-950">Scan a QR code</h3>
            <p className="mt-1.5 text-sm text-text-700">
              Connect in seconds from Telegram Settings &gt; Devices, or log in with your phone number.
            </p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-accent-500">Step 2</p>
            <h3 className="mt-1 font-heading text-xl text-text-950">Pick a group</h3>
            <p className="mt-1.5 text-sm text-text-700">
              Click any group to open its Memo Card and check exactly how many messages you sent there.
            </p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-accent-500">Step 3</p>
            <h3 className="mt-1 font-heading text-xl text-text-950">Hold 4 seconds &amp; verify</h3>
            <p className="mt-1.5 text-sm text-text-700">
              Hold the confirm button for 4 seconds, watch live progress, and let ChikaTG verify zero remain.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
