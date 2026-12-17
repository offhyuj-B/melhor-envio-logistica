'use client'

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

export type StatisticsData = {
  summary: {
    completionRate: number
    delivered: number
    weightKg: number
    deliveriesPerDay: number
  }
  daily: Array<{
    date: string
    label: string
    delivered: number
    pending: number
  }>
  drivers: Array<{
    name: string
    total: number
    delivered: number
    failed: number
    completionRate: number
  }>
  zones: Array<{ name: string; deliveries: number; weightKg: number }>
  vehicles: Array<{
    name: string
    plate: string
    averageWeightKg: number
    capacityKg: number
  }>
  notes: Array<{
    invoiceNumber: string | null
    customerName: string | null
    neighborhood: string | null
    zone: string | null
    weightKg: number | null
    status: string
    driverName: string
    deliveredAt: string | null
    failureReason: string | null
  }>
  hasData: boolean
}

const axisColor = '#B8C0C8'
const gridColor = '#262B30'
const lime = '#C8FF00'
const pendingColor = '#B8C0C8'

const tooltipStyle = {
  backgroundColor: '#0B0D0E',
  border: '1px solid #262B30',
  borderRadius: '12px',
  color: '#FFFFFF',
}

function formatNumber(value: number, maximumFractionDigits = 0) {
  return value.toLocaleString('pt-BR', { maximumFractionDigits })
}

function ChartCard({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <section className="rounded-3xl border border-border bg-surface p-5 sm:p-7">
      <h2 className="text-xl font-bold sm:text-2xl">{title}</h2>
      <p className="mt-2 text-base leading-7 text-muted">{description}</p>
      {children}
    </section>
  )
}

function EmptyChart() {
  return (
    <p className="mt-5 rounded-2xl border border-border bg-background p-5 text-base leading-7 text-muted">
      Ainda não há entregas neste período. Escolha outro período para ver os dados.
    </p>
  )
}

