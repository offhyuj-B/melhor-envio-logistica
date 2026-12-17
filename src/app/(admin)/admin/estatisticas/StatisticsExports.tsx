'use client'

import { Download, LoaderCircle, Printer } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { StatisticsData } from './StatisticsCharts'

function formatNumber(value: number, maximumFractionDigits = 0) {
  return value.toLocaleString('pt-BR', { maximumFractionDigits })
}

function formatDateTime(value: string | null) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(value))
}

export function StatisticsExports({
  data,
  periodLabel,
  reportDate,
}: {
  data: StatisticsData
  periodLabel: string
  reportDate: string
}) {
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [printing, setPrinting] = useState(false)

  useEffect(() => {
    if (!printing) return
    const handleAfterPrint = () => setPrinting(false)
    window.addEventListener('afterprint', handleAfterPrint)
    const timeout = window.setTimeout(() => window.print(), 0)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('afterprint', handleAfterPrint)
    }
  }, [printing])

  async function downloadExcel() {
    if (exporting) return
    setExporting(true)
    setExportError(null)
    try {
      const XLSX = await import('xlsx')
      const workbook = XLSX.utils.book_new()
      const driverRows = data.drivers.map((driver) => [
        driver.name,
        driver.total,
        driver.delivered,
        driver.failed,
        driver.completionRate,
      ])
      const regionRows = data.zones.map((zone) => [
        zone.name,
        zone.deliveries,
        zone.weightKg,
      ])
      const noteRows = data.notes.map((note) => [
        note.invoiceNumber ?? '',
        note.customerName ?? '',
        [note.neighborhood, note.zone].filter(Boolean).join(' / '),
        note.weightKg,
        note.status,
        note.driverName,
        formatDateTime(note.deliveredAt),
        note.failureReason ?? '',
      ])

      const sheets = [
        {
          name: 'Resumo',
          rows: [
            ['Indicador', 'Valor'],
            ['Taxa de entrega (%)', data.summary.completionRate],
            ['Total entregue', data.summary.delivered],
            ['Peso total (kg)', data.summary.weightKg],
            ['Média de entregas por dia', data.summary.deliveriesPerDay],
            ['Período', periodLabel],
          ],
        },
        {
          name: 'Por Motorista',
          rows: [
            ['Nome', 'Total de entregas', 'Entregues', 'Com ocorrência', 'Taxa (%)'],
            ...driverRows,
          ],
        },
        {
          name: 'Por Região',
          rows: [
            ['Zona de SP', 'Quantidade de entregas', 'Peso total (kg)'],
            ...regionRows,
          ],
        },
        {
          name: 'Notas do Período',
          rows: [
            [
              'Número da NF',
              'Cliente',
              'Bairro / Zona',
              'Peso (kg)',
              'Status',
              'Motorista',
              'Data/hora da entrega',
              'Motivo da ocorrência',
            ],
            ...noteRows,
          ],
        },
      ]

      for (const sheet of sheets) {
        XLSX.utils.book_append_sheet(
          workbook,
          XLSX.utils.aoa_to_sheet(sheet.rows),
          sheet.name,
        )
      }

      XLSX.writeFile(workbook, `relatorio-entregas-${reportDate}.xlsx`)
    } catch (error) {
      setExportError(
        error instanceof Error
          ? `Não foi possível gerar a planilha: ${error.message}`
          : 'Não foi possível gerar a planilha. Tente novamente.',
      )
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void downloadExcel()}
          disabled={exporting}
          className="action-pill w-full sm:w-auto"
        >
          {exporting ? (
            <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="size-5" aria-hidden="true" />
          )}
          {exporting ? 'Preparando Excel...' : 'Baixar Excel (.xlsx)'}
        </button>
        <button
          type="button"
          onClick={() => setPrinting(true)}
          disabled={printing}
          className="secondary-pill w-full sm:w-auto"
        >
          <Printer className="size-5" aria-hidden="true" />
          Exportar PDF / Imprimir
        </button>
      </div>
      {exportError && (
        <p
          role="alert"
          className="mt-3 rounded-2xl border border-error/40 bg-error/10 px-4 py-3 text-base text-red-200"
        >
          {exportError}
        </p>
      )}
      {printing && (
        <section className="statistics-print-sheet">
          <h1>Relatório de entregas</h1>
          <p><strong>Período:</strong> {periodLabel}</p>
          <p><strong>Gerado em:</strong> {formatDateTime(new Date().toISOString())}</p>
          <h2>Resumo</h2>
          <div className="statistics-print-summary">
            <p><strong>Taxa de entrega:</strong> {data.summary.completionRate}%</p>
            <p><strong>Total entregue:</strong> {formatNumber(data.summary.delivered)}</p>
            <p><strong>Peso total:</strong> {formatNumber(data.summary.weightKg, 1)} kg</p>
            <p><strong>Média por dia:</strong> {formatNumber(data.summary.deliveriesPerDay, 1)}</p>
          </div>

          {!data.hasData && <p>Não há dados para este período.</p>}

          <h2>Entregas por motorista</h2>
          <table>
            <thead>
              <tr>
                <th>Motorista</th>
                <th>Total</th>
                <th>Entregues</th>
                <th>Com ocorrência</th>
                <th>Taxa</th>
              </tr>
            </thead>
            <tbody>
              {data.drivers.map((driver) => (
                <tr key={driver.name}>
                  <td>{driver.name}</td>
                  <td>{driver.total}</td>
                  <td>{driver.delivered}</td>
                  <td>{driver.failed}</td>
                  <td>{driver.completionRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>Entregas por região</h2>
          <table>
            <thead>
              <tr>
                <th>Zona de SP</th>
                <th>Entregas</th>
                <th>Peso total</th>
              </tr>
            </thead>
            <tbody>
              {data.zones.map((zone) => (
                <tr key={zone.name}>
                  <td>{zone.name}</td>
                  <td>{zone.deliveries}</td>
                  <td>{formatNumber(zone.weightKg, 1)} kg</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>Uso dos caminhões</h2>
          <table>
            <thead>
              <tr>
                <th>Caminhão</th>
                <th>Placa</th>
                <th>Peso médio</th>
                <th>Capacidade</th>
                <th>Uso médio</th>
              </tr>
            </thead>
            <tbody>
              {data.vehicles.map((vehicle) => (
                <tr key={`${vehicle.name}-${vehicle.plate}`}>
                  <td>{vehicle.name}</td>
                  <td>{vehicle.plate || '—'}</td>
                  <td>{formatNumber(vehicle.averageWeightKg, 1)} kg</td>
                  <td>{formatNumber(vehicle.capacityKg, 1)} kg</td>
                  <td>
                    {vehicle.capacityKg > 0
                      ? `${formatNumber(
                          (vehicle.averageWeightKg / vehicle.capacityKg) * 100,
                          1,
                        )}%`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}
