import { ArrowRight, AtSign, CheckCircle2, Lock, Shield, Sparkles, Sticker, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAccounts } from '../context/AccountContext'

export function HomePage() {
  const { activeAccount } = useAccounts()

  return (
    <div className="mx-auto max-w-6xl space-y-16 px-4 py-10 sm:px-6 sm:py-14">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-900 to-blue-950/40 p-8 shadow-xl sm:p-12">
        <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-blue-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-12 size-64 rounded-full bg-blue-400/10 blur-3xl" />

        <div className="relative max-w-2xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-950/80 px-3.5 py-1 text-xs font-medium text-zinc-300">
            <Shield className="size-3.5 text-blue-400" />
            <span>100% browser-based · Zero backend servers</span>
          </div>

          <h1 className="font-heading text-4xl leading-tight tracking-tight text-zinc-50 sm:text-5xl">
            Quick Telegram tools the official app forgot to build.
          </h1>

          <p className="text-base leading-relaxed text-zinc-300 sm:text-lg">
            ChikaTG lets you clean up your Telegram history and manage everyday tasks without installing a custom client. Everything runs privately inside your own browser — your chats never touch our servers.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/delete-all-in-group"
              className="inline-flex items-center gap-2 rounded-2xl bg-red-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg transition hover:bg-red-500"
            >
              <Trash2 className="size-4" />
              <span>Delete All My Messages in a Group</span>
              <ArrowRight className="size-4" />
            </Link>

            <Link
              to="/unreads-across-groups"
              className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-5 py-3.5 text-sm font-semibold text-white shadow-lg transition hover:bg-blue-500"
            >
              <AtSign className="size-4" />
              <span>Unreads Across Groups</span>
              <ArrowRight className="size-4" />
            </Link>

            <Link
              to={activeAccount ? '/login?add=1' : '/login'}
              className="inline-flex items-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-950 px-5 py-3.5 text-sm font-semibold text-zinc-100 transition hover:border-zinc-600 hover:bg-zinc-800"
            >
              <span>{activeAccount ? 'Add another account' : 'Connect Telegram account'}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Trust Strip */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <Lock className="size-5 text-blue-400" />
          <h2 className="mt-3 font-heading text-xl text-zinc-50">Stays on your device</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
            Your login lives locally inside your browser. Sign out anytime to wipe it completely.
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <CheckCircle2 className="size-5 text-emerald-400" />
          <h2 className="mt-3 font-heading text-xl text-zinc-50">Double-checked cleanup</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
            Every purge waits for Telegram to settle, verifies zero messages remain, and sweeps stragglers.
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <Sparkles className="size-5 text-blue-400" />
          <h2 className="mt-3 font-heading text-xl text-zinc-50">Multiple accounts</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
            Connect more than one Telegram account and switch between them from the top-right menu.
          </p>
        </div>
      </section>

      {/* Tools Grid */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-heading text-3xl text-zinc-50">Available Tools</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Focused helpers built for normal Telegram users — no developer setup required.
            </p>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          <Link
            to="/delete-all-in-group"
            className="group flex flex-col justify-between rounded-3xl border border-zinc-800 bg-zinc-900 p-6 transition hover:-translate-y-0.5 hover:border-red-500/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
                  <Trash2 className="size-5" />
                </span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-400">
                  Live
                </span>
              </div>
              <h3 className="mt-5 font-heading text-2xl text-zinc-50">
                Delete All in Group
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                Pick any basic group, supergroup, or forum, see how many messages you sent, and remove all of them for everyone with a 4-second safety hold.
              </p>
            </div>
            <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-red-400 group-hover:underline">
              Open tool <ArrowRight className="size-4" />
            </span>
          </Link>

          <Link
            to="/unreads-across-groups"
            className="group flex flex-col justify-between rounded-3xl border border-zinc-800 bg-zinc-900 p-6 transition hover:-translate-y-0.5 hover:border-blue-500/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-400">
                  <AtSign className="size-5" />
                </span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-400">
                  Live
                </span>
              </div>
              <h3 className="mt-5 font-heading text-2xl text-zinc-50">
                Unreads Across Groups
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                Inspect unread mentions, reactions, poll votes, and messages across groups, grouped by forum topic, and mark them as read.
              </p>
            </div>
            <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-400 group-hover:underline">
              Open tool <ArrowRight className="size-4" />
            </span>
          </Link>

          <div className="flex flex-col justify-between rounded-3xl border border-zinc-800 bg-zinc-900/70 p-6 opacity-90">
            <div>
              <div className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-zinc-800 text-zinc-300">
                  <Sticker className="size-5" />
                </span>
                <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-xs font-semibold text-zinc-300">
                  Coming soon
                </span>
              </div>
              <h3 className="mt-5 font-heading text-2xl text-zinc-50">
                Sticker Pack Manager
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                Create, reorder, clean up, and manage your custom sticker packs cleanly without fighting clunky bot menus.
              </p>
            </div>
            <span className="mt-6 text-xs font-medium text-zinc-500">
              In development
            </span>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="rounded-3xl border border-zinc-800 bg-zinc-900 p-6 sm:p-8">
        <h2 className="font-heading text-2xl text-zinc-50 sm:text-3xl">
          How deleting group messages works
        </h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-400">Step 1</p>
            <h3 className="mt-1 font-heading text-xl text-zinc-50">Scan a QR code</h3>
            <p className="mt-1.5 text-sm text-zinc-400">
              Connect in seconds from Telegram Settings &gt; Devices, or log in with your phone number.
            </p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-400">Step 2</p>
            <h3 className="mt-1 font-heading text-xl text-zinc-50">Pick a group</h3>
            <p className="mt-1.5 text-sm text-zinc-400">
              Click any group to open its Memo Card and check exactly how many messages you sent there.
            </p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-400">Step 3</p>
            <h3 className="mt-1 font-heading text-xl text-zinc-50">Hold 4 seconds &amp; verify</h3>
            <p className="mt-1.5 text-sm text-zinc-400">
              Hold the confirm button for 4 seconds, watch live progress, and let ChikaTG verify zero remain.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
