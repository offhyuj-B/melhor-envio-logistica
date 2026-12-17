import { FileText, Scale, Users, PackageCheck } from 'lucide-react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'

export default async function AdminDashboardPage() {
  const supabase = await createClient()
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
  }).format(new Date())
  const startOfDay = new Date(`${today}T00:00:00-03:00`)
  const startOfTomorrow = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000)

  const [invoicesResult, driversResult, pendingInvoicesResult, routesResult] = await Promise.all([
    supabase
      .from('invoices')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', startOfDay.toISOString())
      .lt('created_at', startOfTomorrow.toISOString()),
    supabase
      .from('profiles')
      .select('id, full_name, is_available_today')
      .eq('role', 'driver')
      .eq('active', true),
    supabase
      .from('invoices')
      .select('weight_kg')
      .eq('delivery_status', 'pending'),
    supabase
      .from('routes')
      .select('id, driver_id')
      .eq('route_date', today),
  ])

  const queryError =
    invoicesResult.error ??
    driversResult.error ??
    pendingInvoicesResult.error ??
    routesResult.error
  if (queryError) {
    throw new Error(`Não foi possível carregar o painel: ${queryError.message}`)
  }

  const routes = routesResult.data ?? []
  const routeIds = routes.map((route) => route.id)
  const stopsResult = routeIds.length
    ? await supabase
        .from('route_stops')
        .select('route_id, delivered_at')
        .in('route_id', routeIds)
    : { data: [], error: null }

  if (stopsResult.error) {
    throw new Error(`Não foi possível carregar as entregas: ${stopsResult.error.message}`)
  }

  const drivers = driversResult.data ?? []
  const driverNames = new Map(drivers.map((driver) => [driver.id, driver.full_name]))
  const routeDrivers = new Map(routes.map((route) => [route.id, route.driver_id]))
  const progressByDriver = new Map<string, { total: number; delivered: number }>()

  for (const stop of stopsResult.data ?? []) {
    const driverId = routeDrivers.get(stop.route_id)
    if (!driverId) {
      continue
    }
    const progress = progressByDriver.get(driverId) ?? { total: 0, delivered: 0 }
    progress.total += 1
    if (stop.delivered_at) {
      progress.delivered += 1
    }
    progressByDriver.set(driverId, progress)
  }

  const driverProgress = [...progressByDriver.entries()].map(([driverId, progress]) => ({
    id: driverId,
    name: driverNames.get(driverId) || 'Motorista',
    ...progress,
  }))
  const pendingWeight = (pendingInvoicesResult.data ?? []).reduce(
    (total, invoice) => total + Number(invoice.weight_kg ?? 0),
    0,
  )
  const totalStopsToday = (stopsResult.data ?? []).length
  const deliveredStopsToday = (stopsResult.data ?? []).filter(
    (stop) => stop.delivered_at !== null,
  ).length

  const summaries = [
    {
      label: 'Notas Hoje',
      value: String(invoicesResult.count ?? 0).padStart(2, '0'),
      icon: FileText,
      note: 'Notas fiscais recebidas hoje',
    },
    {
      label: 'Entregues Hoje / Total',
      value: `${deliveredStopsToday} / ${totalStopsToday}`,
      icon: PackageCheck,
      note: 'Entregas concluídas em notas recebidas hoje',
    },
    {
      label: 'Motoristas Disponíveis',
      value: String(drivers.filter((driver) => driver.is_available_today).length).padStart(2, '0'),
      icon: Users,
      note: 'Prontos para receber uma rota',
    },
    {
      label: 'Peso Total Pendente',
      value: `${pendingWeight.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg`,
      icon: Scale,
      note: 'Peso das notas ainda não entregues',
    },
  ]

  return (
    <main>
      <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-base font-semibold text-lime">OPERAÇÃO DE HOJE</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Visão geral
          </h1>
          <p className="mt-3 text-base leading-7 text-muted">
            Acompanhe os principais números da sua equipe.
          </p>
        </div>
        <Link href="/admin/notas" className="action-pill w-full sm:w-auto">
          <FileText className="size-5" aria-hidden="true" />
          Importar notas fiscais
        </Link>
      </header>

      <section
        aria-label="Resumo da operação"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {summaries.map(({ label, value, icon: Icon, note }) => (
          <article
            key={label}
            className="rounded-3xl border border-border bg-surface p-6 sm:p-7"
          >
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold text-foreground">{label}</h2>
              <Icon className="size-6 text-lime" aria-hidden="true" />
            </div>
            <p className="mt-6 font-mono text-4xl font-bold tracking-tight text-foreground">
              {value}
            </p>
            <p className="mt-3 text-base leading-7 text-muted">{note}</p>
          </article>
        ))}
      </section>

      <section className="mt-6 rounded-3xl border border-border bg-surface p-6 sm:p-7">
        <h2 className="text-xl font-semibold">Entregas por Motorista</h2>
        <p className="mt-2 text-base leading-7 text-muted">
          Acompanhe o andamento das rotas de hoje.
        </p>
        {driverProgress.length > 0 ? (
          <ul className="mt-5 space-y-5">
            {driverProgress.map((driver) => {
              const percent = driver.total
                ? Math.round((driver.delivered / driver.total) * 100)
                : 0
              return (
                <li key={driver.id}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{driver.name}</span>
                    <span className="text-base text-muted">
                      {driver.delivered} de {driver.total} entregas feitas
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`Entregas de ${driver.name}`}
                    aria-valuemin={0}
                    aria-valuemax={driver.total}
                    aria-valuenow={driver.delivered}
                    className="h-3 overflow-hidden rounded-full bg-background"
                  >
                    <div className="h-full rounded-full bg-lime" style={{ width: `${percent}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="mt-5 rounded-2xl border border-border bg-background p-4 text-base text-muted">
            Ainda não há rotas para os motoristas hoje.
          </p>
        )}
      </section>
    </main>
  )
}
