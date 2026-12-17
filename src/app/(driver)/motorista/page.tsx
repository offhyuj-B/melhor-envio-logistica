import { redirect } from 'next/navigation'
import { DriverDashboard, type DriverStop } from './DriverDashboard'
import { requireDriver } from '@/lib/supabase/require-driver'

export default async function DriverHomePage() {
  const authorization = await requireDriver()
  if (!authorization.authorized) {
    redirect(authorization.status === 401 ? '/login' : '/admin')
  }

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
  }).format(new Date())
  const routeResult = await authorization.supabase
    .from('routes')
    .select('id, zone')
    .eq('driver_id', authorization.user.id)
    .eq('route_date', today)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle()

  if (routeResult.error) {
    throw new Error(`Não foi possível carregar sua rota: ${routeResult.error.message}`)
  }

  let stops: DriverStop[] = []
  if (routeResult.data) {
    const { data: rawStops, error: stopsError } = await authorization.supabase
      .from('route_stops')
      .select('id, stop_order, delivered_at, proof_photo_url, failure_reason, failure_photo_url, invoice_id')
      .eq('route_id', routeResult.data.id)
      .order('stop_order', { ascending: true })

    if (stopsError) {
      throw new Error(`Não foi possível carregar as paradas: ${stopsError.message}`)
    }

    const invoiceIds = [
      ...new Set(
        (rawStops ?? [])
          .map((stop) => stop.invoice_id)
          .filter((invoiceId): invoiceId is string => invoiceId !== null),
      ),
    ]
    const { data: invoices, error: invoicesError } = invoiceIds.length
      ? await authorization.supabase
          .from('invoices')
          .select(
            'id, invoice_number, customer_name, full_address, street, number, neighborhood, city, state, zip_code, weight_kg, volumes, lat, lng, delivery_status',
          )
          .in('id', invoiceIds)
      : { data: [], error: null }

    if (invoicesError) {
      throw new Error(`Não foi possível carregar os dados das notas: ${invoicesError.message}`)
    }

    const invoicesById = new Map((invoices ?? []).map((invoice) => [invoice.id, invoice]))
    const photoPaths = [
      ...new Set(
        (rawStops ?? [])
          .flatMap((stop) => [stop.proof_photo_url, stop.failure_photo_url])
          .filter((path): path is string => path !== null),
      ),
    ]
    const { data: signedPhotosData, error: signedPhotosError } = photoPaths.length
      ? await authorization.supabase.storage
          .from('canhotos')
          .createSignedUrls(photoPaths, 3600)
      : { data: [], error: null }

    if (signedPhotosError) {
      throw new Error(`Não foi possível preparar as fotos dos comprovantes: ${signedPhotosError.message}`)
    }

    const signedPhotos = new Map<string, { url: string | null; error: boolean }>()
    for (const photo of signedPhotosData ?? []) {
      if (photo.path) {
        signedPhotos.set(photo.path, {
          url: photo.signedUrl,
          error: Boolean(photo.error || !photo.signedUrl),
        })
      }
    }

    stops = await Promise.all(
      (rawStops ?? []).map(async (stop) => {
        const invoice = stop.invoice_id ? invoicesById.get(stop.invoice_id) : null
        const signedPhoto = stop.proof_photo_url
          ? signedPhotos.get(stop.proof_photo_url)
          : undefined

        return {
          id: stop.id,
          stopOrder: stop.stop_order,
          deliveredAt: stop.delivered_at,
          proofPhotoPath: stop.proof_photo_url,
          proofPhotoSignedUrl: signedPhoto?.url ?? null,
          proofPhotoError: signedPhoto?.error ?? false,
          failureReason: stop.failure_reason,
          failurePhotoPath: stop.failure_photo_url,
          failurePhotoSignedUrl: stop.failure_photo_url
            ? signedPhotos.get(stop.failure_photo_url)?.url ?? null
            : null,
          invoice: invoice
            ? {
                id: invoice.id,
                invoiceNumber: invoice.invoice_number,
                customerName: invoice.customer_name,
                fullAddress: invoice.full_address,
                street: invoice.street,
                number: invoice.number,
                neighborhood: invoice.neighborhood,
                city: invoice.city,
                state: invoice.state,
                zipCode: invoice.zip_code,
                weightKg: invoice.weight_kg === null ? null : Number(invoice.weight_kg),
                volumes: invoice.volumes,
                lat: invoice.lat,
                lng: invoice.lng,
                deliveryStatus: invoice.delivery_status,
              }
            : null,
        }
      }),
    )
  }

  return (
    <DriverDashboard
      driverId={authorization.user.id}
      routeId={routeResult.data?.id ?? null}
      driverName={authorization.profile.full_name ?? null}
      zone={routeResult.data?.zone ?? null}
      stops={stops}
    />
  )
}
