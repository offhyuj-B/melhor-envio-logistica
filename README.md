# 🚚 Melhor Envio — Sistema de Gestão Logística e Roteirização

![Next.js](https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)
![TomTom](https://img.shields.io/badge/TomTom_API-DF1B12?style=for-the-badge&logo=tomtom&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)

Sistema web desenvolvido para uma empresa de transporte com foco em **gestão de entregas, frota, roteirização inteligente e estatísticas operacionais**. A aplicação centraliza o acompanhamento logístico em um único painel, reduzindo retrabalho manual e facilitando a tomada de decisão.

---

## 📌 Problema e Solução
Operações de transporte frequentemente enfrentam dificuldades para organizar rotas, acompanhar a frota e consolidar dados de entregas em planilhas ou ferramentas desconectadas.

Este sistema resolve esse cenário oferecendo:
- **Painel centralizado** para gestão de frota e entregas.
- **Roteirização integrada** com geolocalização e cálculo de trajetos via API da TomTom.
- **Aba de estatísticas e gráficos** para acompanhamento de desempenho operacional.
- **Persistência em nuvem e banco relacional** estruturado com Supabase (PostgreSQL / PLpgSQL).

---

## ✨ Funcionalidades Principais
- [x] **Gestão de Frota e Entregas:** Controle e organização das remessas e veículos da operação.
- [x] **Roteirização Inteligente:** Integração com a API da TomTom a partir de ponto de origem configurável (`ROUTE_ORIGIN_LAT` / `ROUTE_ORIGIN_LNG`).
- [x] **Dashboard de Estatísticas:** Visualização de métricas e gráficos de desempenho das entregas.
- [x] **Arquitetura Documentada:** Decisões técnicas e padrões visuais registrados em [`ARCHITECTURE.md`](./ARCHITECTURE.md) e [`DESIGN.md`](./DESIGN.md).

---

## 🛠️ Tecnologias Utilizadas
- **Frontend & Framework:** Next.js (App Router), React, TypeScript e Tailwind CSS / PostCSS
- **Banco de Dados & Backend:** Supabase (PostgreSQL e funções PL/pgSQL)
- **Mapas & Roteirização:** TomTom API
- **Qualidade de Código:** ESLint e TypeScript estrito

---

## 📂 Estrutura do Projeto

```text
├── notas-teste/         # Arquivos de apoio e testes locais
├── src/                 # Código-fonte da aplicação (páginas, componentes e serviços)
├── supabase/            # Estrutura e scripts do banco de dados
├── ARCHITECTURE.md      # Documentação da arquitetura do sistema
├── DESIGN.md            # Diretrizes de interface e design
└── .env.example         # Modelo de variáveis de ambiente
```

---

## 🚀 Como rodar localmente

```bash
# 1. Clone o repositório
git clone [https://github.com/offhyuj-B/melhor-envio-logistica.git](https://github.com/offhyuj-B/melhor-envio-logistica.git)

# 2. Acesse a pasta do projeto
cd melhor-envio-logistica

# 3. Instale as dependências
npm install

# 4. Configure as variáveis de ambiente
# Copie o arquivo .env.example para .env.local e preencha suas chaves
cp .env.example .env.local

# 5. Inicie o servidor de desenvolvimento
npm run dev
```

Acesse `http://localhost:3000` no navegador.

---

## 🔐 Variáveis de Ambiente (`.env.local`)

Baseado no arquivo `.env.example`, configure as seguintes variáveis:

```env
NEXT_PUBLIC_SUPABASE_URL=sua_url_do_supabase
NEXT_PUBLIC_SUPABASE_ANON_KEY=sua_chave_anon_do_supabase
SUPABASE_SERVICE_ROLE_KEY=sua_service_role_key
TOMTOM_API_KEY=sua_chave_api_tomtom
NEXT_PUBLIC_TOMTOM_API_KEY=sua_chave_publica_tomtom
ROUTE_ORIGIN_LAT=-23.550520
ROUTE_ORIGIN_LNG=-46.633308
```

---

## 👤 Autor

Desenvolvido por **Danilo Brambilla**
- GitHub: [@offhyuj-B](https://github.com/offhyuj-B)
- Contato: `offhyuj@gmail.com`
