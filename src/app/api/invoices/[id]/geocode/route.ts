import { NextResponse, type NextRequest } from 'next/server'
import { detectSpZone, geocodeAddress } from '@/lib/maps'
import { requireAdmin } from '@/lib/supabase/require-admin'

type AddressBody = {
  street: string
  number: string
  neighborhood: string
  city: string
  state: string
  zipCode: string
}

function isAddressBody(value: unknown): value is AddressBody {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const body = value as Record<string, unknown>
  return ['street', 'number', 'neighborhood', 'city', 'state', 'zipCode'].every(
    (field) => typeof body[field] === 'string',
  )
}

function nullableText(value: string) {
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authorization = await requireAdmin().catch(() => null)
  if (!authorization) {
    return NextResponse.json(
      { error: 'Não foi possível verificar as permissões administrativas.' },
      { status: 500 },
    )
  }
  if (!authorization.authorized) {
    return NextResponse.json(
      { error: 'Acesso não autorizado.' },
      { status: authorization.status },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Corpo JSON inválido.' }, { status: 400 })
  }

  if (!isAddressBody(body)) {
    return NextResponse.json(
      { error: 'Informe os campos de endereço em formato válido.' },
      { status: 400 },
    )
  }

  const street = nullableText(body.street)
  const number = nullableText(body.number)
  const neighborhood = nullableText(body.neighborhood)
  const city = nullableText(body.city)
  const state = nullableText(body.state)
  const zipCode = nullableText(body.zipCode)

  if (!street || !city) {
    return NextResponse.json(
      { error: 'Rua e cidade são obrigatórias para geocodificação.' },
      { status: 400 },
    )
  }

  let coordinates: { lat: number; lng: number } | null
  try {
    coordinates = await geocodeAddress({
      street,
      number,
      neighborhood,
      city,
      state,
      zipCode,
    })
  } catch {
    return NextResponse.json(
      { error: 'O serviço de geocodificação está indisponível.' },
      { status: 502 },
    )
  }

  const fullAddress = [
    [street, number].filter(Boolean).join(', '),
    neighborhood,
    [city, state].filter(Boolean).join(' - '),
    zipCode,
  ]
    .filter(Boolean)
    .join(', ')
  const { id } = await context.params
  const { data: invoice, error } = await authorization.supabase
    .from('invoices')
    .update({
      street,
      number,
      neighborhood,
      city,
      state,
      zip_code: zipCode,
      full_address: fullAddress,
      lat: coordinates?.lat ?? null,
      lng: coordinates?.lng ?? null,
      zone: detectSpZone(
        city,
        neighborhood,
        coordinates?.lat ?? null,
        coordinates?.lng ?? null,
      ),
      geocode_status: coordinates ? 'ok' : 'error',
    })
    .eq('id', id)
    .select(
      'id, street, number, neighborhood, city, state, zip_code, full_address, lat, lng, zone, geocode_status',
    )
    .maybeSingle()

  if (error) {
    return NextResponse.json(
      { error: 'Não foi possível atualizar o endereço da nota fiscal.' },
      { status: 500 },
    )
  }
  if (!invoice) {
    return NextResponse.json({ error: 'Nota fiscal não encontrada.' }, { status: 404 })
  }

  return NextResponse.json({ invoice })
}