export function StatisticsCharts({
  data,
  periodLabel,
}: {
  data: StatisticsData
  periodLabel: string
}) {
  const summaries = [
    {
      label: 'Taxa de Entregas Concluídas',
      value: `${data.summary.completionRate}%`,
      note: 'Entregas feitas entre todas as previstas',
    },
    {
      label: 'Total de Notas Entregues',
      value: formatNumber(data.summary.delivered),
      note: `Entregas concluídas em ${periodLabel.toLowerCase()}`,
    },
    {
      label: 'Peso Total Transportado',
      value: `${formatNumber(data.summary.weightKg, 1)} kg`,
      note: 'Peso das notas já entregues',
    },
    {
      label: 'Média de Entregas por Dia',
      value: formatNumber(data.summary.deliveriesPerDay, 1),
      note: 'Entregas concluídas por dia, em média',
    },
  ]

  return (
    <>
      <section
        aria-label="Resumo das entregas"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {summaries.map(({ label, value, note }) => (
          <article
            key={label}
            className="rounded-3xl border border-border bg-surface p-5 sm:p-6"
          >
            <h2 className="text-base font-semibold leading-6 text-muted">{label}</h2>
            <p className="mt-5 text-3xl font-bold tracking-tight text-lime sm:text-4xl">
              {value}
            </p>
            <p className="mt-3 text-base leading-7 text-muted">{note}</p>
          </article>
        ))}
      </section>

      {!data.hasData && (
        <div className="mt-6 rounded-3xl border border-border bg-surface p-5 sm:p-7">
          <p className="text-lg font-semibold">Ainda não há dados para mostrar.</p>
          <p className="mt-2 text-base leading-7 text-muted">
            Quando houver entregas neste período, os gráficos e números aparecerão aqui.
          </p>
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <ChartCard
          title="Entregas por Dia"
          description="Compare as entregas feitas com as que ainda estão pendentes."
        >
          {data.hasData ? (
            <div className="mt-5 h-80 w-full" role="img" aria-label="Gráfico de entregas por dia">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.daily} margin={{ top: 8, right: 8, left: -20, bottom: 4 }}>
                  <CartesianGrid stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisColor, fontSize: 12 }}
                    tickLine={false}
                    axisLine={{ stroke: gridColor }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: axisColor, fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value, name) => [
                      value,
                      name === 'delivered' ? 'Entregues' : 'Pendentes',
                    ]}
                    labelStyle={{ color: '#FFFFFF' }}
                  />
                  <Bar
                    dataKey="delivered"
                    name="Entregues"
                    fill={lime}
                    radius={[5, 5, 0, 0]}
                  />
                  <Bar
                    dataKey="pending"
                    name="Pendentes"
                    fill={pendingColor}
                    radius={[5, 5, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart />
          )}
          <div className="mt-3 flex flex-wrap gap-5 text-base text-muted">
            <span className="inline-flex items-center gap-2">
              <span className="size-3 rounded-sm bg-lime" aria-hidden="true" />
              Entregues
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="size-3 rounded-sm bg-[#B8C0C8]" aria-hidden="true" />
              Pendentes
            </span>
          </div>
        </ChartCard>

        <ChartCard
          title="Entregas por Motorista"
          description="Quem concluiu mais entregas neste período."
        >
          {data.hasData && data.drivers.length > 0 ? (
            <div className="mt-5 h-80 w-full" role="img" aria-label="Gráfico de entregas por motorista">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.drivers}
                  layout="vertical"
                  margin={{ top: 8, right: 16, left: 8, bottom: 4 }}
                >
                  <CartesianGrid stroke={gridColor} horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: axisColor, fontSize: 12 }}
                    tickLine={false}
                    axisLine={{ stroke: gridColor }}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    tick={{ fill: axisColor, fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value) => [value, 'Entregas feitas']}
                    labelStyle={{ color: '#FFFFFF' }}
                  />
                  <Bar
                    dataKey="delivered"
                    name="Entregues"
                    fill={lime}
                    radius={[0, 5, 5, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart />
          )}
        </ChartCard>

        <ChartCard
          title="Entregas por Região"
          description="Veja o volume de entregas nas zonas de São Paulo e Grande SP."
        >
          {data.hasData ? (
            <div className="mt-5 h-80 w-full" role="img" aria-label="Gráfico de entregas por região">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.zones}
                  margin={{ top: 8, right: 8, left: -20, bottom: 4 }}
                >
                  <CartesianGrid stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="name"
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={60}
                    tick={{ fill: axisColor, fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: gridColor }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: axisColor, fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value) => [value, 'Entregas']}
                    labelStyle={{ color: '#FFFFFF' }}
                  />
                  <Bar
                    dataKey="deliveries"
                    name="Entregas"
                    fill={lime}
                    radius={[5, 5, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart />
          )}
        </ChartCard>

        <ChartCard
          title="Uso dos Caminhões"
          description="Peso médio levado em cada caminhão comparado ao limite de carga."
        >
          {data.hasData && data.vehicles.length > 0 ? (
            <ul className="mt-6 space-y-6">
              {data.vehicles.map((vehicle) => {
                const percent =
                  vehicle.capacityKg > 0
                    ? Math.min(
                        100,
                        (vehicle.averageWeightKg / vehicle.capacityKg) * 100,
                      )
                    : 0
                return (
                  <li key={`${vehicle.name}-${vehicle.plate}`}>
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold">
                        {vehicle.name}
                        {vehicle.plate ? ` · ${vehicle.plate}` : ''}
                      </span>
                      <span className="text-base text-muted">
                        {formatNumber(vehicle.averageWeightKg, 1)} kg de{' '}
                        {formatNumber(vehicle.capacityKg, 1)} kg
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`Uso médio do caminhão ${vehicle.name}`}
                      aria-valuemin={0}
                      aria-valuemax={vehicle.capacityKg}
                      aria-valuenow={Math.min(
                        vehicle.capacityKg,
                        vehicle.averageWeightKg,
                      )}
                      className="h-4 overflow-hidden rounded-full bg-background"
                    >
                      <div
                        className="h-full rounded-full bg-lime"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <EmptyChart />
          )}
        </ChartCard>
      </div>
    </>
  )
}
