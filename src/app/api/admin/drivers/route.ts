import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/supabase/require-admin'

type NewDriverBody = {
  name: string
  username: string
  password: string
}

function isNewDriverBody(value: unknown): value is NewDriverBody {
  if (typeof value !== 'object' || value === null) return false
  const body = value as Record<string, unknown>
  return (
    typeof body.name === 'string' &&
    typeof body.username === 'string' &&
    typeof body.password === 'string'
  )
}

export async function POST(request: NextRequest) {
  const authorization = await requireAdmin()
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

  if (!isNewDriverBody(body)) {
    return NextResponse.json(
      { error: 'Informe nome, usuário e senha.' },
      { status: 400 },
    )
  }

  const name = body.name.trim()
  const username = body.username.trim().toLowerCase()
  if (!name || name.length > 120) {
    return NextResponse.json({ error: 'Informe um nome válido.' }, { status: 400 })
  }
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return NextResponse.json(
      { error: 'O usuário deve ter de 3 a 32 caracteres: letras, números, ponto, hífen ou sublinhado.' },
      { status: 400 },
    )
  }
  if (body.password.length < 8 || body.password.length > 72) {
    return NextResponse.json(
      { error: 'A senha deve ter entre 8 e 72 caracteres.' },
      { status: 400 },
    )
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      { error: 'Configure SUPABASE_SERVICE_ROLE_KEY no servidor para criar motoristas.' },
      { status: 503 },
    )
  }

  const adminClient = createSupabaseClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await adminClient.auth.admin.createUser({
    email: `${username}@melhorenvio.local`,
    password: body.password,
    email_confirm: true,
    user_metadata: { full_name: name },
  })

  if (error) {
    return NextResponse.json(
      {
        error:
          error.code === 'email_exists'
            ? 'Esse usuário já está cadastrado.'
            : `Não foi possível criar a conta: ${error.message}`,
      },
      { status: error.code === 'email_exists' ? 409 : 500 },
    )
  }
  if (!data.user) {
    return NextResponse.json(
      { error: 'O Supabase não confirmou a criação da conta.' },
      { status: 500 },
    )
  }

  return NextResponse.json({ id: data.user.id }, { status: 201 })
}
