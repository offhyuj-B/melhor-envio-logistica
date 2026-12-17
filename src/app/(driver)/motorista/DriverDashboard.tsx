'use client'

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import {
  Camera,
  CheckCircle2,
  GripVertical,
  LoaderCircle,
  MapPin,
  Navigation,
  X,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { createClient } from '@/lib/supabase/client'

export type DriverInvoice = {
  id: string
  invoiceNumber: string | null
  customerName: string | null
  fullAddress: string | null
  street: string | null
  number: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  zipCode: string | null
  weightKg: number | null
  volumes: number | null
  lat: number | null
  lng: number | null
  deliveryStatus: string
}

export type DriverStop = {
  id: string
  stopOrder: number
  deliveredAt: string | null
  proofPhotoPath: string | null
  proofPhotoSignedUrl: string | null
  proofPhotoError: boolean
  failureReason: string | null
  failurePhotoPath: string | null
  failurePhotoSignedUrl: string | null
  invoice: DriverInvoice | null
}

function getAddress(stop: DriverStop) {
  const invoice = stop.invoice
  if (!invoice) return 'Endereço não informado'
  return (
    invoice.fullAddress ||
    [
      [invoice.street, invoice.number].filter(Boolean).join(', '),
      invoice.neighborhood,
      [invoice.city, invoice.state].filter(Boolean).join(' - '),
      invoice.zipCode,
    ]
      .filter(Boolean)
      .join(', ') ||
    'Endereço não informado'
  )
}

function formatWeight(weight: number | null) {
  return weight === null
    ? 'Peso não informado'
    : `${weight.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg`
}

async function compressReceiptImage(file: File): Promise<Blob> {
  const imageUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Não foi possível abrir a foto selecionada.'))
      image.src = imageUrl
    })

    const scale = Math.min(
      1,
      1280 / image.naturalWidth,
      1280 / image.naturalHeight,
    )
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Não foi possível preparar a foto neste aparelho.')
    }

    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(new Error('Não foi possível comprimir a foto.')),
        'image/jpeg',
        0.7,
      )
    })
  } finally {
    URL.revokeObjectURL(imageUrl)
  }
}

