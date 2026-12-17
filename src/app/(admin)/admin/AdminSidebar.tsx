'use client'

import { Truck, FileText, LayoutDashboard, LogOut, Route, BarChart3 } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const links = [
  { href: '/admin', label: 'Visão Geral', icon: LayoutDashboard },
  { href: '/admin/notas', label: 'Notas Fiscais', icon: FileText },
  { href: '/admin/frota', label: 'Caminhões e Motoristas', icon: Truck },
  { href: '/admin/rotas', label: 'Rotas do Dia', icon: Route },
  { href: '/admin/estatisticas', label: 'Estatísticas', icon: BarChart3 },
]

export function AdminSidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const [signingOut, setSigningOut] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function signOut() {
    setSigningOut(true)
    setErrorMessage(null)
    try {
      const { error } = await createClient().auth.signOut()
      if (error) {
        setErrorMessage(`Não foi possível sair agora: ${error.message}`)
        setSigningOut(false)
        return
      }

      router.replace('/login')
      router.refresh()
    } catch {
      setErrorMessage('Não foi possível sair agora. Verifique sua conexão e tente novamente.')
      setSigningOut(false)
    }
  }

  return (
    <aside className="flex flex-col border-b border-border bg-surface md:sticky md:top-0 md:h-screen md:w-72 md:shrink-0 md:border-b-0 md:border-r">
      <div className="flex items-center gap-3 px-5 py-5 md:px-7 md:py-8">
        <div className="flex size-11 items-center justify-center rounded-2xl bg-lime font-mono text-xl font-bold text-background">
          M
        </div>
        <div>
          <p className="text-base font-bold tracking-wide">MELHOR ENVIO</p>
          <p className="text-base text-muted">Painel administrativo</p>
        </div>
      </div>

      <nav
        aria-label="Navegação administrativa"
        className="flex gap-2 overflow-x-auto px-4 pb-4 md:flex-col md:px-5"
      >
        {links.map(({ href, label, icon: Icon }) => {
          const active =
            href === '/admin' ? pathname === href : pathname.startsWith(href)

          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-14 shrink-0 items-center gap-3 rounded-2xl border px-4 text-base font-semibold transition-colors md:min-h-12 ${
                active
                  ? 'border-lime/40 bg-lime/10 text-lime md:border-lime'
                  : 'border-transparent text-muted hover:bg-background hover:text-foreground'
              }`}
            >
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </Link>
          )
        })}
      </nav>

      <div className="hidden px-7 pb-7 pt-6 text-base leading-7 text-muted md:block">
        Organize as notas e acompanhe as entregas da sua equipe.
      </div>

      <div className="mt-auto border-t border-border p-4 md:p-5">
        {errorMessage && (
          <p role="alert" className="mb-3 rounded-2xl border border-error/40 bg-error/10 px-3 py-2 text-sm text-red-200">
            {errorMessage}
          </p>
        )}
        <button
          type="button"
          onClick={signOut}
          disabled={signingOut}
          className="secondary-pill w-full"
        >
          <LogOut className="size-5" aria-hidden="true" />
          {signingOut ? 'Saindo...' : 'Sair'}
        </button>
      </div>
    </aside>
  )
}
