import Link from 'next/link'

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-12 text-foreground">
      <section className="w-full max-w-xl rounded-3xl border border-border bg-surface p-7 sm:p-10">
        <p className="font-mono text-5xl font-bold text-lime">404</p>
        <h1 className="mt-4 text-3xl font-bold">Esta página não foi encontrada</h1>
        <p className="mt-3 text-base leading-7 text-muted">
          Confira o endereço ou volte ao início para continuar.
        </p>
        <Link href="/" className="action-pill mt-7">
          Voltar ao início
        </Link>
      </section>
    </main>
  )
}
