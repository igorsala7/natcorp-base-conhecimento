---
version: 1
slug: "src-app"
primary_target: "src/app"
related_targets: []
---

# Admin e portal: identidade Natcorp v2 (APEX vigente)

Escopo: admin autenticado (/admin) e portal público (/docs). Modo: Operate (admin) e Read (portal).
Fora do escopo: /gestao (abre dentro do APEX do cliente; "não muda", PRODUCT.md) e o widget (cores próprias por chave).
Decisões do dono (16/10/2026): identidade do natcorp-landing e do APEX v2 aplicada a ESTE projeto; Inter em tudo ("ss04" + tnum); admin e portal; modo escuro removido.
Fonte da identidade: natcorp-landing/brand/apex/app/*.src.css, login/Natcorp_Login.src.css, MANUAL-APEX.md (v2). A máscara v1 (Natcorp_Style_Modern.css: cabeçalho branco, pílulas, gradiente no botão, cabeçalho de tabela em caixa alta) foi descartada pelo cliente e é anti-referência.

## Direction contract

THESIS: o admin passa a ser o mesmo produto que o cliente opera no APEX: cromo escuro de marca, conteúdo claro, fio rosa marcando cada bloco. Recusa o "SaaS neutro cinza com primária roxa" que o projeto tinha.

OWN-WORLD: menu lateral e barra superior em Azul #2C1A63 → Roxo #511C76 com brilho rosa radial; ícones do menu em Realce #E4A9C4, item ativo em vidro rgba(255,255,255,.14); símbolo Natcorp branco. Conteúdo sobre Tela #FCFBFE; cartões brancos raio 16, borda Névoa #E9E5F1, sombra soft; fio Rosa #C95788 2px sob cabeçalho de bloco e de tabela, 3px sob título de modal. Texto Tinta #1B1238 / Grafite #4A4460. Títulos 800 a -0.02em. Primário Roxo sólido, hover Azul, raio 8; gradiente só em fundo e no símbolo.

STORY: quem vem do APEX reconhece o produto na hora; quem só usa o admin lê a mesma hierarquia (bloco, título, fio) em toda tela.

FIRST VIEWPORT: à esquerda, a coluna escura com o logo branco no topo e os nove itens com ícones rosa-claro; no alto, a barra escura com trilha, busca em vidro e conta; no centro, título 22-24px/800 e cartões brancos com fio rosa.

FORM: identidade fixada pelo dono (marca existente, sem rodada de conceito); seed: n/a (direção fixada pelo brief).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
