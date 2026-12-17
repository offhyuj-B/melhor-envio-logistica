'use client'

import { LogIn } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { createClient } from '@/lib/supabase/client'

export default function LoginPage() {
  const router = useRouter()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage(null)
    setIsSubmitting(true)

    try {
      const supabase = createClient()
      const normalizedUsername = username.trim().toLowerCase()
      const email = normalizedUsername.includes('@')
        ? normalizedUsername
        : `${normalizedUsername}@melhorenvio.local`
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) {
        if (error.message === 'Invalid login credentials') {
          setErrorMessage('Usuário ou senha incorretos')
        } else if (error.message === 'Email not confirmed') {
          setErrorMessage('Conta ainda não confirmada')
        } else {
          setErrorMessage(error.message)
        }
        return
      }

      if (!data.user) {
        setErrorMessage('Não foi possível confirmar o usuário autenticado.')
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .maybeSingle()

      if (profileError || !profile) {
        setErrorMessage('Não foi possível carregar seu perfil. Peça ajuda ao administrador.')
        return
      }

      router.refresh()
      window.location.href = profile.role === 'admin' ? '/admin' : '/motorista'
    } catch {
      setErrorMessage('Não foi possível entrar agora. Verifique sua conexão e tente novamente.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-10 text-foreground">
      <section className="w-full max-w-lg rounded-3xl border border-border bg-surface p-7 shadow-2xl shadow-black/20 sm:p-10">
        <div className="mb-8">
          <div className="mb-6 flex size-14 items-center justify-center rounded-2xl bg-lime text-2xl font-extrabold text-background">
            M
          </div>
          <p className="text-base font-semibold text-lime">MELHOR ENVIO</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Acesse sua conta
          </h1>
          <p className="mt-3 text-base leading-7 text-muted">
            Entre com seu usuário e senha para ver suas entregas.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="username" className="mb-2 block text-base font-semibold">
              Usuário
            </label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="min-h-14 w-full rounded-2xl border border-border bg-background px-4 text-base text-foreground placeholder:text-muted focus:border-lime sm:min-h-12"
              placeholder="ex: joao.silva"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-2 block text-base font-semibold">
              Senha
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="min-h-14 w-full rounded-2xl border border-border bg-background px-4 text-base text-foreground placeholder:text-muted focus:border-lime sm:min-h-12"
              placeholder="Digite sua senha"
            />
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-2xl border border-error/40 bg-error/10 px-4 py-3 text-base text-red-200"
            >
              {errorMessage}
            </p>
          )}

          <button type="submit" disabled={isSubmitting} className="action-pill w-full">
            <LogIn className="size-5" aria-hidden="true" />
            {isSubmitting ? 'Entrando...' : 'Entrar no Sistema'}
          </button>
        </form>

        <p className="mt-7 text-center text-base leading-7 text-muted">
          Precisa de ajuda? Fale com a pessoa responsável pela sua conta.
        </p>
      </section>
    </main>
  )
}
