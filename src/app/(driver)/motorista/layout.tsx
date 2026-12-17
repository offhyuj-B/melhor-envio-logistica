import { redirect } from 'next/navigation'
import { DriverLogoutButton } from './DriverLogoutButton'
import { requireDriver } from '@/lib/supabase/require-driver'

export default async function DriverLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const authorization = await requireDriver()
  if (!authorization.authorized) {
    redirect(authorization.status === 401 ? '/login' : '/admin')
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex min-h-20 max-w-3xl items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-2xl bg-lime font-mono text-xl font-bold text-background">
              M
            </div>
            <div>
              <p className="text-base font-bold tracking-wide">MELHOR ENVIO</p>
              <p className="text-base text-muted">Área do motorista</p>
            </div>
          </div>
          <DriverLogoutButton />
        </div>
      </header>
      {children}
    </div>
  )
}
