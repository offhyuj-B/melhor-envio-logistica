import 'server-only'

export type GeocodeAddressInput = {
  street: string | null
  number: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  zipCode: string | null
}

export type Coordinates = {
  lat: number
  lng: number
}

export type RouteStopCoordinates = Coordinates & {
  id: string
}

export type OptimizedRoute = {
  stops: RouteStopCoordinates[]
  distanceMeters: number
  estimatedTimeSeconds: number
}

export type SpZone =
  | 'Centro'
  | 'Zona Leste'
  | 'Zona Sul'
  | 'Zona Norte'
  | 'Zona Oeste'
  | 'Grande SP'
  | 'Indefinida'

const metropolitanCities = new Set([
  'aruja',
  'barueri',
  'biritiba mirim',
  'caieiras',
  'cajamar',
  'carapicuiba',
  'cotia',
  'diadema',
  'embu das artes',
  'embu guacu',
  'ferraz de vasconcelos',
  'franco da rocha',
  'francisco morato',
  'guararema',
  'guarulhos',
  'itapecerica da serra',
  'itapevi',
  'itaquaquecetuba',
  'jandira',
  'juquitiba',
  'mairipora',
  'maua',
  'mogi das cruzes',
  'osasco',
  'pirapora do bom jesus',
  'poa',
  'ribeirao pires',
  'rio grande da serra',
  'salesopolis',
  'santa isabel',
  'santana de parnaiba',
  'santo andre',
  'sao bernardo do campo',
  'sao caetano do sul',
  'sao lourenco da serra',
  'suzano',
  'taboao da serra',
  'vargem grande paulista',
])

const centralNeighborhoods = new Set([
  'bela vista',
  'bom retiro',
  'cambuci',
  'centro',
  'consolacao',
  'liberdade',
  'republica',
  'se',
  'santa cecilia',
])

const neighborhoodZones: Array<[SpZone, Set<string>]> = [
  [
    'Zona Leste',
    new Set([
      'analia franco',
      'aricanduva',
      'artur alvim',
      'cangaiba',
      'carrrao',
      'cidade tiradentes',
      'ermelino matarazzo',
      'guaianases',
      'itaim paulista',
      'itaquera',
      'mooca',
      'parque do carmo',
      'penha',
      'sao mateus',
      'sao miguel paulista',
      'sapopemba',
      'tatuape',
      'vila formosa',
      'vila matilde',
      'vila prudente',
    ]),
  ],
  [
    'Zona Sul',
    new Set([
      'brooklin',
      'campo belo',
      'campo limpo',
      'capao redondo',
      'cidade ademar',
      'cidade dutra',
      'grajau',
      'jardim angela',
      'jardim sao luis',
      'ipiranga',
      'jabaquara',
      'marsilac',
      'moema',
      'parelheiros',
      'santo amaro',
      'socorro',
      'vila mariana',
    ]),
  ],
  [
    'Zona Norte',
    new Set([
      'brasilandia',
      'casa verde',
      'freguesia do o',
      'jacana',
      'limao',
      'mandaqui',
      'parada inglesa',
      'santana',
      'tremembe',
      'tucuruvi',
      'vila medeiros',
      'vila guilherme',
      'vila maria',
    ]),
  ],
  [
    'Zona Oeste',
    new Set([
      'alto de pinheiros',
      'butanta',
      'jaguare',
      'jaragua',
      'lapa',
      'morumbi',
      'perdizes',
      'pinheiros',
      'pirituba',
      'raposo tavares',
      'rio pequeno',
      'vila leopoldina',
    ]),
  ],
]

function normalize(value: string | null | undefined) {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export async function geocodeAddress(
  address: GeocodeAddressInput,
): Promise<Coordinates | null> {
  const apiKey = process.env.TOMTOM_API_KEY
  if (!apiKey) {
    throw new Error('TOMTOM_API_KEY is not configured.')
  }

  const streetAddress = [address.street, address.number]
    .filter((part) => part?.trim())
    .join(' ')
  const query = [
    streetAddress,
    address.neighborhood,
    address.city,
    address.state,
    address.zipCode,
    'Brasil',
  ]
    .filter((part) => part?.trim())
    .join(', ')

  if (!query || query === 'Brasil') {
    return null
  }

  const params = new URLSearchParams({
    key: apiKey,
    countrySet: 'BR',
    limit: '1',
  })
  const url = `https://api.tomtom.com/search/2/geocode/${encodeURIComponent(query)}.json?${params.toString()}`
  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  })

  if (!response.ok) {
    throw new Error(`TomTom geocoding request failed with status ${response.status}.`)
  }

  const payload: unknown = await response.json()
  if (typeof payload !== 'object' || payload === null || !('results' in payload)) {
    return null
  }

  const results = payload.results
  if (!Array.isArray(results) || results.length === 0) {
    return null
  }

  const firstResult: unknown = results[0]
  if (typeof firstResult !== 'object' || firstResult === null || !('position' in firstResult)) {
    return null
  }

  const position = firstResult.position
  if (typeof position !== 'object' || position === null || !('lat' in position) || !('lon' in position)) {
    return null
  }

  const lat = Number(position.lat)
  const lng = Number(position.lon)
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
}

