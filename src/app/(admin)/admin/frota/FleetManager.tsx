'use client'

import {
  LoaderCircle,
  Pencil,
  Plus,
  Truck,
  UserPlus,
  Users,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState, type FormEvent } from 'react'
import { createClient } from '@/lib/supabase/client'

type Vehicle = {
  id: string
  name: string
  vehicle_type: string
  plate: string
  max_weight_kg: number
  active: boolean
}

type Driver = {
  id: string
  full_name: string | null
  username: string | null
  is_available_today: boolean
  default_vehicle_id: string | null
}

type VehicleForm = {
  id: string | null
  name: string
  vehicle_type: string
  plate: string
  max_weight_kg: string
}

const vehicleTypes = ['HR', '3/4', 'Toco', 'Truck', 'Carreta', 'VUC', 'Outro']
const emptyVehicleForm: VehicleForm = {
  id: null,
  name: '',
  vehicle_type: 'HR',
  plate: '',
  max_weight_kg: '',
}

function rotationDay(plate: string) {
  const digit = plate.replace(/\D/g, '').slice(-1)
  if (digit === '1' || digit === '2') return 'Segunda-feira'
  if (digit === '3' || digit === '4') return 'Terça-feira'
  if (digit === '5' || digit === '6') return 'Quarta-feira'
  if (digit === '7' || digit === '8') return 'Quinta-feira'
  if (digit === '9' || digit === '0') return 'Sexta-feira'
  return 'Informe a placa para ver o rodízio'
}

