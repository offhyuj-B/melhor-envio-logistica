'use client'

import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  LoaderCircle,
  MapPin,
  Pencil,
  Search,
  Download,
  RotateCcw,
  X,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react'
import { createClient } from '@/lib/supabase/client'

type Invoice = {
  id: string
  invoice_number: string | null
  customer_name: string | null
  street: string | null
  number: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  zip_code: string | null
  full_address: string | null
  weight_kg: number | null
  volumes: number | null
  zone: string | null
  geocode_status: 'ok' | 'pending' | 'error'
}

type ScannedInvoice = Invoice & {
  delivery_status: 'pending' | 'assigned' | 'in_transit' | 'delivered' | 'failed'
}

export type AdminInvoice = Invoice & {
  delivery_status: 'pending' | 'assigned' | 'in_transit' | 'delivered' | 'failed'
  failure_reason: string | null
  failure_photo_url: string | null
  failure_photo_signed_url: string | null
  proof_photo_signed_url: string | null
  delivered_at: string | null
  driver_name: string | null
}

type ImportSummary = {
  imported: number
  duplicates: number
  errors: number
  geocodeErrors: number
  details: Array<{ fileName: string; message: string }>
}

type AddressFields = {
  street: string
  number: string
  neighborhood: string
  city: string
  state: string
  zipCode: string
}

function addressFields(invoice: Invoice): AddressFields {
  return {
    street: invoice.street ?? '',
    number: invoice.number ?? '',
    neighborhood: invoice.neighborhood ?? '',
    city: invoice.city ?? '',
    state: invoice.state ?? '',
    zipCode: invoice.zip_code ?? '',
  }
}

function mapStatus(status: Invoice['geocode_status']) {
  if (status === 'ok') {
    return 'Localizado'
  }
  if (status === 'error') {
    return 'Revisar endereço'
  }
  return 'Pendente'
}