export async function optimizeRouteTomTom(
  origin: Coordinates,
  stops: RouteStopCoordinates[],
  travelMode: 'truck' | 'car' = 'truck',
): Promise<OptimizedRoute> {
  const apiKey = process.env.TOMTOM_API_KEY
  if (!apiKey) {
    throw new Error('TOMTOM_API_KEY is not configured.')
  }
  if (stops.length === 0) {
    return { stops: [], distanceMeters: 0, estimatedTimeSeconds: 0 }
  }

  const locations = [
    `${origin.lat},${origin.lng}`,
    ...stops.map((stop) => `${stop.lat},${stop.lng}`),
  ].join(':')
  const params = new URLSearchParams({
    key: apiKey,
    computeBestOrder: 'true',
    traffic: 'true',
    travelMode,
  })
  const url = `https://api.tomtom.com/routing/1/calculateRoute/${locations}/json?${params.toString()}`
  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  })

  if (!response.ok) {
    throw new Error(`TomTom route optimization failed with status ${response.status}.`)
  }

  const payload: unknown = await response.json()
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('routes' in payload) ||
    !Array.isArray(payload.routes) ||
    payload.routes.length === 0
  ) {
    throw new Error('TomTom returned no route for these stops.')
  }

  const route: unknown = payload.routes[0]
  if (
    typeof route !== 'object' ||
    route === null ||
    !('summary' in route) ||
    typeof route.summary !== 'object' ||
    route.summary === null
  ) {
    throw new Error('TomTom returned an invalid route summary.')
  }

  const summary = route.summary
  if (!('lengthInMeters' in summary) || !('travelTimeInSeconds' in summary)) {
    throw new Error('TomTom route summary is missing distance or travel time.')
  }

  const distanceMeters = Number(summary.lengthInMeters)
  const estimatedTimeSeconds = Number(summary.travelTimeInSeconds)
  if (!Number.isFinite(distanceMeters) || !Number.isFinite(estimatedTimeSeconds)) {
    throw new Error('TomTom returned invalid distance or travel time values.')
  }

  let orderedStops = stops
  if ('optimizedWaypoints' in route && Array.isArray(route.optimizedWaypoints)) {
    const optimizedOrder = new Map<number, number>()
    for (const waypoint of route.optimizedWaypoints) {
      if (
        typeof waypoint === 'object' &&
        waypoint !== null &&
        'providedIndex' in waypoint &&
        'optimizedIndex' in waypoint
      ) {
        const providedIndex = Number(waypoint.providedIndex)
        const optimizedIndex = Number(waypoint.optimizedIndex)
        if (Number.isInteger(providedIndex) && Number.isInteger(optimizedIndex)) {
          optimizedOrder.set(providedIndex, optimizedIndex)
        }
      }
    }

    orderedStops = stops
      .map((stop, index) => ({
        stop,
        optimizedIndex: optimizedOrder.get(index + 1) ?? index + 1,
      }))
      .sort((left, right) => left.optimizedIndex - right.optimizedIndex)
      .map(({ stop }) => stop)
  }

  return { stops: orderedStops, distanceMeters, estimatedTimeSeconds }
}

export function detectSpZone(
  city: string | null | undefined,
  neighborhood: string | null | undefined,
  lat: number | null,
  lng: number | null,
): SpZone {
  const normalizedCity = normalize(city)

  if (metropolitanCities.has(normalizedCity)) {
    return 'Grande SP'
  }

  if (normalizedCity !== 'sao paulo' && normalizedCity !== 'sao paulo capital') {
    return 'Indefinida'
  }

  const normalizedNeighborhood = normalize(neighborhood)
  if (centralNeighborhoods.has(normalizedNeighborhood)) {
    return 'Centro'
  }

  const hasCoordinates =
    lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)

  if (hasCoordinates) {
    if (lat < -23.9 || lat > -23.35 || lng < -46.83 || lng > -46.35) {
      return 'Indefinida'
    }

    const centerLat = -23.5505
    const centerLng = -46.6333
    const northSouth = lat - centerLat
    const eastWest = (lng - centerLng) * 0.9

    if (Math.abs(northSouth) < 0.025 && Math.abs(eastWest) < 0.035) {
      return 'Centro'
    }

    if (Math.abs(eastWest) > Math.abs(northSouth)) {
      return eastWest > 0 ? 'Zona Leste' : 'Zona Oeste'
    }

    return northSouth > 0 ? 'Zona Norte' : 'Zona Sul'
  }

  return (
    neighborhoodZones.find(([, neighborhoods]) =>
      neighborhoods.has(normalizedNeighborhood),
    )?.[0] ?? 'Indefinida'
  )
}
