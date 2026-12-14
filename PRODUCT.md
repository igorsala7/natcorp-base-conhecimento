# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Equipe interna da Natcorp no admin** (`/admin`): Owner (100), Admin técnico (80), Gestor de conteúdo (60), Editor (40), Revisor (20), Leitor (10). Permissão resolvida por RBAC em tabela (`has_permission`), nunca por papel no código.
- **Na área de IA, dois perfis convivem** (decisão do dono, 16/10/2026): quem CONFIGURA (equipe técnica: provedores, modelos, preços, prompts, limites) e quem só ACOMPANHA GASTOS (financeiro, gestão). A tela abre no resumo; a configuração fica um passo adiante.
- **Usuários com pouca instrução escolar** precisam conseguir usar a área de IA sozinhos. Linguagem do dia a dia em primeiro lugar, o termo técnico pequeno ao lado ("texto processado · tokens"), com explicação de uma frase a um toque.
- **Usuários finais dos clientes** leem o portal público (`/docs`), conversam com o widget e abrem a área de gestão de créditos dentro do APEX do cliente.

## Product Purpose

Plataforma de base de conhecimento da Natcorp: gerencia a documentação do ERP, publica um portal público pesquisável, entrega versões por cliente (overlay sobre o global) e oferece um assistente de IA que responde com a documentação E chamando APIs reais do ERP (~88 ferramentas). Objetivo dominante: **assertividade acima de tudo**: ferramenta certa, fonte certa, dado certo. Velocidade e custo vêm depois.

## Operating Context

- O admin é usado por quem opera vários clientes ao mesmo tempo; o menu separa escopo `geral`, `espaco` (uma documentação, obedece ao seletor) e `plataforma` (a instalação inteira).
- A IA é configurada por **finalidade** (chat, chat com ferramentas, análise de relatório, reescrita de busca, embedding, OCR, importação, editor, transcrição), com modelo de **contingência sem crédito** do cliente e modelo de **reserva** quando o provedor falha.
- Provedores ativos: Maritaca, Google (Gemini), OpenAI, Anthropic. Os provedores cobram em dólar; a cotação USD→BRL do dia existe (`src/lib/gestao/cotacao.ts`) e, sem cotação, a tela mostra só o dólar, nunca um número inventado.
- Cobrança: só o que entra pelo **widget** é cobrável; portal público, admin e jobs de sistema aparecem separados e fora de qualquer total. Cliente compra créditos (1 crédito = 10 mil tokens, ciclo mensal).

## Capabilities and Constraints

- Stack: Next.js App Router + TypeScript strict, Tailwind + tokens em CSS variables, Supabase (Postgres + RLS em todas as tabelas), Vercel AI SDK. Mutações por Server Actions validadas com Zod.
- Nenhuma alteração de schema fora de migration; RLS sempre ligado; `service_role` só no servidor.
- Segredo (chave de API) só o Owner grava; nunca é exibido de volta.
- Toda ação sensível grava em `audit_log` com antes/depois.
- **A página de gestão de créditos que abre no APEX do cliente não muda** (decisão do dono, 16/10/2026), e **um cliente nunca vê dados de outro**.
- Preços de modelo têm vigência (`ai_model_prices.vigente_desde`): editar ou excluir um preço recalcula o custo de períodos passados.

## Brand Commitments

- Paleta Natcorp: Roxo principal `#511C76`, Rosa secundária `#C95788` (nunca em texto de corpo sobre branco), Azul de contraste `#2C1A63`; escalas 50→950 e tokens semânticos, nenhum componente referencia hex direto.
- Identidade do APEX v2 que o cliente opera (decisão do dono, 16/10/2026): cromo escuro Azul `#2C1A63` → Roxo com brilho rosa, conteúdo claro sobre a Tela `#FCFBFE`, fio Rosa sob cabeçalho de bloco e de tabela, Inter com "ss04". Fonte: `natcorp-landing/brand/apex` (v2; a máscara v1 foi descartada pelo cliente).
- Sem modo escuro (decisão do dono, 16/10/2026).
- `/gestao` (embutida no APEX) mantém as CORES anteriores (`.tokens-legado`); botões (40px) e rótulos de campo (14px, sem caixa alta) seguem a identidade v2, aceito pelo dono em 17/10/2026.
- Português do Brasil; texto sem travessão.

## Evidence on Hand

- Dados reais de consumo desde jul/2026 (`ai_usage`), preços conferidos na fonte (`ai_model_prices`, `fonte`, `confirmado`), planos por cliente (`ai_cliente_plano`).
- Nenhum depoimento, cliente ou métrica de marketing deve ser inventado.

## Product Principles

1. Assertividade acima de tudo: o número certo, a fonte certa; nulo não é zero.
2. Agrupar por assunto, não por ferramenta: o que é do mesmo tema fica junto.
3. Menor esforço para o resultado: menos cliques, fluxos óbvios, do iniciante ao avançado.
4. Nunca esconder custo nem inventar valor: o que não se cobra ainda aparece, separado.
5. Medir antes de mudar o que é medido.

## Accessibility & Inclusion

- Contraste AA, foco sempre visível, navegação completa por teclado, `aria` correto, `prefers-reduced-motion` respeitado.
- Linguagem simples para baixa escolaridade: frases curtas, títulos em forma de pergunta, números formatados em pt-BR, termos técnicos explicados.
