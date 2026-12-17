'use client'

import { AlertTriangle, CheckCircle2, LoaderCircle, MapPin, Printer, Route, Truck } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

export type AdminRoute = {
  id: string
  driverName: string
  vehicleName: string
  plate: string | null
  maxWeightKg: number | null
  usedWeightKg: number
  zone: string
  status: string
  distanceMeters: number | null
  durationSeconds: number | null
  stops: Array<{
    id: string
    stopOrder: number
    deliveredAt: string | null
    invoiceNumber: string | null
    customerName: string | null
    fullAddress: string | null
    neighborhood: string | null
    weightKg: number | null
    volumes: number | null
    proofPhotoUrl: string | null
    proofPhotoError: boolean
  }>
}

type GenerationResult = {
  error?: string
  createdRoutes: number
  assignedInvoices: number
  omittedInvoices: Array<{
    invoice_number: string | null
    customer_name: string | null
    weight_kg: number | null
    reason: string
  }>
  omittedWeightKg: number
  capacityShortageKg: number
  totalCapacityKg: number
  omittedDrivers: string[]
  routes: Array<{
    driver: string
    vehicle: string
    plate: string
    distanceMeters: number
    estimatedTimeSeconds: number
  }>
  rodizioConflicts: Array<{
    driver: string
    plate: string
    invoiceNumbers: Array<string | null>
  }>
}

function rotationDay(plate: string | null) {
  const digit = (plate ?? '').replace(/\D/g, '').slice(-1)
  if (digit === '1' || digit === '2') return 'segunda-feira'
  if (digit === '3' || digit === '4') return 'terça-feira'
  if (digit === '5' || digit === '6') return 'quarta-feira'
  if (digit === '7' || digit === '8') return 'quinta-feira'
  if (digit === '9' || digit === '0') return 'sexta-feira'
  return null
}

function isRodizioToday(plate: string | null) {
  const day = rotationDay(plate)
  const today = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    timeZone: 'America/Sao_Paulo',
  })
    .format(new Date())
    .toLowerCase()
  return day !== null && day === today ? day : null
}

function formatWeight(weight: number) {
  return `${weight.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg`
}

