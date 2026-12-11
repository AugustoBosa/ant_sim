# ant_sim

Simulação de formigas (colônia, feromônios, forrageamento). Stack: app web com a simulação em Rust compilado para WASM; foco em comportamento rico, não em milhões de agentes.

## Comandos
- Testes: `cargo test --manifest-path sim/Cargo.toml` e `node --test tests-web/*.test.mjs`
- Build web: `wasm-pack build sim --target web --out-dir ../web/pkg`
- Rodar: `python -m http.server 8000 -d web` e abrir http://localhost:8000
- Deploy: push na `main` publica em https://augustobosa.github.io/ant_sim/ (repo público). `Docs/`, `.claude/` e `graphify-out/` ficam fora do git; `Docs/` tem repo privado próprio (`ant_sim-docs`).
- Toolchain: `stable-x86_64-pc-windows-msvc`. Se `cargo` não estiver no PATH, usar `%USERPROFILE%\.cargo\bin`.

## Fluxo de trabalho
- Início de sessão: invocar a skill `one-skill-to-rule-them-all`.
- Perguntas sobre o código: usar `graphify` primeiro (`graphify query "..."`) se existir `graphify-out/`.
- Código: seguir `karpathy-guidelines` + `ponytail` (mudanças pequenas, sem abstração especulativa).
- Responder em pt-BR.

## Grafo (graphify) sempre atualizado
Depois de criar/editar/remover arquivos de código ou docs, delegar ao subagente `graph-updater` (modelo haiku) antes de encerrar o turno. Não rodar a atualização no modelo principal.

## Regras
- Simulação deve ser determinística: toda aleatoriedade vem de um RNG com seed explícita.
- Verificar com um teste/execução real antes de dizer que está pronto.
- Ao mudar funcionalidade visível, atualizar `README.md` e `README.pt-br.md`.
