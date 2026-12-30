# Agent Town — Rastreio de Expansão (Trace de Planejamento)

Data: 2026-12-18
Status: planejamento aprovado para implementação fase a fase.

## 1. Objetivo

Traçar, da fundação à fronteira, a expansão do Agent Town:

1. **Integração frontend ⇄ OpenClaw** (o único sistema de agentes de fato integrado)
2. **Componentização de salas** (a Sala do Administrador é a primeira)
3. **Mercado (marketplace) + moeda Niquel (plural: Niqueis)**
4. **Nivelamento de CEO + ganhos de moeda**
5. **Reuniões com webcam** (estudo feito sobre o SkyOffice — fase final, apenas mapeada)

Regra de negócio central: o OpenClaw nunca é alterado. O Agent Town **interpreta** o
OpenClaw (leitura de `~/.openclaw/towns/<slug>/openclaw.json` e `agents/<id>/`),
somando a isso as regras do próprio frontend e as mecânicas de RPG já deliberadas.

## 2. Estado atual do código (constatado em 18/12/2026)

| Item | Estado |
|---|---|
| `lib/openclawPaths.ts` | Resolve config e diretório de agentes por Town (`towns/<slug>/` com fallback global). Funcional. |
| `app/api/agents/discover/route.ts` | Lê `openclaw.json` (lista de agentes, models, defaults), varre `agents/<id>`, lê `IDENTITY.md` (nome/emoji/avatar) e `SOUL.md` (resumo + completo). Funcional. |
| `crew_profiles` (SQLite) | Coluna `agentId` + `tier` (`main`/`worker`/`agent`) + `personality` + `modelPreference` + `skills` — é a âncora da representação de agentes no jogo. Já existe. |
| `SeatState.provenance` (frontend) | Campo criado nesta sessão (`frontend`/`openclaw`/`other`), propagado pelo gateway handler e armazenado pelo reducer. |
| `AdminRoom.tsx` | Criado, mas **não está montado em nenhuma tela** — só existe como componente solto. |
| Rotas `app/api/admin/rooms` e `companies` | **Quebradas**: consultam tabelas `rooms` e `companies` que **não existem** em `lib/db/schema.ts` (o schema só tem users, sessions, towns, crew_profiles, task_history, avatars, chat_messages). Qualquer chamada dá erro 500. |
| `App/api/admin/route.ts` (governança) | Funcional após correção dos joins (accounts/memberships). |
| Multiplayer | Não existe. O Agent Town é single-player + gateway OpenClaw; o SkyOffice usa Colyseus — **não vamos adotar Colyseus** na fase de webcam (ver §6). |

## 3. Decisões já tomadas (não reabrir)

- **Orquestradores = Workers.** Os 4 agentes criados diretamente no OpenClaw são
  orquestradores; no Agent Town aparecem como **Workers** (assentos tipo `worker`),
  não como Agentes independentes.
- **Agentes = subagentes de segundo plano.** São usados em tarefas de fundo; o ciclo
  de vida termina quando a tarefa conclui. Podem carregar **documentos de treinamento**
  (personalidade, foco, padrões de resposta — ex.: como responder a cliente no WhatsApp).
- **Nome do Team Management = apelido/nick** (economia de espaço no frontend). O nome
  real, para tratamento direto, é o do OpenClaw (`IDENTITY.md`/`agents.list`).
- **Sala do Administrador:** só o admin do sistema alcança; botões dedicados para
  entrar e para voltar ao mundo do jogo. É onde os 4 orquestradores aparecem.
- **Moeda: Niquel** (singular), **Niqueis** (plural). Usada em jogo e em marketplace.
- **Venda, chamadas de vídeo e edição de escritório não são a mesma coisa que a fase
  de governança** — entram aqui como fases próprias, no fim.
- **SkyOffice/PixelOffice não serão integrados** — servem apenas de estudo de referência;
  reconstruímos as mecânicas adaptadas às nossas necessidades.

## 4. Modelo de dados-alvo (fase 1)

Tabelas novas (migração incremental, `user_version` 1 → 2, idempotente, append-only
para auditoria mantida):

```
companies(id, accountId, slug, name, description, createdAt)
rooms(id, companyId, name, type CHECK IN ('office','meeting','conference','consultation','workspace'),
      capacity, x, y, width, height,
      capabilities TEXT,                 -- JSON: ['browser','terminal','desk','meeting','ceo','funcionario','subagent','worker']
      orchestratorAgentId TEXT,          -- orquestrador da sala (padrão OpenClaw: o agente representa a sala)
      videoCallEnabled INTEGER DEFAULT 0,
      createdAt)
agent_registry(id, townId, agentId, source CHECK IN ('openclaw','frontend'),
      displayName, role TEXT CHECK IN ('orchestrator','subagent'),
      trainingDocs TEXT,                 -- JSON: caminhos/resumos dos docs de treinamento
      createdAt)                          -- separa corretamente o que veio do OpenClaw vs. criado no frontend
wallets(userId, balanceNiqueis INTEGER NOT NULL DEFAULT 0, updatedAt)
ceo_progress(userId, townId, level, xp, updatedAt)
```

- `towns` (existente) passa a ter 1:N com `companies` via `accountId` (governança).
- A Sala do Administrador é uma **room especial** (`type='office'`, visível apenas para
  `role='admin'`) onde os 4 orquestradores têm assentos fixos.
