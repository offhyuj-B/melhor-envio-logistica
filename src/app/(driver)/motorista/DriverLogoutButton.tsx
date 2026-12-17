'use client'

import { LogOut } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export function DriverLogoutButton() {
  const router = useRouter()
  const [signingOut, setSigningOut] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function signOut() {
    setSigningOut(true)
    setErrorMessage(null)
    try {
      const { error } = await createClient().auth.signOut()
      if (error) {
        setErrorMessage(`Não foi possível sair: ${error.message}`)
        setSigningOut(false)
        return
      }

      router.replace('/login')
      router.refresh()
    } catch {
      setErrorMessage('Não foi possível sair agora. Tente novamente.')
      setSigningOut(false)
    }
  }

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={signOut}
        disabled={signingOut}
        className="secondary-pill min-h-12"
      >
        <LogOut className="size-5" aria-hidden="true" />
        {signingOut ? 'Saindo...' : 'Sair'}
      </button>
      {errorMessage && (
        <p role="alert" className="absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl border border-error/40 bg-error/10 px-4 py-3 text-base text-red-200">
          {errorMessage}
        </p>
      )}
    </div>
  )
}
