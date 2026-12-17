import { XMLParser } from 'fast-xml-parser'
import { NextResponse, type NextRequest } from 'next/server'
import { detectSpZone, geocodeAddress } from '@/lib/maps'
import { requireAdmin } from '@/lib/supabase/require-admin'

type XmlRecord = Record<string, unknown>

type InvoiceCandidate = {
  fileName: string
  access_key: string
  invoice_number: string | null
  customer_name: string | null
  street: string | null
  number: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  zip_code: string | null
  full_address: string
  weight_kg: number | null
  volumes: number | null
}

type ImportSummary = {
  imported: number
  duplicates: number
  errors: number
  geocodeErrors: number
  details: Array<{ fileName: string; message: string }>
}

const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  removeNSPrefix: true,
  trimValues: true,
})

function asRecord(value: unknown): XmlRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as XmlRecord)
    : null
}

function text(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return null
  }

  const result = String(value).trim()
  return result.length > 0 ? result : null
}

function numericValue(value: unknown): number | null {
  const raw = text(value)
  if (!raw) {
    return null
  }

  const normalized = raw.includes(',')
    ? raw.replace(/\./g, '').replace(',', '.')
    : raw
  const result = Number(normalized)
  return Number.isFinite(result) ? result : null
}

function parseInvoice(fileName: string, xml: string): InvoiceCandidate {
  const root = asRecord(parser.parse(xml))
  const nfeProc = asRecord(root?.nfeProc)
  const nfe = asRecord(nfeProc?.NFe) ?? asRecord(root?.NFe)
  const info = asRecord(nfe?.infNFe)

  if (!info) {
    throw new Error('Estrutura NF-e não encontrada no XML.')
  }

  const accessKey = text(info['@_Id'])?.replace(/^NFe/i, '')
  if (!accessKey) {
    throw new Error('Chave de acesso da NF-e ausente.')
  }

  const ide = asRecord(info.ide)
  const destination = asRecord(info.dest)
  const address = asRecord(destination?.enderDest)
  const transport = asRecord(info.transp)
  const rawVolumes = transport?.vol
  const volumes = (Array.isArray(rawVolumes) ? rawVolumes : [rawVolumes])
    .map(asRecord)
    .filter((volume): volume is XmlRecord => volume !== null)

  const weightValues = volumes
    .map((volume) => numericValue(volume.pesoB) ?? numericValue(volume.pesoL))
    .filter((weight): weight is number => weight !== null)
  const volumeCounts = volumes
    .map((volume) => numericValue(volume.qVol))
    .filter((count): count is number => count !== null)

  const street = text(address?.xLgr)
  const number = text(address?.nro)
  const neighborhood = text(address?.xBairro)
  const city = text(address?.xMun)
  const state = text(address?.UF)
  const zipCode = text(address?.CEP)
  const fullAddress = [
    [street, number].filter(Boolean).join(', '),
    neighborhood,
    [city, state].filter(Boolean).join(' - '),
    zipCode,
  ]
    .filter(Boolean)
    .join(', ')

  return {
    fileName,
    access_key: accessKey,
    invoice_number: text(ide?.nNF),
    customer_name: text(destination?.xNome),
    street,
    number,
    neighborhood,
    city,
    state,
    zip_code: zipCode,
    full_address: fullAddress,
    weight_kg: weightValues.length
      ? weightValues.reduce((total, weight) => total + weight, 0)
      : null,
    volumes: volumeCounts.length
      ? Math.round(volumeCounts.reduce((total, count) => total + count, 0))
      : null,
  }
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Erro inesperado ao processar o arquivo.'
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let nextIndex = 0

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex
        nextIndex += 1
        results[index] = await mapper(items[index])
      }
    }),
  )

  return results
}

