# Fase 5 — Marketplace + Niqueis (Design)

**Data:** 2026-12-30  
**Branch:** `feature/fase-5-marketplace`

## 1. Objetivo

Implementar a moeda do jogo (**Niquel** / **Niqueis**), carteira do usuário, ganho de moeda por tarefa concluída, nível de CEO (XP → nível) e um **marketplace** para comprar/locar perfis de agentes/workers.

Regra central de integridade: transações de moeda são atômicas (`BEGIN IMMEDIATE` + `COMMIT`/`ROLLBACK`).

## 2. Modelo de dados (já existem via expansion-migration v2)

- `wallets(userId, balanceNiqueis DEFAULT 0, updatedAt)`
- `ceo_progress(userId, townId, level DEFAULT 1, xp DEFAULT 0, updatedAt)`

## 3. Novas rotas API

| Rota | Método | Descrição |
|------|--------|-----------|
| `/api/wallet` | GET | Saldo do usuário logado |
| `/api/wallet/transaction` | POST | Transferência atômica (criar/transferir Niqueis) |
| `/api/marketplace` | GET | Lista perfis disponíveis para compra/locação |
| `/api/marketplace/purchase` | POST | Compra atômica: desconta saldo, grava posse do perfil |
| `/api/ceo-progress` | GET | Nível/XP do CEO na town |
| `/api/tasks/:taskId/reward` | POST | Recompensa de tarefa concluída (Niqueis + XP do CEO) |

## 4. Novos componentes frontend

- `WalletBar` — saldo na barra superior do HUD
- `MarketplacePanel` — lista de perfis com preço e botão de comprar
- `CeoLevel` — nível e XP do CEO (card)

## 5. Regras de negócio

- Ganho por tarefa concluída: configurável por tipo de tarefa (ex.: atendimento = 10 Niqueis, dev = 20)
- Compra só ocorre se houver saldo suficiente (validação no servidor, dentro da transação)
- Nível do CEO sobe conforme XP atinge limiares (ex.: nível 2 = 100 XP, nível 3 = 250 XP, etc.)

## 6. Gates de validação

- `npm run typecheck` passa
- Teste de integridade de transação (concorrência/rollback)
- Teste de nível do CEO
- Smoke no browser como usuário comum e admin