export function InvoicesManager({ invoices }: { invoices: AdminInvoice[] }) {
  const router = useRouter()
  const [files, setFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [requestError, setRequestError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Invoice | null>(null)
  const [form, setForm] = useState<AddressFields>({
    street: '',
    number: '',
    neighborhood: '',
    city: '',
    state: '',
    zipCode: '',
  })
  const [savingAddress, setSavingAddress] = useState(false)
  const [addressMessage, setAddressMessage] = useState<{
    text: string
    kind: 'success' | 'warning' | 'error'
  } | null>(null)
  const [accessKey, setAccessKey] = useState('')
  const [scannedInvoice, setScannedInvoice] = useState<ScannedInvoice | null>(null)
  const [lookingUp, setLookingUp] = useState(false)
  const [markingForLoading, setMarkingForLoading] = useState(false)
  const [scanMessage, setScanMessage] = useState<{
    text: string
    error: boolean
  } | null>(null)
  const [filter, setFilter] = useState<'pending' | 'failed' | 'all'>('pending')
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedProof, setSelectedProof] = useState<AdminInvoice | null>(null)
  const [returningInvoiceId, setReturningInvoiceId] = useState<string | null>(null)
  const [rebookingError, setRebookingError] = useState<string | null>(null)
  const [downloadingProof, setDownloadingProof] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const visibleInvoices = invoices.filter((invoice) => {
    const query = searchTerm.trim().toLocaleLowerCase('pt-BR')
    if (query) {
      return (
        (invoice.invoice_number ?? '').toLocaleLowerCase('pt-BR').includes(query) ||
        (invoice.customer_name ?? '').toLocaleLowerCase('pt-BR').includes(query)
      )
    }
    if (filter === 'failed') return invoice.delivery_status === 'failed'
    if (filter === 'all') return true
    return invoice.delivery_status === 'pending'
  })

  function addFiles(selectedFiles: FileList | File[]) {
    setFiles((current) => [...current, ...Array.from(selectedFiles)])
    setSummary(null)
    setRequestError(null)
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) {
      addFiles(event.target.files)
      event.target.value = ''
    }
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    addFiles(event.dataTransfer.files)
  }

  async function uploadFiles() {
    if (files.length === 0 || uploading) {
      return
    }

    setUploading(true)
    setRequestError(null)
    const formData = new FormData()
    files.forEach((file) => formData.append('files', file))

    try {
      const response = await fetch('/api/invoices/import', {
        method: 'POST',
        body: formData,
      })
      const result = (await response.json()) as ImportSummary & { error?: string }
      if (!response.ok) {
        throw new Error(result.error ?? 'Falha ao importar os arquivos.')
      }

      setSummary(result)
      setFiles([])
      router.refresh()
    } catch (error) {
      setRequestError(
        error instanceof Error ? error.message : 'Falha ao enviar os arquivos.',
      )
    } finally {
      setUploading(false)
    }
  }

  function openEditor(invoice: Invoice) {
    setEditing(invoice)
    setForm(addressFields(invoice))
    setAddressMessage(null)
  }

  function closeEditor() {
    if (!savingAddress) {
      setEditing(null)
      setAddressMessage(null)
    }
  }

  function changeField(field: keyof AddressFields, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function lookupInvoice(value = accessKey) {
    const key = value.replace(/\D/g, '')
    if (key.length !== 44) {
      setScanMessage({ text: 'Digite ou escaneie os 44 números da chave de acesso.', error: true })
      return
    }

    setLookingUp(true)
    setScanMessage(null)
    setScannedInvoice(null)
    try {
      const { data, error } = await createClient()
        .from('invoices')
        .select(
          'id, invoice_number, customer_name, street, number, neighborhood, city, state, zip_code, full_address, weight_kg, volumes, zone, geocode_status, delivery_status',
        )
        .eq('access_key', key)
        .maybeSingle()

      if (error) {
        throw new Error(`Não foi possível consultar a nota: ${error.message}`)
      }
      if (!data) {
        setScanMessage({ text: 'Nenhuma nota importada foi encontrada com essa chave.', error: true })
        return
      }

      setScannedInvoice(data)
      setScanMessage({ text: 'Nota encontrada. Confira os dados antes do carregamento.', error: false })
    } catch (error) {
      setScanMessage({
        text: error instanceof Error ? error.message : 'Não foi possível consultar a nota.',
        error: true,
      })
    } finally {
      setLookingUp(false)
    }
  }

  async function markForLoading() {
    if (!scannedInvoice || scannedInvoice.delivery_status !== 'pending' || markingForLoading) {
      return
    }

    setMarkingForLoading(true)
    setScanMessage(null)
    try {
      const { data, error } = await createClient()
        .from('invoices')
        .update({ delivery_status: 'assigned' })
        .eq('id', scannedInvoice.id)
        .eq('delivery_status', 'pending')
        .select('id')
        .maybeSingle()

      if (error) {
        throw new Error(`Não foi possível marcar a nota: ${error.message}`)
      }
      if (!data) {
        throw new Error('A nota já foi atualizada. Escaneie novamente para conferir o status.')
      }

      setScannedInvoice({ ...scannedInvoice, delivery_status: 'assigned' })
      setScanMessage({ text: 'Nota marcada para o carregamento.', error: false })
      router.refresh()
    } catch (error) {
      setScanMessage({
        text: error instanceof Error ? error.message : 'Não foi possível marcar a nota.',
        error: true,
      })
    } finally {
      setMarkingForLoading(false)
    }
  }

  function changeAccessKey(value: string) {
    const key = value.replace(/\D/g, '').slice(0, 44)
    setAccessKey(key)
    setScannedInvoice(null)
    setScanMessage(null)
    if (key.length === 44) {
      void lookupInvoice(key)
    }
  }

  async function returnToPending(invoice: AdminInvoice) {
    if (returningInvoiceId) return
    setReturningInvoiceId(invoice.id)
    setRebookingError(null)
    try {
      const { data, error } = await createClient()
        .from('invoices')
        .update({ delivery_status: 'pending' })
        .eq('id', invoice.id)
        .eq('delivery_status', 'failed')
        .select('id')
        .maybeSingle()
      if (error) {
        throw new Error(`Não foi possível voltar a nota para pendente: ${error.message}`)
      }
      if (!data) {
        throw new Error('A nota já foi atualizada. Atualize a página e confira o status.')
      }
      setFilter('pending')
      setSearchTerm('')
      router.refresh()
    } catch (error) {
      setRebookingError(
        error instanceof Error ? error.message : 'Não foi possível reagendar a nota.',
      )
    } finally {
      setReturningInvoiceId(null)
    }
  }

  async function downloadProofPhoto() {
    if (!selectedProof?.proof_photo_signed_url || downloadingProof) return
    setDownloadingProof(true)
    setDownloadError(null)
    try {
      const response = await fetch(selectedProof.proof_photo_signed_url)
      if (!response.ok) {
        throw new Error('Não foi possível baixar a foto agora. Tente novamente.')
      }
      const photo = await response.blob()
      const objectUrl = URL.createObjectURL(photo)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = `canhoto-${selectedProof.invoice_number ?? 'nota'}.jpg`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (error) {
      setDownloadError(
        error instanceof Error ? error.message : 'Não foi possível baixar a foto agora.',
      )
    } finally {
      setDownloadingProof(false)
    }
  }

  async function saveAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing || savingAddress) {
      return
    }

    setSavingAddress(true)
    setAddressMessage(null)
    try {
      const response = await fetch(`/api/invoices/${editing.id}/geocode`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const result = (await response.json()) as {
        error?: string
        invoice?: Invoice
      }

      if (!response.ok || !result.invoice) {
        throw new Error(result.error ?? 'Não foi possível salvar o endereço.')
      }

      setAddressMessage({
        kind: result.invoice.geocode_status === 'ok' ? 'success' : 'warning',
        text:
          result.invoice.geocode_status === 'ok'
            ? 'Endereço atualizado e localizado no mapa.'
            : 'Endereço salvo, mas não foi possível localizar as coordenadas.',
      })
      router.refresh()
    } catch (error) {
      setAddressMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Falha ao atualizar o endereço.',
      })
    } finally {
      setSavingAddress(false)
    }
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl">
      <header className="mb-8">
        <p className="text-base font-semibold uppercase tracking-wide text-lime">
          Administração
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          Notas fiscais
        </h1>
        <p className="mt-2 text-base leading-7 text-muted">
          Importe XMLs de NF-e e revise os endereços que não foram localizados.
        </p>
      </header>

      <section className="mb-6 rounded-3xl border border-border bg-surface p-5 sm:p-7">
        <label htmlFor="invoice-search" className="mb-3 block text-lg font-semibold">
          Busca rápida de notas
        </label>
        <div className="relative">
          <Search
            className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            id="invoice-search"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Digite o número da NF ou o nome do cliente"
            className="min-h-14 w-full rounded-2xl border border-border bg-background pl-12 pr-4 text-lg text-foreground placeholder:text-muted"
          />
        </div>
        <p className="mt-2 text-base text-muted">
          A busca considera todas as notas, inclusive as já entregues.
        </p>
        <div role="tablist" aria-label="Filtrar notas" className="mt-4 flex flex-wrap gap-3">
          {[
            { id: 'pending', label: 'Pendentes' },
            { id: 'failed', label: 'Com Ocorrência (Reagendar)' },
            { id: 'all', label: 'Todas as notas' },
          ].map((option) => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={filter === option.id}
              onClick={() => setFilter(option.id as typeof filter)}
              className={`min-h-14 rounded-full border px-5 text-base font-semibold ${
                filter === option.id
                  ? 'border-lime bg-lime text-background'
                  : 'border-border bg-background text-foreground hover:border-lime/60'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-border bg-surface p-5 sm:p-7">
        <h2 className="text-xl font-semibold text-foreground">Importar XMLs</h2>
        <label
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-5 py-9 text-center transition ${
            dragging
              ? 'border-lime bg-lime/10'
              : 'border-border bg-background hover:border-lime/60 hover:bg-surface'
          }`}
        >
          <FileUp className="mb-3 size-8 text-lime" aria-hidden="true" />
          <span className="text-base font-semibold text-foreground">
            Arraste os arquivos XML para cá
          </span>
          <span className="mt-1 text-base text-muted">
            ou clique para selecionar vários arquivos
          </span>
          <input
            type="file"
            accept=".xml,text/xml,application/xml"
            multiple
            className="sr-only"
            onChange={handleFileChange}
          />
        </label>

        {files.length > 0 && (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-base text-muted">
              {files.length} arquivo(s) selecionado(s)
            </p>
            <button
              type="button"
              onClick={uploadFiles}
              disabled={uploading}
              className="action-pill w-full sm:w-auto"
            >
              {uploading ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileUp className="size-4" aria-hidden="true" />
              )}
              {uploading ? 'Importando...' : 'Enviar arquivos'}
            </button>
          </div>
        )}

        {files.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Arquivos selecionados">
            {files.map((file, index) => (
              <li
                key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
                className="rounded-full border border-border bg-background px-3 py-2 text-base text-muted"
              >
                {file.name}
              </li>
            ))}
          </ul>
        )}

        {requestError && (
          <p role="alert" className="mt-4 rounded-2xl border border-error/40 bg-error/10 px-4 py-3 text-base text-red-200">
            {requestError}
          </p>
        )}

        {summary && (
          <div className="mt-5 rounded-2xl border border-border bg-background p-4">
            <h3 className="text-lg font-semibold text-foreground">Resumo da importação</h3>
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <SummaryItem label="Importadas" value={summary.imported} tone="green" />
              <SummaryItem label="Duplicadas ignoradas" value={summary.duplicates} />
              <SummaryItem
                label="Erros de endereço"
                value={summary.geocodeErrors}
                tone={summary.geocodeErrors ? 'red' : 'green'}
              />
              <SummaryItem
                label="Erros de arquivo/salvamento"
                value={summary.errors}
                tone={summary.errors ? 'red' : 'green'}
              />
            </dl>
            {summary.details.length > 0 && (
              <ul className="mt-4 space-y-2 text-base text-red-200">
                {summary.details.map((detail, index) => (
                  <li key={`${detail.fileName}-${index}`}>
                    {detail.fileName}: {detail.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="mt-6 rounded-3xl border border-border bg-surface p-5 sm:p-7">
        <h2 className="text-xl font-semibold text-foreground">
          Escanear Código de Barras da Nota
        </h2>
        <p className="mt-2 text-base leading-7 text-muted">
          Use o leitor USB ou digite os 44 números para localizar uma nota importada e marcar para o carregamento.
        </p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            aria-label="Chave de acesso da nota fiscal"
            autoFocus
            inputMode="numeric"
            maxLength={44}
            value={accessKey}
            onChange={(event) => changeAccessKey(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void lookupInvoice()
              }
            }}
            placeholder="Escaneie ou digite os 44 números"
            className="min-h-14 min-w-0 flex-1 rounded-2xl border border-border bg-background px-4 font-mono text-base text-foreground placeholder:font-sans placeholder:text-muted sm:min-h-12"
          />
          <button
            type="button"
            onClick={() => void lookupInvoice()}
            disabled={lookingUp || accessKey.length !== 44}
            className="secondary-pill"
          >
            {lookingUp ? (
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="size-5" aria-hidden="true" />
            )}
            {lookingUp ? 'Consultando...' : 'Conferir nota'}
          </button>
        </div>
        {scanMessage && (
          <p
            role={scanMessage.error ? 'alert' : 'status'}
            className={`mt-4 rounded-2xl border px-4 py-3 text-base ${
              scanMessage.error
                ? 'border-error/40 bg-error/10 text-red-200'
                : 'border-success/40 bg-success/10 text-green-200'
            }`}
          >
            {scanMessage.text}
          </p>
        )}
        {scannedInvoice && (
          <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold">
                NF {scannedInvoice.invoice_number ?? '—'} · {scannedInvoice.customer_name ?? 'Cliente não identificado'}
              </p>
              <p className="mt-1 text-base text-muted">
                {scannedInvoice.neighborhood ?? 'Bairro não informado'} · {scannedInvoice.zone ?? 'Indefinida'}
                {' · '}{scannedInvoice.weight_kg === null ? 'Peso não informado' : `${scannedInvoice.weight_kg} kg`}
              </p>
              <p className="mt-1 text-base text-muted">
                Status: {scannedInvoice.delivery_status === 'pending'
                  ? 'Pendente'
                  : scannedInvoice.delivery_status === 'assigned'
                    ? 'Marcada para carregamento'
                    : scannedInvoice.delivery_status === 'in_transit'
                      ? 'Em trânsito'
                      : scannedInvoice.delivery_status === 'delivered'
                        ? 'Entregue'
                        : 'Falha na entrega'}
              </p>
            </div>
            {scannedInvoice.delivery_status === 'pending' && (
              <button
                type="button"
                onClick={markForLoading}
                disabled={markingForLoading}
                className="action-pill w-full sm:w-auto"
              >
                {markingForLoading && (
                  <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                )}
                {markingForLoading ? 'Marcando...' : 'Marcar para carregamento'}
              </button>
            )}
          </div>
        )}
      </section>

      <section className="mt-8">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-foreground">
              {searchTerm.trim()
                ? 'Resultados da busca'
                : filter === 'failed'
                  ? 'Notas com ocorrência'
                  : filter === 'all'
                    ? 'Todas as notas'
                    : 'Notas pendentes'}
            </h2>
            <p className="mt-1 text-base text-muted">
              {visibleInvoices.length} nota(s) nesta lista.
            </p>
          </div>
        </div>
        {rebookingError && (
          <p role="alert" className="mb-4 rounded-2xl border border-error/40 bg-error/10 px-4 py-3 text-base text-red-200">
            {rebookingError}
          </p>
        )}

        <div className="overflow-hidden rounded-3xl border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-collapse text-left text-base">
              <thead className="bg-background text-base uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-5 py-3 font-semibold">NF / Cliente</th>
                  <th className="px-5 py-3 font-semibold">Endereço</th>
                  <th className="px-5 py-3 font-semibold">Zona</th>
                  <th className="px-5 py-3 font-semibold">Peso / Volumes</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Mapa</th>
                  <th className="px-5 py-3 text-right font-semibold">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visibleInvoices.map((invoice) => {
                  const hasGeocodeError = invoice.geocode_status === 'error'
                  return (
                    <tr
                      key={invoice.id}
                      className={hasGeocodeError ? 'bg-error/10' : 'hover:bg-background/70'}
                    >
                      <td className="px-5 py-4">
                        <div className="font-mono font-semibold text-foreground">
                          {invoice.invoice_number ?? '—'}
                        </div>
                        <div className="mt-1 text-muted">
                          {invoice.customer_name ?? 'Cliente não identificado'}
                        </div>
                        {invoice.delivery_status === 'failed' && (
                          <div className="mt-2 max-w-xs rounded-xl border border-warning/40 bg-warning/10 p-3 text-base text-amber-100">
                            <strong>Motivo:</strong> {invoice.failure_reason ?? 'Não informado'}
                            {invoice.failure_photo_signed_url && (
                              <a
                                href={invoice.failure_photo_signed_url}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-2 block"
                              >
                                <img
                                  src={invoice.failure_photo_signed_url}
                                  alt={`Foto da ocorrência da NF ${invoice.invoice_number ?? ''}`}
                                  className="h-20 w-28 rounded-lg object-cover"
                                />
                                <span className="mt-1 inline-block underline">Ver foto da ocorrência</span>
                              </a>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="max-w-sm px-5 py-4 text-muted">
                        {invoice.full_address || 'Endereço não informado'}
                      </td>
                      <td className="px-5 py-4 text-foreground">
                        {invoice.zone ?? 'Indefinida'}
                      </td>
                      <td className="px-5 py-4 text-foreground">
                        {invoice.weight_kg === null ? '—' : `${invoice.weight_kg} kg`}
                        <span className="text-muted"> / </span>
                        {invoice.volumes === null ? '—' : invoice.volumes}
                      </td>
                      <td className="px-5 py-4 text-foreground">
                        {invoice.delivery_status === 'delivered'
                          ? 'Entregue'
                          : invoice.delivery_status === 'failed'
                            ? 'Com ocorrência'
                            : invoice.delivery_status === 'assigned'
                              ? 'Na rota'
                              : invoice.delivery_status === 'in_transit'
                                ? 'Em trânsito'
                                : 'Pendente'}
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-base font-semibold ${
                            hasGeocodeError
                              ? 'bg-error/15 text-red-200'
                              : invoice.geocode_status === 'ok'
                                ? 'bg-success/15 text-green-300'
                                : 'bg-warning/15 text-amber-200'
                          }`}
                        >
                          {hasGeocodeError ? (
                            <AlertCircle className="size-3.5" aria-hidden="true" />
                          ) : (
                            <MapPin className="size-3.5" aria-hidden="true" />
                          )}
                          {mapStatus(invoice.geocode_status)}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex flex-col items-end gap-2">
                          {invoice.delivery_status === 'failed' && (
                            <button
                              type="button"
                              onClick={() => void returnToPending(invoice)}
                              disabled={returningInvoiceId !== null}
                              className="action-pill"
                            >
                              {returningInvoiceId === invoice.id ? (
                                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <RotateCcw className="size-4" aria-hidden="true" />
                              )}
                              Voltar para Pendente
                            </button>
                          )}
                          {invoice.delivery_status === 'delivered' && (
                            invoice.proof_photo_signed_url ? (
                              <button
                                type="button"
                                onClick={() => setSelectedProof(invoice)}
                                className="secondary-pill"
                              >
                                Ver Canhoto
                              </button>
                            ) : (
                              <span className="text-base text-muted">Canhoto indisponível</span>
                            )
                          )}
                          <button
                            type="button"
                            onClick={() => openEditor(invoice)}
                            className={`secondary-pill ${
                              hasGeocodeError
                                ? 'border-error/50 text-red-200 hover:bg-error/10'
                                : ''
                            }`}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                            Corrigir endereço
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {visibleInvoices.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-base text-muted">
                      {searchTerm.trim()
                        ? 'Nenhuma nota encontrada com essa busca.'
                        : filter === 'failed'
                          ? 'Não há notas com ocorrência para reagendar.'
                          : 'Nenhuma nota para mostrar. Importe arquivos XML para começar.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {selectedProof && selectedProof.proof_photo_signed_url && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedProof(null)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="proof-view-title"
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-border bg-surface p-6 text-foreground shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="proof-view-title" className="text-xl font-bold">
                  Canhoto da NF {selectedProof.invoice_number ?? '—'}
                </h2>
                <p className="mt-2 text-base text-muted">
                  Motorista: {selectedProof.driver_name ?? 'Não identificado'}
                </p>
                <p className="mt-1 text-base text-muted">
                  {selectedProof.delivered_at
                    ? new Intl.DateTimeFormat('pt-BR', {
                        dateStyle: 'full',
                        timeStyle: 'short',
                        timeZone: 'America/Sao_Paulo',
                      }).format(new Date(selectedProof.delivered_at))
                    : 'Data da entrega não informada'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProof(null)}
                aria-label="Fechar canhoto"
                className="secondary-pill min-h-12 min-w-12 px-3"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <img
              src={selectedProof.proof_photo_signed_url}
              alt={`Canhoto da NF ${selectedProof.invoice_number ?? ''}`}
              className="mt-5 max-h-[60vh] w-full rounded-2xl bg-background object-contain"
            />
            {downloadError && (
              <p role="alert" className="mt-4 rounded-2xl border border-error/40 bg-error/10 px-4 py-3 text-base text-red-200">
                {downloadError}
              </p>
            )}
            <button
              type="button"
              onClick={() => void downloadProofPhoto()}
              disabled={downloadingProof}
              className="action-pill mt-5 w-full sm:w-auto"
            >
              {downloadingProof ? (
                <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-5" aria-hidden="true" />
              )}
              {downloadingProof ? 'Baixando foto...' : 'Baixar Foto'}
            </button>
          </section>
        </div>
      )}

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeEditor()
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="address-modal-title"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-border bg-surface p-6 text-foreground shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="address-modal-title" className="text-xl font-semibold text-foreground">
                  Corrigir endereço
                </h2>
                <p className="mt-1 text-base text-muted">
                  NF <span className="font-mono">{editing.invoice_number ?? '—'}</span> · {editing.customer_name ?? 'Cliente'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                disabled={savingAddress}
                className="inline-flex min-h-14 items-center gap-2 rounded-full border border-border px-3 text-base font-semibold text-muted hover:bg-background sm:min-h-12"
              >
                <X className="size-5" aria-hidden="true" />
                Fechar
              </button>
            </div>

            <form onSubmit={saveAddress} className="mt-5 space-y-4">
              <div>
                <label htmlFor="street" className="mb-2 block text-base font-semibold text-foreground">
                  Rua
                </label>
                <input
                  id="street"
                  required
                  value={form.street}
                  onChange={(event) => changeField('street', event.target.value)}
                  className="min-h-14 w-full rounded-2xl border border-border bg-background px-4 text-base text-foreground sm:min-h-12"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <AddressInput label="Número" value={form.number} onChange={(value) => changeField('number', value)} />
                <AddressInput label="Bairro" value={form.neighborhood} onChange={(value) => changeField('neighborhood', value)} />
                <AddressInput label="Cidade" value={form.city} required onChange={(value) => changeField('city', value)} />
                <AddressInput label="UF" value={form.state} onChange={(value) => changeField('state', value)} />
                <AddressInput label="CEP" value={form.zipCode} onChange={(value) => changeField('zipCode', value)} />
              </div>

              {addressMessage && (
                <p
                  role="status"
                  className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-base ${
                    addressMessage.kind === 'success'
                      ? 'border-success/40 bg-success/10 text-green-200'
                      : addressMessage.kind === 'warning'
                        ? 'border-warning/40 bg-warning/10 text-amber-100'
                        : 'border-error/40 bg-error/10 text-red-200'
                  }`}
                >
                  {addressMessage.kind === 'success' ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  )}
                  {addressMessage.text}
                </p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeEditor}
                  disabled={savingAddress}
                  className="secondary-pill disabled:opacity-60"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={savingAddress}
                  className="action-pill disabled:opacity-60"
                >
                  {savingAddress ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <MapPin className="size-4" aria-hidden="true" />
                  )}
                  {savingAddress ? 'Salvando...' : 'Salvar e geocodificar'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}

function SummaryItem({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone?: 'green' | 'red'
}) {
  const valueColor =
    tone === 'green' ? 'text-success' : tone === 'red' ? 'text-error' : 'text-foreground'

  return (
    <div>
      <dt className="text-base text-muted">{label}</dt>
      <dd className={`mt-1 font-mono text-2xl font-bold ${valueColor}`}>{value}</dd>
    </div>
  )
}

function AddressInput({
  label,
  value,
  onChange,
  required = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  required?: boolean
}) {
  const id = `address-${label.toLowerCase().replace(/\s+/g, '-')}`

  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-base font-semibold text-foreground">
        {label}
      </label>
      <input
        id={id}
        required={required}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-14 w-full rounded-2xl border border-border bg-background px-4 text-base text-foreground sm:min-h-12"
      />
    </div>
  )
}
