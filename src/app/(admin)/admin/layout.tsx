import { redirect } from 'next/navigation'
import { AdminSidebar } from './AdminSidebar'
import { requireAdmin } from '@/lib/supabase/require-admin'

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const authorization = await requireAdmin()
  if (!authorization.authorized) {
    redirect(authorization.status === 401 ? '/login' : '/motorista')
  }

  return (
    <div className="min-h-screen bg-background text-foreground md:flex">
      <AdminSidebar />
      <div className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-7xl px-5 py-7 sm:px-8 md:py-10">
          {children}
        </div>
      </div>
    </div>
  )
}