- `agent_registry.source` é o marcador definitivo de origem; `SeatState.provenance`
  (frontend) espelha esse valor.

## 5. Fases de implementação

### Fase 1 — Fundação de dados + Sala do Administrador (a mais urgente)
- [ ] Migração v2: tabelas `companies`, `rooms`, `agent_registry`, `wallets`, `ceo_progress`
      (+ seed da Sala do Administrador por conta).
- [ ] Corrigir `app/api/admin/rooms` e `companies` (passarão a funcionar com as tabelas).
- [ ] Registrar os 4 orquestradores no `agent_registry` com `source='openclaw'` e
      `role='orchestrator'` (descoberta via `/api/agents/discover`).
- [ ] Montar `AdminRoom` numa tela dedicada (botão só visível para admin):
      entrar → sala do admin com os 4 orquestradores assentados; botão voltar → mundo.
- **Gates:** typecheck, testes da migração (estilo `governance-migration.test.ts`),
      smoke no browser logado como admin.

### Fase 2 — Orquestradores como workers da Sala do Administrador
- [ ] Assentos fixos dos 4 orquestradores na sala admin (`crew_profiles` com
      `tier='worker'`, `agentId` do OpenClaw).
- [ ] Painel de detalhe do orquestrador: nome real do OpenClaw, `SOUL.md`, sessões
      ativas (via gateway), nick do Team Management editável.
- [ ] `AgentInspectorPanel` mostra o nome do OpenClaw + badge de origem.
- **Gates:** typecheck, teste do discover, verificação visual com a aplicação rodando.

### Fase 3 — Subagentes de segundo plano + documentos de treinamento
- [ ] Criar subagente no frontend → grava no `agent_registry` com `source='frontend'`,
      `role='subagent'`; o ciclo de vida termina com a tarefa.
- [ ] Anexar documentos de treinamento ao subagente (`trainingDocs`): personalidade,
      foco, padrões de resposta (ex.: atendimento WhatsApp).
- [ ] Representação no OpenClaw: o subagente nasce como `subagent` sob o orquestrador
      da sala (padrão OpenClaw: o agente representa a sala aberta e controla seus
      subagentes/workers).
- **Gates:** teste do ciclo de vida (task finaliza → subagente some da cena), typecheck.

### Fase 4 — Salas comuns + componentização de room
- [ ] Componente `RoomShell` (layout de mesa/cadeiras/capacidade extensível) reutilizado
      por todas as salas: cada company pode ter várias salas; cada sala é um
      departamento/nicho/objetivo do usuário.
- [ ] Sala por orquestrador: ao abrir uma sala, o orquestrador dela fica assente.
- **Gates:** criar 2 salas diferentes (ex.: atendimento e dev) com 1 orquestrador cada.

### Fase 5 — Marketplace + Niqueis
- [ ] `wallets`: ganho por tarefa concluída (recompensa Niquel).
- [ ] Marketplace de agentes/workers (comprar/locar perfil; custo em Niqueis).
- [ ] Nivelamento do CEO (`ceo_progress`): xp por tarefa → nível desbloqueia salas e
      capacidades.
- **Gates:** transações de moeda atômicas (data-integrity), teste de nível.

### Fase 6 — Reuniões (webcam é a última peça)
Estudo do SkyOffice (Phaser 3 + Colyseus + PeerJS):

| Mecânica do SkyOffice | Adaptação no Agent Town |
|---|---|
| Botão "Connect Webcam" (`getUserMedia`) | Botão na mesa de reunião: **CEO (humano)** conecta webcam/áudio. Os 4 orquestradores **não têm webcam** — eles respondem por chat. |
| Grade de vídeo P2P (PeerJS) | Fase final: grid de vídeo **entre humanos** (admin + convidados). Orquestradores aparecem como retrato + fala por texto. |
| Sinalização via Colyseus | Sem Colyseus: usamos o gateway/existente via WebSocket local; sinalização de reunião via API do próprio Agent Town. |
| Sentar em Computer (share de tela) | `videoCallEnabled` na room + botão "compartilhar tela" para o CEO. |

Sequência deliberada: (a) sala de reunião com mesa e assentos → (b) reunião por chat
com os orquestradores (funciona sem webcam) → (c) share de tela → (d) grade de webcam P2P
entre humanos (a última).

## 6. Riscos / pendências abertas

- **Tabelas ausentes** (`rooms`/`companies`) já estão quebrando rotas hoje — a Fase 1
  resolve; nada deve ser construído por cima disso.
- A migração v2 precisa ser testada no padrão `governance-migration.test.ts`
  (idempotência + rollback).
- O `AdminRoom.tsx` atual usa `seats` do estado global; na Fase 1 ele deve ser
  alimentado pela room da sala admin (assentos fixos dos 4 orquestradores).
- Definir (quando chegar a Fase 5): tabela de recompensas em Niqueis por tipo de tarefa.

## 7. Fora de escopo

- Alterações no OpenClaw.
- Integração de SkyOffice/PixelOffice como dependência.
- Vendas de planos (governança já existe à parte).
- Multiplayer entre humanos em tempo real (só a grade de webcam, Fase 6d).