export async function POST(request: NextRequest) {
  const summary: ImportSummary = {
    imported: 0,
    duplicates: 0,
    errors: 0,
    geocodeErrors: 0,
    details: [],
  }

  try {
    const authorization = await requireAdmin()
    if (!authorization.authorized) {
      return NextResponse.json(
        { error: 'Acesso não autorizado.' },
        { status: authorization.status },
      )
    }

    let formData: FormData
    try {
      formData = await request.formData()
    } catch {
      return NextResponse.json(
        { error: 'Envie os arquivos usando multipart/form-data.' },
        { status: 400 },
      )
    }

    const entries = formData.getAll('files')
    if (entries.length === 0) {
      return NextResponse.json(
        { error: 'Selecione pelo menos um arquivo XML.' },
        { status: 400 },
      )
    }

    const candidates: InvoiceCandidate[] = []
    const incomingKeys = new Set<string>()

    for (const entry of entries) {
      if (!(entry instanceof File)) {
        summary.errors += 1
        summary.details.push({
          fileName: 'desconhecido',
          message: 'O campo files contém um valor que não é arquivo.',
        })
        continue
      }

      if (!entry.name.toLowerCase().endsWith('.xml')) {
        summary.errors += 1
        summary.details.push({
          fileName: entry.name,
          message: 'Somente arquivos .xml são aceitos.',
        })
        continue
      }

      try {
        const candidate = parseInvoice(entry.name, await entry.text())
        if (incomingKeys.has(candidate.access_key)) {
          summary.duplicates += 1
          continue
        }
        incomingKeys.add(candidate.access_key)
        candidates.push(candidate)
      } catch (error) {
        summary.errors += 1
        summary.details.push({
          fileName: entry.name,
          message: getErrorMessage(error),
        })
      }
    }

    const existingKeys = new Set<string>()
    const keys = candidates.map((candidate) => candidate.access_key)
    for (let offset = 0; offset < keys.length; offset += 100) {
      const { data, error } = await authorization.supabase
        .from('invoices')
        .select('access_key')
        .in('access_key', keys.slice(offset, offset + 100))

      if (error) {
        throw new Error(`Não foi possível verificar duplicadas: ${error.message}`)
      }

      data.forEach((invoice) => existingKeys.add(invoice.access_key))
    }

    const newCandidates = candidates.filter((candidate) => {
      if (existingKeys.has(candidate.access_key)) {
        summary.duplicates += 1
        return false
      }
      return true
    })

    const geocodedCandidates = await mapWithConcurrency(
      newCandidates,
      5,
      async (candidate) => {
        let coordinates: { lat: number; lng: number } | null = null
        if (candidate.city || candidate.street || candidate.zip_code) {
          try {
            coordinates = await geocodeAddress({
              street: candidate.street,
              number: candidate.number,
              neighborhood: candidate.neighborhood,
              city: candidate.city,
              state: candidate.state,
              zipCode: candidate.zip_code,
            })
          } catch {
            coordinates = null
          }
        }

        if (!coordinates) {
          summary.geocodeErrors += 1
        }

        return { candidate, coordinates }
      },
    )

    for (const { candidate, coordinates } of geocodedCandidates) {
      const { error } = await authorization.supabase.from('invoices').insert({
        access_key: candidate.access_key,
        invoice_number: candidate.invoice_number,
        customer_name: candidate.customer_name,
        street: candidate.street,
        number: candidate.number,
        neighborhood: candidate.neighborhood,
        city: candidate.city,
        state: candidate.state,
        zip_code: candidate.zip_code,
        full_address: candidate.full_address,
        weight_kg: candidate.weight_kg,
        volumes: candidate.volumes,
        lat: coordinates?.lat ?? null,
        lng: coordinates?.lng ?? null,
        zone: detectSpZone(
          candidate.city,
          candidate.neighborhood,
          coordinates?.lat ?? null,
          coordinates?.lng ?? null,
        ),
        geocode_status: coordinates ? 'ok' : 'error',
      })

      if (error?.code === '23505') {
        summary.duplicates += 1
      } else if (error) {
        summary.errors += 1
        summary.details.push({
          fileName: candidate.fileName,
          message: 'Não foi possível salvar a nota fiscal.',
        })
      } else {
        summary.imported += 1
      }
    }

    return NextResponse.json(summary)
  } catch {
    return NextResponse.json(
      { error: 'Falha ao importar as notas fiscais.', ...summary },
      { status: 500 },
    )
  }
}