export function FleetManager({
  initialVehicles,
  initialDrivers,
}: {
  initialVehicles: Vehicle[]
  initialDrivers: Driver[]
}) {
  const router = useRouter()
  const [tab, setTab] = useState<'vehicles' | 'drivers'>('vehicles')
  const [vehicles, setVehicles] = useState(initialVehicles)
  const [drivers, setDrivers] = useState(initialDrivers)
  const [vehicleForm, setVehicleForm] = useState<VehicleForm>(emptyVehicleForm)
  const [savingVehicle, setSavingVehicle] = useState(false)
  const [updatingDriverId, setUpdatingDriverId] = useState<string | null>(null)
  const [creatingDriver, setCreatingDriver] = useState(false)
  const [driverForm, setDriverForm] = useState({ name: '', username: '', password: '' })
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)

  useEffect(() => setVehicles(initialVehicles), [initialVehicles])
  useEffect(() => setDrivers(initialDrivers), [initialDrivers])

  const supabase = createClient()

  function editVehicle(vehicle: Vehicle) {
    setVehicleForm({
      id: vehicle.id,
      name: vehicle.name,
      vehicle_type: vehicle.vehicle_type,
      plate: vehicle.plate,
      max_weight_kg: String(vehicle.max_weight_kg),
    })
    setMessage(null)
  }

  async function saveVehicle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingVehicle) return

    setSavingVehicle(true)
    setMessage(null)
    const values = {
      name: vehicleForm.name.trim(),
      vehicle_type: vehicleForm.vehicle_type,
      plate: vehicleForm.plate.toUpperCase().replace(/[^A-Z0-9]/g, ''),
      max_weight_kg: Number(vehicleForm.max_weight_kg),
    }

    try {
      const { error } = vehicleForm.id
        ? await supabase.from('vehicles').update(values).eq('id', vehicleForm.id)
        : await supabase.from('vehicles').insert(values)

      if (error) {
        throw new Error(
          error.code === '23505'
            ? 'Já existe um caminhão cadastrado com essa placa.'
            : `Não foi possível salvar o caminhão: ${error.message}`,
        )
      }

      setVehicleForm(emptyVehicleForm)
      setMessage({ text: 'Caminhão salvo com sucesso.', error: false })
      router.refresh()
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : 'Não foi possível salvar o caminhão.',
        error: true,
      })
    } finally {
      setSavingVehicle(false)
    }
  }

  async function toggleVehicle(vehicle: Vehicle) {
    setMessage(null)
    const { error } = await supabase
      .from('vehicles')
      .update({ active: !vehicle.active })
      .eq('id', vehicle.id)

    if (error) {
      setMessage({ text: `Não foi possível atualizar o caminhão: ${error.message}`, error: true })
      return
    }

    setVehicles((current) =>
      current.map((item) =>
        item.id === vehicle.id ? { ...item, active: !vehicle.active } : item,
      ),
    )
    router.refresh()
  }

  async function updateDriver(driver: Driver, changes: Partial<Driver>) {
    setUpdatingDriverId(driver.id)
    setMessage(null)
    const { error } = await supabase
      .from('profiles')
      .update(changes)
      .eq('id', driver.id)

    if (error) {
      setMessage({ text: `Não foi possível atualizar o motorista: ${error.message}`, error: true })
      setUpdatingDriverId(null)
      return
    }

    setDrivers((current) =>
      current.map((item) => (item.id === driver.id ? { ...item, ...changes } : item)),
    )
    setUpdatingDriverId(null)
    router.refresh()
  }

  async function createDriver(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creatingDriver) return

    setCreatingDriver(true)
    setMessage(null)
    try {
      const response = await fetch('/api/admin/drivers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(driverForm),
      })
      const result = (await response.json()) as { error?: string }
      if (!response.ok) {
        throw new Error(result.error ?? 'Não foi possível criar o motorista.')
      }

      setDriverForm({ name: '', username: '', password: '' })
      setMessage({ text: 'Motorista criado com sucesso.', error: false })
      router.refresh()
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : 'Não foi possível criar o motorista.',
        error: true,
      })
    } finally {
      setCreatingDriver(false)
    }
  }

  return (
    <main>
      <header className="mb-8">
        <p className="text-base font-semibold uppercase tracking-wide text-lime">
          Administração
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
          Caminhões e Motoristas
        </h1>
        <p className="mt-3 text-base leading-7 text-muted">
          Cadastre os veículos e organize quem está disponível para dirigir hoje.
        </p>
      </header>

      <div className="mb-6 flex flex-wrap gap-3" role="tablist" aria-label="Frota">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'vehicles'}
          onClick={() => setTab('vehicles')}
          className={tab === 'vehicles' ? 'action-pill' : 'secondary-pill'}
        >
          <Truck className="size-5" aria-hidden="true" />
          Caminhões
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'drivers'}
          onClick={() => setTab('drivers')}
          className={tab === 'drivers' ? 'action-pill' : 'secondary-pill'}
        >
          <Users className="size-5" aria-hidden="true" />
          Motoristas
        </button>
      </div>

      {message && (
        <p
          role={message.error ? 'alert' : 'status'}
          className={`mb-5 rounded-2xl border px-4 py-3 text-base ${
            message.error
              ? 'border-error/40 bg-error/10 text-red-200'
              : 'border-success/40 bg-success/10 text-green-200'
          }`}
        >
          {message.text}
        </p>
      )}

      {tab === 'vehicles' ? (
        <div role="tabpanel" className="grid gap-6 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <section className="h-fit rounded-3xl border border-border bg-surface p-5 sm:p-7">
            <h2 className="text-xl font-semibold">
              {vehicleForm.id ? 'Editar caminhão' : 'Cadastrar caminhão'}
            </h2>
            <form onSubmit={saveVehicle} className="mt-5 space-y-4">
              <FormField label="Nome" id="vehicle-name">
                <input
                  id="vehicle-name"
                  required
                  maxLength={60}
                  value={vehicleForm.name}
                  onChange={(event) =>
                    setVehicleForm((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="Ex: HR 01"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Tipo" id="vehicle-type">
                <select
                  id="vehicle-type"
                  value={vehicleForm.vehicle_type}
                  onChange={(event) =>
                    setVehicleForm((current) => ({
                      ...current,
                      vehicle_type: event.target.value,
                    }))
                  }
                  className={inputClass}
                >
                  {vehicleTypes.map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
              </FormField>
              <FormField label="Placa" id="vehicle-plate">
                <input
                  id="vehicle-plate"
                  required
                  maxLength={8}
                  value={vehicleForm.plate}
                  onChange={(event) =>
                    setVehicleForm((current) => ({
                      ...current,
                      plate: event.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="ABC1D23"
                  className={inputClass}
                />
                <p className="mt-2 text-base text-muted">
                  Rodízio em São Paulo: <span className="font-semibold text-foreground">{rotationDay(vehicleForm.plate)}</span>
                </p>
              </FormField>
              <FormField label="Peso Máximo (kg)" id="vehicle-weight">
                <input
                  id="vehicle-weight"
                  type="number"
                  min="1"
                  step="0.1"
                  required
                  value={vehicleForm.max_weight_kg}
                  onChange={(event) =>
                    setVehicleForm((current) => ({
                      ...current,
                      max_weight_kg: event.target.value,
                    }))
                  }
                  placeholder="Ex: 1500"
                  className={inputClass}
                />
              </FormField>
              <div className="flex flex-wrap gap-3 pt-1">
                <button type="submit" disabled={savingVehicle} className="action-pill">
                  {savingVehicle ? (
                    <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="size-5" aria-hidden="true" />
                  )}
                  {savingVehicle ? 'Salvando...' : vehicleForm.id ? 'Salvar alterações' : 'Cadastrar caminhão'}
                </button>
                {vehicleForm.id && (
                  <button
                    type="button"
                    onClick={() => setVehicleForm(emptyVehicleForm)}
                    className="secondary-pill"
                  >
                    Cancelar edição
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="rounded-3xl border border-border bg-surface p-5 sm:p-7">
            <h2 className="text-xl font-semibold">Caminhões cadastrados</h2>
            {vehicles.length ? (
              <ul className="mt-4 space-y-3">
                {vehicles.map((vehicle) => (
                  <li
                    key={vehicle.id}
                    className="flex flex-col gap-4 rounded-2xl border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {vehicle.name} <span className="font-normal text-muted">· {vehicle.vehicle_type}</span>
                      </p>
                      <p className="mt-1 text-base text-muted">
                        Placa <span className="font-mono text-foreground">{vehicle.plate}</span>
                        {' · '}{rotationDay(vehicle.plate)}
                        {' · '}{Number(vehicle.max_weight_kg).toLocaleString('pt-BR')} kg
                      </p>
                      <span className={`mt-2 inline-flex rounded-full px-3 py-1 text-sm font-semibold ${
                        vehicle.active ? 'bg-success/15 text-green-300' : 'bg-border text-muted'
                      }`}>
                        {vehicle.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => editVehicle(vehicle)}
                        className="secondary-pill"
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleVehicle(vehicle)}
                        className={vehicle.active ? 'secondary-pill' : 'action-pill'}
                      >
                        {vehicle.active ? 'Desativar' : 'Ativar'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 rounded-2xl border border-border bg-background p-5 text-base text-muted">
                Nenhum caminhão cadastrado. Use o formulário para adicionar o primeiro.
              </p>
            )}
          </section>
        </div>
      ) : (
        <div role="tabpanel" className="space-y-6">
          <section className="rounded-3xl border border-border bg-surface p-5 sm:p-7">
            <h2 className="text-xl font-semibold">Motoristas</h2>
            {drivers.length ? (
              <ul className="mt-4 grid gap-3 lg:grid-cols-2">
                {drivers.map((driver) => (
                  <li key={driver.id} className="rounded-2xl border border-border bg-background p-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-semibold">{driver.full_name || 'Nome não informado'}</p>
                        {driver.username && <p className="mt-1 text-base text-muted">@{driver.username}</p>}
                      </div>
                      <button
                        type="button"
                        aria-pressed={driver.is_available_today}
                        disabled={updatingDriverId === driver.id}
                        onClick={() =>
                          updateDriver(driver, {
                            is_available_today: !driver.is_available_today,
                          })
                        }
                        className={driver.is_available_today ? 'action-pill w-full sm:w-auto' : 'secondary-pill w-full sm:w-auto'}
                      >
                        {updatingDriverId === driver.id && (
                          <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                        )}
                        Disponível hoje: {driver.is_available_today ? 'Sim' : 'Não'}
                      </button>
                    </div>
                    <label
                      htmlFor={`driver-vehicle-${driver.id}`}
                      className="mb-2 mt-4 block text-base font-semibold"
                    >
                      Caminhão de hoje
                    </label>
                    <select
                      id={`driver-vehicle-${driver.id}`}
                      value={driver.default_vehicle_id ?? ''}
                      disabled={updatingDriverId === driver.id}
                      onChange={(event) =>
                        updateDriver(driver, {
                          default_vehicle_id: event.target.value || null,
                        })
                      }
                      className={inputClass}
                    >
                      <option value="">Sem caminhão definido</option>
                      {vehicles.map((vehicle) => (
                        <option key={vehicle.id} value={vehicle.id} disabled={!vehicle.active}>
                          {vehicle.name} · {vehicle.plate}{vehicle.active ? '' : ' (inativo)'}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 rounded-2xl border border-border bg-background p-5 text-base text-muted">
                Ainda não há motoristas cadastrados.
              </p>
            )}
          </section>

          <section className="max-w-2xl rounded-3xl border border-border bg-surface p-5 sm:p-7">
            <h2 className="text-xl font-semibold">Adicionar motorista</h2>
            <p className="mt-2 text-base leading-7 text-muted">
              A conta será criada com o usuário informado e poderá entrar usando esse usuário e senha.
            </p>
            <form onSubmit={createDriver} className="mt-5 space-y-4">
              <FormField label="Nome completo" id="driver-name">
                <input
                  id="driver-name"
                  required
                  maxLength={120}
                  autoComplete="name"
                  value={driverForm.name}
                  onChange={(event) =>
                    setDriverForm((current) => ({ ...current, name: event.target.value }))
                  }
                  className={inputClass}
                />
              </FormField>
              <FormField label="Usuário" id="driver-username">
                <input
                  id="driver-username"
                  required
                  minLength={3}
                  maxLength={32}
                  autoComplete="username"
                  value={driverForm.username}
                  onChange={(event) =>
                    setDriverForm((current) => ({
                      ...current,
                      username: event.target.value.toLowerCase(),
                    }))
                  }
                  placeholder="ex: maria.silva"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Senha inicial" id="driver-password">
                <input
                  id="driver-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={driverForm.password}
                  onChange={(event) =>
                    setDriverForm((current) => ({ ...current, password: event.target.value }))
                  }
                  className={inputClass}
                />
              </FormField>
              <button type="submit" disabled={creatingDriver} className="action-pill w-full sm:w-auto">
                {creatingDriver ? (
                  <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                ) : (
                  <UserPlus className="size-5" aria-hidden="true" />
                )}
                {creatingDriver ? 'Criando conta...' : 'Criar motorista'}
              </button>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}

const inputClass =
  'min-h-14 w-full rounded-2xl border border-border bg-background px-4 text-base text-foreground focus:border-lime sm:min-h-12'

function FormField({
  label,
  id,
  children,
}: {
  label: string
  id: string
  children: React.ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-base font-semibold">
        {label}
      </label>
      {children}
    </div>
  )
}
