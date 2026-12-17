# Design System

Este documento define a identidade visual obrigatoria para todas as paginas novas e existentes. Priorize leitura imediata, alto contraste e controles faceis de usar por pessoas sem familiaridade com tecnologia.

## Cores

| Funcao | Token | Cor |
| --- | --- | --- |
| Fundo principal | `background` | `#0B0D0E` |
| Superficies, paineis e cards | `surface` | `#14171A` |
| Bordas sutis | `border` | `#262B30` |
| Texto principal | `foreground` | `#FFFFFF` |
| Texto secundario | `muted` | `#B8C0C8` |
| Card de destaque para leitura externa | `highlight` | `#FFFFFF` |
| Texto no card de destaque | `highlight-foreground` | `#0B0D0E` |
| Acao principal | `lime` | `#C8FF00` |
| Hover da acao principal | `lime-hover` | `#B5E800` |
| Sucesso | `success` | `#22C55E` |
| Alerta e rodizio | `warning` | `#F59E0B` |
| Erro de endereco | `error` | `#EF4444` |

O botao principal usa sempre fundo lima e texto escuro em negrito. Cards brancos sao reservados para informacoes que precisam ser lidas rapidamente, especialmente a proxima entrega do motorista sob luz forte.

## Formas e componentes

- Cards usam `rounded-2xl` ou `rounded-3xl`, superficies escuras e bordas discretas.
- Acoes principais e filtros usam formato pílula (`rounded-full`), com altura minima de `56px` em celulares e `48px` em telas maiores.
- Badges de etapa e ordem (`01`, `02`, `03`) usam a fonte monospace e tamanho destacado.
- Campos de formulario devem ter rotulos persistentes, alvos de toque grandes e foco visivel.
- Use apenas uma acao principal lima por card ou tela; as acoes secundarias devem ter contorno ou superficie neutra.

## Tipografia e acessibilidade

- Use **Plus Jakarta Sans** para textos e **JetBrains Mono** somente para numeros de NF, placas e ordens numeradas.
- Texto de leitura tem pelo menos `16px`, bom espacamento entre linhas e contraste forte.
- Escreva instrucoes em portugues simples; evite siglas e jargao tecnico sem explicacao.
- Todo botao com icone inclui um rotulo explicito em portugues; icones sozinhos nao comunicam a acao.
- Estados de foco, erro, sucesso e carregamento precisam ser identificaveis sem depender apenas de cor.
- Respeite movimento reduzido do sistema e mantenha operacao por teclado e leitor de tela.

## Tokens CSS e Tailwind

Os tokens globais estao definidos em `src/app/globals.css` e disponibilizados como cores Tailwind (`bg-background`, `bg-surface`, `text-foreground`, `text-muted`, `bg-lime`, `text-error`, entre outras). Novos componentes devem reutiliza-los em vez de introduzir cores locais.