function formatDuration(seconds: number | null) {
  if (seconds === null) return 'Tempo não informado'
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.round((seconds % 3600) / 60)
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`
}

export function RoutesManager({
  routes,
  routeDate,
}: {
  routes: AdminRoute[]
  routeDate: string
}) {
  const router = useRouter()
  const [generating, setGenerating] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [result, setResult] = useState<GenerationResult | null>(null)
  const [printRouteId, setPrintRouteId] = useState<string | null>(null)

  useEffect(() => {
    if (!printRouteId) return
    const handleAfterPrint = () => setPrintRouteId(null)
    window.addEventListener('afterprint', handleAfterPrint)
    const timeout = window.setTimeout(() => window.print(), 0)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('afterprint', handleAfterPrint)
    }
  }, [printRouteId])

  async function generateRoutes() {
    if (generating) return
    setGenerating(true)
    setErrorMessage(null)
    setResult(null)
    try {
      const response = await fetch('/api/routes/generate', { method: 'POST' })
      const payload = (await response.json()) as GenerationResult
      if (!response.ok) {
        throw new Error(payload.error ?? 'Não foi possível gerar as rotas.')
      }
      setResult(payload)
      router.refresh()
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Não foi possível gerar as rotas.',
      )
    } finally {
      setGenerating(false)
    }
  }

  return (
    <>
      <section className="mb-6 rounded-3xl border border-border bg-surface p-5 sm:p-7">
        <h2 className="text-xl font-semibold">Preparar as entregas de hoje</h2>
        <p className="mt-2 text-base leading-7 text-muted">
          As notas localizadas serão agrupadas por zona e distribuídas conforme o peso máximo dos caminhões disponíveis.
        </p>
        <button
          type="button"
          onClick={generateRoutes}
          disabled={generating}
          className="action-pill mt-5 w-full sm:w-auto"
        >
          {generating ? (
            <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
          ) : (
            <Route className="size-5" aria-hidden="true" />
          )}
          {generating ? 'Gerando rotas...' : 'Gerar Rotas Automaticamente'}
        </button>
        {errorMessage && (
          <p role="alert" className="mt-4 rounded-2xl border border-error/40 bg-error/10 px-4 py-3 text-base text-red-200">
            {errorMessage}
          </p>
        )}
        {result && (
          <div
            role={
              result.omittedInvoices.length ||
              result.omittedDrivers.length ||
              result.rodizioConflicts.length
                ? 'alert'
                : 'status'
            }
            className={`mt-4 rounded-2xl border p-4 ${
              result.omittedInvoices.length ||
              result.omittedDrivers.length ||
              result.rodizioConflicts.length
                ? 'border-warning/50 bg-warning/10 text-amber-100'
                : 'border-success/40 bg-success/10 text-green-200'
            }`}
          >
            <div className="flex items-start gap-3">
              {result.omittedInvoices.length || result.rodizioConflicts.length ? (
                <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              )}
              <div>
                <p className="font-semibold">
                  {result.createdRoutes} rota(s) criada(s), com {result.assignedInvoices} nota(s).
                </p>
                {result.omittedInvoices.length > 0 && (
                  <>
                    <p className="mt-2 text-base leading-7">
                      {formatWeight(result.omittedWeightKg)} em notas ficaram de fora.
                      {result.capacityShortageKg > 0 &&
                        ` A capacidade total ficou ${formatWeight(result.capacityShortageKg)} abaixo do peso necessário.`}
                    </p>
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-base">
                      {result.omittedInvoices.map((invoice, index) => (
                        <li key={`${invoice.invoice_number ?? 'nota'}-${index}`}>
                          NF {invoice.invoice_number ?? '—'} · {invoice.customer_name ?? 'Cliente não identificado'}
                          {' · '}{invoice.weight_kg === null ? 'peso não informado' : formatWeight(invoice.weight_kg)}
                          {' — '}{invoice.reason}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {result.omittedDrivers.length > 0 && (
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-base">
                    {result.omittedDrivers.map((driver) => <li key={driver}>{driver}</li>)}
                  </ul>
                )}
                {result.rodizioConflicts.length > 0 && (
                  <div className="mt-3">
                    <p className="font-semibold">
                      Atenção: não foi possível evitar o rodízio para estas entregas no Centro Expandido.
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-base">
                      {result.rodizioConflicts.map((conflict) => (
                        <li key={`${conflict.plate}-${conflict.driver}`}>
                          {conflict.driver} · placa {conflict.plate} · notas{' '}
                          {conflict.invoiceNumbers.map((number) => number ?? 'sem número').join(', ')}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {routes.length > 0 ? (
        <section className="space-y-5" aria-label="Rotas de hoje">
          {routes.map((route) => {
            const rodizioDay = isRodizioToday(route.plate)
            const weightPercent =
              route.maxWeightKg && route.maxWeightKg > 0
                ? Math.min((route.usedWeightKg / route.maxWeightKg) * 100, 100)
                : 0
            return (
              <article key={route.id} className="rounded-3xl border border-border bg-surface p-5 sm:p-7">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-xl font-bold">{route.driverName}</h2>
                    <p className="mt-2 flex items-center gap-2 text-base text-muted">
                      <Truck className="size-5 text-lime" aria-hidden="true" />
                      {route.vehicleName}
                      {route.plate && <span className="font-mono text-foreground">· {route.plate}</span>}
                    </p>
                    <p className="mt-2 flex items-center gap-2 text-base text-muted">
                      <MapPin className="size-5 text-lime" aria-hidden="true" />
                      {route.zone}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPrintRouteId(route.id)}
                    className="secondary-pill mt-4 w-full sm:w-auto"
                  >
                    <Printer className="size-5" aria-hidden="true" />
                    Imprimir Romaneio
                  </button>
                  <div className="text-base text-muted">
                    <p>{route.distanceMeters === null ? 'Distância não informada' : `${(route.distanceMeters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`}</p>
                    <p className="mt-1">Tempo estimado com trânsito: {formatDuration(route.durationSeconds)}</p>
                  </div>
                </div>

                {rodizioDay && (
                  <p role="alert" className="mt-4 rounded-2xl border border-warning/50 bg-warning/10 px-4 py-3 text-base font-semibold text-amber-100">
                    Atenção: o rodízio desta placa é hoje ({rodizioDay}).
                  </p>
                )}

                <div className="mt-5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-base">
                    <span className="font-semibold">Peso carregado</span>
                    <span className="font-mono text-muted">
                      {formatWeight(route.usedWeightKg)} / {route.maxWeightKg === null ? 'capacidade não informada' : formatWeight(route.maxWeightKg)}
                    </span>
                  </div>
                  <div className="h-3 overflow-hidden rounded-full bg-background">
                    <div className="h-full rounded-full bg-lime" style={{ width: `${weightPercent}%` }} />
                  </div>
                </div>

                <div className="mt-6">
                  <h3 className="text-lg font-semibold">Paradas</h3>
                  {route.stops.length ? (
                    <ol className="mt-3 space-y-3">
                      {route.stops.map((stop) => (
                        <li key={stop.id} className="rounded-2xl border border-border bg-background p-4">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex min-w-0 gap-3">
                              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface font-mono font-bold text-lime">
                                {String(stop.stopOrder).padStart(2, '0')}
                              </span>
                              <div className="min-w-0">
                                <p className="font-semibold">
                                  NF {stop.invoiceNumber ?? '—'} · {stop.customerName ?? 'Cliente não identificado'}
                                </p>
                                <p className="mt-1 text-base text-muted">{stop.fullAddress ?? 'Endereço não informado'}</p>
                                <p className="mt-1 text-base text-muted">
                                  {stop.weightKg === null ? 'Peso não informado' : formatWeight(stop.weightKg)}
                                  {' · '}{stop.deliveredAt ? 'Entregue' : 'Pendente'}
                                </p>
                              </div>
                            </div>
                            {stop.deliveredAt && (
                              stop.proofPhotoUrl ? (
                                <a
                                  href={stop.proofPhotoUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="secondary-pill shrink-0"
                                >
                                  Ver foto do canhoto
                                </a>
                              ) : (
                                <span className="text-base text-error">
                                  {stop.proofPhotoError ? 'Não foi possível abrir a foto' : 'Foto não anexada'}
                                </span>
                              )
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-3 text-base text-muted">Esta rota ainda não tem paradas.</p>
                  )}
                </div>

                {printRouteId === route.id && (
                  <div className="print-sheet">
                    <h1>Folha de carregamento · Romaneio</h1>
                    <p>
                      <strong>Data:</strong>{' '}
                      {new Intl.DateTimeFormat('pt-BR', {
                        dateStyle: 'full',
                        timeZone: 'America/Sao_Paulo',
                      }).format(new Date(`${routeDate}T12:00:00-03:00`))}
                    </p>
                    <p><strong>Motorista:</strong> {route.driverName}</p>
                    <p>
                      <strong>Caminhão:</strong> {route.vehicleName}
                      {' · '}<strong>Placa:</strong> {route.plate ?? 'Não informada'}
                    </p>
                    <p>
                      <strong>Peso total / limite:</strong> {formatWeight(route.usedWeightKg)}
                      {' / '}{route.maxWeightKg === null ? 'Não informado' : formatWeight(route.maxWeightKg)}
                    </p>
                    <table>
                      <thead>
                        <tr>
                          <th>Ordem</th>
                          <th>NF</th>
                          <th>Cliente</th>
                          <th>Bairro</th>
                          <th>Volumes</th>
                          <th>Peso</th>
                          <th>Carregado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {route.stops.map((stop) => (
                          <tr key={stop.id}>
                            <td>{String(stop.stopOrder).padStart(2, '0')}</td>
                            <td>{stop.invoiceNumber ?? '—'}</td>
                            <td>{stop.customerName ?? 'Cliente não identificado'}</td>
                            <td>{stop.neighborhood ?? '—'}</td>
                            <td>{stop.volumes ?? '—'}</td>
                            <td>{stop.weightKg === null ? '—' : formatWeight(stop.weightKg)}</td>
                            <td>[ ]</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </article>
            )
          })}
        </section>
      ) : (
        <section className="rounded-3xl border border-border bg-surface p-6 sm:p-8">
          <h2 className="text-xl font-semibold">Nenhuma rota para hoje</h2>
          <p className="mt-2 text-base leading-7 text-muted">
            Gere as rotas quando as notas e os motoristas estiverem prontos.
          </p>
        </section>
      )}
    </>
  )
}
