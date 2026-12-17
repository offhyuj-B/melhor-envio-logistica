import { InvoicesManager, type AdminInvoice } from './InvoicesManager'
import { createClient } from '@/lib/supabase/server'

const pageSize = 1000

export default async function AdminInvoicesPage() {
  const supabase = await createClient()
  const invoiceRows = []

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('invoices')
      .select(
        'id, invoice_number, customer_name, street, number, neighborhood, city, state, zip_code, full_address, weight_kg, volumes, zone, geocode_status, delivery_status',
      )
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1)

    if (error) {
      throw new Error(`Não foi possível carregar as notas fiscais: ${error.message}`)
    }

    invoiceRows.push(...(data ?? []))
    if ((data ?? []).length < pageSize) break
  }

  const stopRows = []
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('route_stops')
      .select(
        'id, route_id, invoice_id, delivered_at, proof_photo_url, failure_reason, failure_photo_url',
      )
      .not('invoice_id', 'is', null)
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1)

    if (error) {
      throw new Error(`Não foi possível carregar os comprovantes e ocorrências: ${error.message}`)
    }

    stopRows.push(...(data ?? []))
    if ((data ?? []).length < pageSize) break
  }

  const routeIds = [
    ...new Set(
      stopRows
        .map((stop) => stop.route_id)
        .filter((id): id is string => id !== null),
    ),
  ]
  const { data: routes, error: routesError } = routeIds.length
    ? await supabase.from('routes').select('id, driver_id').in('id', routeIds)
    : { data: [], error: null }

  if (routesError) {
    throw new Error(`Não foi possível carregar os dados das rotas: ${routesError.message}`)
  }

  const driverIds = [
    ...new Set(
      (routes ?? [])
        .map((route) => route.driver_id)
        .filter((id): id is string => id !== null),
    ),
  ]
  const { data: drivers, error: driversError } = driverIds.length
    ? await supabase.from('profiles').select('id, full_name').in('id', driverIds)
    : { data: [], error: null }

  if (driversError) {
    throw new Error(`Não foi possível carregar os nomes dos motoristas: ${driversError.message}`)
  }

  const driverNames = new Map(
    (drivers ?? []).map((driver) => [driver.id, driver.full_name ?? 'Motorista']),
  )
  const driverByRoute = new Map(
    (routes ?? []).map((route) => [
      route.id,
      route.driver_id ? driverNames.get(route.driver_id) ?? 'Motorista' : 'Motorista não definido',
    ]),
  )
  const photoPaths = [
    ...new Set(
      stopRows.flatMap((stop) => [
        stop.proof_photo_url,
        stop.failure_photo_url,
      ]).filter((path): path is string => path !== null),
    ),
  ]
  const photosByPath = new Map<string, string>()
  for (let offset = 0; offset < photoPaths.length; offset += 100) {
    const paths = photoPaths.slice(offset, offset + 100)
    const { data, error } = await supabase.storage
      .from('canhotos')
      .createSignedUrls(paths, 3600)
    if (error) {
      throw new Error(`Não foi possível preparar as fotos: ${error.message}`)
    }
    for (const photo of data ?? []) {
      if (photo.path && photo.signedUrl) {
        photosByPath.set(photo.path, photo.signedUrl)
      }
    }
  }

  const stopDetails = new Map<
    string,
    {
      failureReason: string | null
      failurePhotoPath: string | null
      proofPhotoPath: string | null
      deliveredAt: string | null
      driverName: string | null
    }
  >()
  for (const stop of stopRows) {
    if (!stop.invoice_id) continue
    const current = stopDetails.get(stop.invoice_id) ?? {
      failureReason: null,
      failurePhotoPath: null,
      proofPhotoPath: null,
      deliveredAt: null,
      driverName: null,
    }

    if (stop.failure_reason) {
      current.failureReason = stop.failure_reason
      current.failurePhotoPath = stop.failure_photo_url
    }
    if (
      stop.delivered_at &&
      (!current.deliveredAt ||
        Date.parse(stop.delivered_at) > Date.parse(current.deliveredAt))
    ) {
      current.deliveredAt = stop.delivered_at
      current.proofPhotoPath = stop.proof_photo_url
      current.driverName = stop.route_id
        ? driverByRoute.get(stop.route_id) ?? 'Motorista não definido'
        : 'Motorista não definido'
    }
    stopDetails.set(stop.invoice_id, current)
  }

  const invoices: AdminInvoice[] = invoiceRows.map((invoice) => {
    const details = stopDetails.get(invoice.id)
    return {
      ...invoice,
      failure_reason: details?.failureReason ?? null,
      failure_photo_url: details?.failurePhotoPath ?? null,
      failure_photo_signed_url: details?.failurePhotoPath
        ? photosByPath.get(details.failurePhotoPath) ?? null
        : null,
      proof_photo_signed_url: details?.proofPhotoPath
        ? photosByPath.get(details.proofPhotoPath) ?? null
        : null,
      delivered_at: details?.deliveredAt ?? null,
      driver_name: details?.driverName ?? null,
    }
  })

  return <InvoicesManager invoices={invoices} />
}
