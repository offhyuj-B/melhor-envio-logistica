export default function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-12 text-foreground">
      <section className="w-full max-w-2xl rounded-3xl border border-border bg-surface p-7 sm:p-10">
        <p className="text-base font-semibold uppercase tracking-wide text-lime">
          Melhor Envio
        </p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
          Roteirização de entregas
        </h1>
        <p className="mt-4 max-w-xl text-base leading-7 text-muted">
          Organize suas entregas em um só lugar. Entre no sistema para começar.
        </p>
        <a href="/login" className="action-pill mt-7">
          Entrar no Sistema
        </a>
      </section>
    </main>
  )
}
