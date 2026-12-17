# Arquitetura

## Stack

- **Next.js App Router**, **TypeScript** e **Tailwind CSS** para a aplicacao web responsiva e instalavel como PWA.
- **Supabase** (`@supabase/supabase-js` e `@supabase/ssr`) para autenticacao, banco de dados e atualizacoes em tempo real.
- **fast-xml-parser** para interpretar XMLs de NF-e enviados para roteirizacao.
- **lucide-react** para os icones da interface.
- **@dnd-kit/core** e **@dnd-kit/sortable** para reordenar manualmente as entregas.
- **TomTom Geocoding API** para geocodificacao, isolada em `src/lib/maps.ts` para facilitar a troca de provedor; **Google Maps Platform** pode ser usada para mapas e calculo de rotas.

## Identidade visual

O design system obrigatorio, incluindo paleta, tipografia, acessibilidade e padroes de componentes, esta documentado em [DESIGN.md](./DESIGN.md). Todas as paginas atuais e futuras devem seguir essas regras e reutilizar os tokens de `src/app/globals.css`.

## Perfis de acesso

- **admin**: gerencia a operacao, importa XMLs de NF-e, revisa os dados extraidos, organiza rotas e entregas e acompanha o andamento das entregas.
- **driver**: acessa as rotas e entregas atribuidas, consulta os enderecos e atualiza o status das entregas.

As permissoes devem ser verificadas no servidor e reforcadas com politicas de Row Level Security (RLS) no Supabase. O middleware desta base atualiza a sessao; ele nao substitui a autorizacao por perfil.

## Estrutura de pastas

```text
src/
  app/
    (admin)/       # Paginas e layouts da operacao administrativa
    (driver)/      # Paginas e layouts do motorista
    api/           # Route Handlers para integracoes e operacoes do servidor
  lib/
    supabase/
      client.ts    # Cliente Supabase para o navegador
      server.ts    # Cliente Supabase para Server Components e handlers
      middleware.ts # Cliente e atualizacao da sessao no middleware
  middleware.ts    # Entrada do middleware do Next.js
```

Os grupos `(admin)` e `(driver)` organizam rotas por perfil sem adicionar esses nomes a URL. Endpoints HTTP ficam em `src/app/api`, usando Route Handlers do App Router.