export function DriverDashboard({
  driverId,
  routeId,
  driverName,
  zone,
  stops: initialStops,
}: {
  driverId: string
  routeId: string | null
  driverName: string | null
  zone: string | null
  stops: DriverStop[]
}) {
  const router = useRouter()
  const [stops, setStops] = useState(initialStops)
  const [selectedStop, setSelectedStop] = useState<DriverStop | null>(null)
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [savingProof, setSavingProof] = useState(false)
  const [occurrenceStop, setOccurrenceStop] = useState<DriverStop | null>(null)
  const [failureReason, setFailureReason] = useState('')
  const [failureNotes, setFailureNotes] = useState('')
  const [failureFile, setFailureFile] = useState<File | null>(null)
  const [savingFailure, setSavingFailure] = useState(false)
  const [failureMessage, setFailureMessage] = useState<string | null>(null)
  const [proofMessage, setProofMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [orderMessage, setOrderMessage] = useState<{ text: string; error: boolean } | null>(null)

  useEffect(() => setStops(initialStops), [initialStops])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const pendingStops = stops.filter(
    (stop) =>
      !stop.deliveredAt &&
      stop.invoice &&
      stop.invoice.deliveryStatus !== 'failed',
  )
  const currentStop = pendingStops[0] ?? null
  const currentInvoice = currentStop?.invoice ?? null
  const completedCount = stops.filter((stop) => stop.deliveredAt).length
  const failedCount = stops.filter((stop) => stop.invoice?.deliveryStatus === 'failed').length
  const progressPercent = stops.length ? (completedCount / stops.length) * 100 : 0

  async function handleDragEnd(event: DragEndEvent) {
    const activeId = String(event.active.id)
    const overId = event.over ? String(event.over.id) : null
    if (!overId || activeId === overId || !routeId) return

    const oldIndex = stops.findIndex((stop) => stop.id === activeId)
    const newIndex = stops.findIndex((stop) => stop.id === overId)
    if (oldIndex < 0 || newIndex < 0) return

    const reordered = arrayMove(stops, oldIndex, newIndex).map((stop, index) => ({
      ...stop,
      stopOrder: index + 1,
    }))
    setStops(reordered)
    setOrderMessage(null)

    const supabase = createClient()
    try {
      const updates = await Promise.all(
        reordered.map((stop) =>
          supabase
            .from('route_stops')
            .update({ stop_order: stop.stopOrder })
            .eq('id', stop.id)
            .eq('route_id', routeId),
        ),
      )
      const failedUpdate = updates.find((update) => update.error)?.error
      if (failedUpdate) {
        const rollbacks = await Promise.all(
          stops.map((stop) =>
            supabase
              .from('route_stops')
              .update({ stop_order: stop.stopOrder })
              .eq('id', stop.id)
              .eq('route_id', routeId),
          ),
        )
        setStops(stops)
        setOrderMessage({
          text: rollbacks.some((rollback) => rollback.error)
            ? `Não foi possível salvar a nova ordem (${failedUpdate.message}) e restaurar a ordem anterior. Atualize a página para conferir.`
            : `Não foi possível salvar a nova ordem: ${failedUpdate.message}`,
          error: true,
        })
        return
      }

      setOrderMessage({ text: 'Nova ordem salva.', error: false })
      router.refresh()
    } catch (error) {
      let rollbackFailed = false
      try {
        const rollbacks = await Promise.all(
          stops.map((stop) =>
            supabase
              .from('route_stops')
              .update({ stop_order: stop.stopOrder })
              .eq('id', stop.id)
              .eq('route_id', routeId),
          ),
        )
        rollbackFailed = rollbacks.some((rollback) => rollback.error)
      } catch {
        rollbackFailed = true
      }
      setStops(stops)
      setOrderMessage({
        text: [
          error instanceof Error
            ? `Não foi possível salvar a nova ordem: ${error.message}`
            : 'Não foi possível salvar a nova ordem.',
          rollbackFailed ? 'A ordem anterior pode precisar ser conferida; atualize a página.' : null,
        ]
          .filter(Boolean)
          .join(' '),
        error: true,
      })
    }
  }

  function openDeliveryModal(stop: DriverStop) {
    setSelectedStop(stop)
    setReceiptFile(null)
    setProofMessage(null)
  }

  function closeDeliveryModal() {
    if (savingProof) return
    setSelectedStop(null)
    setReceiptFile(null)
    setProofMessage(null)
  }

  function chooseReceipt(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    setReceiptFile(file)
    setProofMessage(null)
  }

  function openOccurrenceModal(stop: DriverStop) {
    setOccurrenceStop(stop)
    setFailureReason('')
    setFailureNotes('')
    setFailureFile(null)
    setFailureMessage(null)
  }

  function closeOccurrenceModal() {
    if (savingFailure) return
    setOccurrenceStop(null)
    setFailureFile(null)
    setFailureMessage(null)
  }

  async function submitOccurrence(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (
      !occurrenceStop?.invoice ||
      !routeId ||
      !failureReason ||
      savingFailure
    ) {
      return
    }
    if (failureFile && !failureFile.type.startsWith('image/')) {
      setFailureMessage('Escolha uma foto de imagem válida.')
      return
    }
    if (failureFile && failureFile.size > 30 * 1024 * 1024) {
      setFailureMessage('A foto original deve ter no máximo 30 MB.')
      return
    }

    setSavingFailure(true)
    setFailureMessage(null)
    const supabase = createClient()
    const photoPath = failureFile
      ? `${driverId}/${routeId}/${occurrenceStop.id}-occurrence.jpg`
      : null
    let uploadedPhoto = false
    const reason =
      failureReason === 'Outro' && failureNotes.trim()
        ? `Outro: ${failureNotes.trim()}`
        : failureReason

    try {
      if (failureFile && photoPath) {
        const compressedPhoto = await compressReceiptImage(failureFile)
        if (compressedPhoto.size > 10 * 1024 * 1024) {
          throw new Error('A foto ainda ficou grande demais após a compressão. Tente outra imagem.')
        }
        const { error: uploadError } = await supabase.storage
          .from('canhotos')
          .upload(photoPath, compressedPhoto, {
            cacheControl: '3600',
            contentType: 'image/jpeg',
            upsert: true,
          })
        if (uploadError) {
          throw new Error(`Não foi possível enviar a foto: ${uploadError.message}`)
        }
        uploadedPhoto = true
      }

      const { data: updatedInvoice, error: invoiceError } = await supabase
        .from('invoices')
        .update({ delivery_status: 'failed' })
        .eq('id', occurrenceStop.invoice.id)
        .select('id')
        .maybeSingle()
      if (invoiceError || !updatedInvoice) {
        const cleanupError = uploadedPhoto && photoPath
          ? (await supabase.storage.from('canhotos').remove([photoPath])).error
          : null
        throw new Error(
          cleanupError
            ? `Não foi possível atualizar o status da nota (${invoiceError?.message ?? 'nota não encontrada ou sem permissão'}) nem remover a foto enviada (${cleanupError.message}).`
            : `Não foi possível atualizar o status da nota: ${invoiceError?.message ?? 'nota não encontrada ou sem permissão'}`,
        )
      }

      const { data: updatedStop, error: stopError } = await supabase
        .from('route_stops')
        .update({ failure_reason: reason, failure_photo_url: photoPath })
        .eq('id', occurrenceStop.id)
        .eq('route_id', routeId)
        .select('id')
        .maybeSingle()

      if (stopError || !updatedStop) {
        const { error: rollbackError } = await supabase
          .from('invoices')
          .update({ delivery_status: occurrenceStop.invoice.deliveryStatus })
          .eq('id', occurrenceStop.invoice.id)
        const cleanupError = uploadedPhoto && photoPath
          ? (await supabase.storage.from('canhotos').remove([photoPath])).error
          : null
        throw new Error(
          [
            `Não foi possível salvar a ocorrência: ${stopError?.message ?? 'parada não encontrada ou sem permissão'}`,
            rollbackError ? `Não foi possível restaurar o status da nota: ${rollbackError.message}` : null,
            cleanupError ? `Não foi possível remover a foto enviada: ${cleanupError.message}` : null,
          ]
            .filter(Boolean)
            .join(' '),
        )
      }

      setStops((current) =>
        current.map((stop) =>
          stop.id === occurrenceStop.id
            ? {
                ...stop,
                failureReason: reason,
                failurePhotoPath: photoPath,
                failurePhotoSignedUrl: null,
                invoice: stop.invoice
                  ? { ...stop.invoice, deliveryStatus: 'failed' }
                  : null,
              }
            : stop,
        ),
      )
      setOccurrenceStop(null)
      setFailureFile(null)
      setProofMessage({
        text: 'Ocorrência registrada. Esta nota poderá ser reagendada.',
        error: false,
      })
      router.refresh()
    } catch (error) {
      setFailureMessage(
        error instanceof Error ? error.message : 'Não foi possível registrar a ocorrência.',
      )
    } finally {
      setSavingFailure(false)
    }
  }

  async function submitDelivery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedStop?.invoice || !routeId || !receiptFile || savingProof) return
    if (!receiptFile.type.startsWith('image/')) {
      setProofMessage({ text: 'Escolha uma foto de imagem válida.', error: true })
      return
    }
    if (receiptFile.size > 30 * 1024 * 1024) {
      setProofMessage({ text: 'A foto original deve ter no máximo 30 MB.', error: true })
      return
    }

    setSavingProof(true)
    setProofMessage(null)
    const supabase = createClient()
    const photoPath = `${driverId}/${routeId}/${selectedStop.id}.jpg`

    try {
      const compressedPhoto = await compressReceiptImage(receiptFile)
      if (compressedPhoto.size > 10 * 1024 * 1024) {
        throw new Error('A foto ainda ficou grande demais após a compressão. Tente outra imagem.')
      }

      const { error: uploadError } = await supabase.storage
        .from('canhotos')
        .upload(photoPath, compressedPhoto, {
          cacheControl: '3600',
          contentType: 'image/jpeg',
          upsert: true,
        })
      if (uploadError) {
        throw new Error(`Não foi possível enviar a foto: ${uploadError.message}`)
      }

      const { data: updatedInvoice, error: invoiceError } = await supabase
        .from('invoices')
        .update({ delivery_status: 'delivered' })
        .eq('id', selectedStop.invoice.id)
        .select('id')
        .maybeSingle()
      if (invoiceError || !updatedInvoice) {
        const { error: cleanupError } = await supabase.storage
          .from('canhotos')
          .remove([photoPath])
        throw new Error(
          cleanupError
            ? `Não foi possível atualizar o status da nota (${invoiceError?.message ?? 'nota não encontrada ou sem permissão'}) nem remover a foto enviada (${cleanupError.message}).`
            : `Não foi possível atualizar o status da nota: ${invoiceError?.message ?? 'nota não encontrada ou sem permissão'}`,
        )
      }

      const deliveredAt = new Date().toISOString()
      const { data: updatedStop, error: stopError } = await supabase
        .from('route_stops')
        .update({ proof_photo_url: photoPath, delivered_at: deliveredAt })
        .eq('id', selectedStop.id)
        .eq('route_id', routeId)
        .select('id')
        .maybeSingle()

      if (stopError || !updatedStop) {
        const { error: rollbackError } = await supabase
          .from('invoices')
          .update({ delivery_status: selectedStop.invoice.deliveryStatus })
          .eq('id', selectedStop.invoice.id)
        const { error: cleanupError } = await supabase.storage
          .from('canhotos')
          .remove([photoPath])
        throw new Error(
          [
            `Não foi possível salvar a parada: ${stopError?.message ?? 'parada não encontrada ou sem permissão'}`,
            rollbackError
              ? `Não foi possível restaurar o status da nota: ${rollbackError.message}`
              : null,
            cleanupError
              ? `Não foi possível remover a foto enviada: ${cleanupError.message}`
              : null,
          ]
            .filter(Boolean)
            .join(' '),
        )
      }

      setStops((current) =>
        current.map((stop) =>
          stop.id === selectedStop.id
            ? {
                ...stop,
                deliveredAt,
                proofPhotoPath: photoPath,
                proofPhotoSignedUrl: null,
                proofPhotoError: false,
              }
            : stop,
        ),
      )
      setSelectedStop(null)
      setReceiptFile(null)
      const sizeInKb = Math.round(compressedPhoto.size / 1024)
      setProofMessage({
        text: `Entrega registrada. Foto comprimida para ${sizeInKb} KB.`,
        error: false,
      })
      router.refresh()
    } catch (error) {
      setProofMessage({
        text: error instanceof Error ? error.message : 'Não foi possível registrar a entrega.',
        error: true,
      })
    } finally {
      setSavingProof(false)
    }
  }

  const latitude = currentInvoice?.lat
  const longitude = currentInvoice?.lng
  const hasCoordinates =
    latitude !== null &&
    latitude !== undefined &&
    longitude !== null &&
    longitude !== undefined &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude)
  const wazeUrl = hasCoordinates
    ? `https://waze.com/ul?ll=${latitude},${longitude}&navigate=yes`
    : null
  const googleMapsUrl = hasCoordinates
    ? `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`
    : null

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-7 sm:py-10">
      <header className="mb-6">
        <p className="text-base text-muted">
          Olá{driverName ? `, ${driverName}` : ''}. Aqui está sua rota de hoje.
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Entrega de hoje</h1>
          {zone && (
            <span className="rounded-full border border-border px-4 py-2 text-base text-muted">
              {zone}
            </span>
          )}
        </div>
        <p className="mt-3 text-base font-semibold text-lime">
          {completedCount} de {stops.length} entregues
        </p>
      </header>

      {proofMessage && !selectedStop && (
        <p
          role={proofMessage.error ? 'alert' : 'status'}
          className={`mb-4 rounded-2xl border px-4 py-3 text-base ${
            proofMessage.error
              ? 'border-error/40 bg-error/10 text-red-200'
              : 'border-success/40 bg-success/10 text-green-200'
          }`}
        >
          {proofMessage.text}
        </p>
      )}

      <section
        aria-labelledby="current-stop-heading"
        className="rounded-3xl bg-highlight p-6 text-highlight-foreground shadow-xl shadow-black/20 sm:p-8"
      >
        {currentStop && currentInvoice ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="font-mono text-2xl font-bold">
                {String(currentStop.stopOrder).padStart(2, '0')}
              </span>
              <span className="rounded-full bg-background/5 px-4 py-2 text-base font-semibold">
                Próxima entrega
              </span>
            </div>
            <h2 id="current-stop-heading" className="mt-5 text-2xl font-bold sm:text-3xl">
              {currentInvoice.customerName ?? 'Cliente'}
            </h2>
            <p className="mt-3 text-xl leading-8 sm:text-2xl">{getAddress(currentStop)}</p>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-base">
              <span>
                NF: <strong className="font-mono">{currentInvoice.invoiceNumber ?? '—'}</strong>
              </span>
              <span>Peso: {formatWeight(currentInvoice.weightKg)}</span>
              {currentInvoice.volumes !== null && <span>Volumes: {currentInvoice.volumes}</span>}
            </div>
            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              {wazeUrl ? (
                <a
                  href={wazeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="secondary-pill secondary-pill-on-light w-full"
                >
                  <Navigation className="size-5" aria-hidden="true" />
                  Abrir no Waze
                </a>
              ) : (
                <button type="button" disabled className="secondary-pill w-full opacity-50">
                  Abrir no Waze
                </button>
              )}
              {googleMapsUrl ? (
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="secondary-pill secondary-pill-on-light w-full"
                >
                  <MapPin className="size-5" aria-hidden="true" />
                  Abrir no Google Maps
                </a>
              ) : (
                <button type="button" disabled className="secondary-pill w-full opacity-50">
                  Abrir no Google Maps
                </button>
              )}
            </div>
            {!hasCoordinates && (
              <p role="status" className="mt-3 text-base text-error">
                Esta parada não tem coordenadas para abrir no mapa.
              </p>
            )}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => openDeliveryModal(currentStop)}
                className="action-pill w-full"
              >
                <CheckCircle2 className="size-5" aria-hidden="true" />
                Marcar como Entregue
              </button>
              <button
                type="button"
                onClick={() => openOccurrenceModal(currentStop)}
                className="secondary-pill secondary-pill-on-light w-full"
              >
                Não consegui entregar
              </button>
            </div>
          </>
        ) : (
          <>
            <CheckCircle2 className="size-8" aria-hidden="true" />
            <h2 id="current-stop-heading" className="mt-4 text-2xl font-bold">
              {stops.length === 0
                ? 'Nenhuma rota atribuída'
                : failedCount > 0
                  ? 'Rota finalizada com ocorrências'
                  : 'Rota concluída'}
            </h2>
            <p className="mt-3 text-base leading-7">
              {stops.length > 0
                ? failedCount > 0
                  ? `${failedCount} entrega(s) não puderam ser concluídas. A equipe poderá reagendá-las.`
                  : 'Você concluiu todas as entregas desta rota.'
                : 'Quando uma rota ativa for atribuída a você, ela aparecerá aqui.'}
            </p>
          </>
        )}
      </section>

      <section className="mt-6 rounded-3xl border border-border bg-surface p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">Progresso da rota</h2>
          <span className="font-mono text-base font-semibold text-lime">
            {completedCount} / {stops.length}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Progresso das entregas"
          aria-valuemin={0}
          aria-valuemax={stops.length}
          aria-valuenow={completedCount}
          className="mt-4 h-3 overflow-hidden rounded-full bg-background"
        >
          <div
            className="h-full rounded-full bg-success transition-[width]"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </section>

      <section className="mt-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Todas as paradas</h2>
            <p className="mt-1 text-base text-muted">
              Arraste pelo ícone para mudar a ordem. A alteração será salva automaticamente.
            </p>
          </div>
        </div>
        {orderMessage && (
          <p
            role={orderMessage.error ? 'alert' : 'status'}
            className={`mb-3 rounded-2xl border px-4 py-3 text-base ${
              orderMessage.error
                ? 'border-error/40 bg-error/10 text-red-200'
                : 'border-success/40 bg-success/10 text-green-200'
            }`}
          >
            {orderMessage.text}
          </p>
        )}
        {stops.length > 0 ? (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={stops.map((stop) => stop.id)}
              strategy={verticalListSortingStrategy}
            >
              <ol className="space-y-3">
                {stops.map((stop, index) => (
                  <SortableStop
                    key={stop.id}
                    stop={stop}
                    index={index}
                    isNext={stop.id === currentStop?.id}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        ) : (
          <p className="rounded-2xl border border-border bg-surface p-5 text-base text-muted">
            Nenhuma parada foi atribuída para hoje.
          </p>
        )}
      </section>

      {selectedStop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="proof-dialog-title"
            className="w-full max-w-lg rounded-3xl border border-border bg-surface p-6 text-foreground shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="proof-dialog-title" className="text-xl font-bold">
                  Confirmar entrega
                </h2>
                <p className="mt-2 text-base text-muted">
                  Tire uma foto do canhoto para registrar a entrega.
                </p>
              </div>
              <button
                type="button"
                onClick={closeDeliveryModal}
                disabled={savingProof}
                aria-label="Fechar"
                className="secondary-pill min-h-12 min-w-12 px-3"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={submitDelivery} className="mt-5 space-y-4">
              <label
                htmlFor="proof-photo"
                className="block rounded-2xl border-2 border-dashed border-border bg-background p-5 text-center"
              >
                <Camera className="mx-auto size-8 text-lime" aria-hidden="true" />
                <span className="mt-2 block text-base font-semibold">Escolher ou tirar foto</span>
                <span className="mt-1 block text-base text-muted">
                  Imagem de até 10 MB
                </span>
              </label>
              <input
                id="proof-photo"
                type="file"
                accept="image/*"
                capture="environment"
                required
                onChange={chooseReceipt}
                className="min-h-14 w-full rounded-2xl border border-border bg-background p-3 text-base file:mr-3 file:rounded-full file:border-0 file:bg-lime file:px-4 file:py-2 file:font-semibold file:text-background"
              />
              {receiptFile && (
                <p className="text-base text-muted">Foto selecionada: {receiptFile.name}</p>
              )}
              {proofMessage && (
                <p role="alert" className="rounded-2xl border border-error/40 bg-error/10 px-4 py-3 text-base text-red-200">
                  {proofMessage.text}
                </p>
              )}
              <button type="submit" disabled={savingProof} className="action-pill w-full">
                {savingProof ? (
                  <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-5" aria-hidden="true" />
                )}
                {savingProof ? 'Salvando entrega...' : 'Enviar foto e concluir'}
              </button>
            </form>
          </section>
        </div>
      )}
      {occurrenceStop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="occurrence-dialog-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-border bg-surface p-6 text-foreground shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="occurrence-dialog-title" className="text-xl font-bold">
                  Registrar ocorrência
                </h2>
                <p className="mt-2 text-base text-muted">
                  Conte o que aconteceu para a equipe poder reagendar.
                </p>
              </div>
              <button
                type="button"
                onClick={closeOccurrenceModal}
                disabled={savingFailure}
                aria-label="Fechar"
                className="secondary-pill min-h-12 min-w-12 px-3"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={submitOccurrence} className="mt-5 space-y-4">
              <fieldset>
                <legend className="mb-3 text-base font-semibold">Qual foi o motivo?</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    'Local fechado',
                    'Responsável ausente',
                    'Endereço não encontrado',
                    'Mercadoria recusada',
                    'Outro',
                  ].map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      aria-pressed={failureReason === reason}
                      onClick={() => setFailureReason(reason)}
                      className={`min-h-14 rounded-2xl border px-4 text-left text-base font-semibold ${
                        failureReason === reason
                          ? 'border-lime bg-lime/10 text-lime'
                          : 'border-border bg-background text-foreground'
                      }`}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </fieldset>
              {failureReason === 'Outro' && (
                <div>
                  <label htmlFor="failure-notes" className="mb-2 block text-base font-semibold">
                    Conte um pouco mais (opcional)
                  </label>
                  <textarea
                    id="failure-notes"
                    maxLength={140}
                    rows={3}
                    value={failureNotes}
                    onChange={(event) => setFailureNotes(event.target.value)}
                    className="w-full rounded-2xl border border-border bg-background p-4 text-base"
                  />
                </div>
              )}
              <div>
                <label htmlFor="failure-photo" className="mb-2 block text-base font-semibold">
                  Foto da fachada (opcional)
                </label>
                <input
                  id="failure-photo"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(event) => setFailureFile(event.target.files?.[0] ?? null)}
                  className="min-h-14 w-full rounded-2xl border border-border bg-background p-3 text-base file:mr-3 file:rounded-full file:border-0 file:bg-lime file:px-4 file:py-2 file:font-semibold file:text-background"
                />
              </div>
              {failureMessage && (
                <p role="alert" className="rounded-2xl border border-error/40 bg-error/10 px-4 py-3 text-base text-red-200">
                  {failureMessage}
                </p>
              )}
              <button
                type="submit"
                disabled={savingFailure || !failureReason}
                className="action-pill w-full"
              >
                {savingFailure && <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />}
                {savingFailure ? 'Salvando ocorrência...' : 'Confirmar ocorrência'}
              </button>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}

function SortableStop({
  stop,
  index,
  isNext,
}: {
  stop: DriverStop
  index: number
  isNext: boolean
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: stop.id })
  const style = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0) scaleX(${transform.scaleX}) scaleY(${transform.scaleY})`
      : undefined,
    transition,
    opacity: isDragging ? 0.6 : 1,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`flex items-start gap-3 rounded-2xl border p-4 ${
        isNext
          ? 'border-lime/60 bg-lime/5'
          : 'border-border bg-surface'
      } ${stop.deliveredAt ? 'opacity-75' : ''}`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Mover parada ${index + 1}`}
        className="flex min-h-12 min-w-12 touch-none items-center justify-center rounded-xl border border-border bg-background text-muted"
      >
        <GripVertical className="size-5" aria-hidden="true" />
      </button>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-background font-mono text-base font-bold text-lime">
        {String(index + 1).padStart(2, '0')}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          NF {stop.invoice?.invoiceNumber ?? '—'} · {stop.invoice?.customerName ?? 'Cliente'}
        </p>
        <p className="mt-1 text-base leading-6 text-muted">{getAddress(stop)}</p>
        <p className="mt-1 text-base text-muted">
          {formatWeight(stop.invoice?.weightKg ?? null)}
          {' · '}{stop.deliveredAt
            ? 'Entregue'
            : stop.invoice?.deliveryStatus === 'failed'
              ? 'Com ocorrência'
              : 'Pendente'}
        </p>
        {stop.failureReason && (
          <p className="mt-1 text-base text-warning">Motivo: {stop.failureReason}</p>
        )}
        {stop.deliveredAt && stop.proofPhotoSignedUrl && (
          <a
            href={stop.proofPhotoSignedUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex min-h-12 items-center rounded-full border border-border px-4 text-base font-semibold hover:bg-background"
          >
            Ver foto do canhoto
          </a>
        )}
        {stop.deliveredAt && stop.proofPhotoError && (
          <p className="mt-2 text-base text-error">Não foi possível abrir a foto do canhoto.</p>
        )}
        {stop.failurePhotoSignedUrl && (
          <a
            href={stop.failurePhotoSignedUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex min-h-12 items-center rounded-full border border-border px-4 text-base font-semibold hover:bg-background"
          >
            Ver foto da ocorrência
          </a>
        )}
      </div>
    </li>
  )
}
