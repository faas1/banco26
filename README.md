# 🏦 Pluggy Banking Integration - MVP de Faturamento

Sistema de integração bancária brasileira usando Pluggy.ai com análise de faturas e projeções financeiras.

## 🚀 Quick Start

```bash
npm install          # Instalar dependências
npm run db:push      # Sincronizar banco de dados
npm run dev          # Iniciar servidor (porta 5000)
```

Acesse: http://localhost:5000

## ⚠️ IMPORTANTE - LEIA PRIMEIRO

### 🔴 Problema Crítico Resolvido
**Se os bancos não aparecerem no dashboard após conexão**, leia:
- **[PROBLEMA_PLUGGY_RESOLVIDO.md](PROBLEMA_PLUGGY_RESOLVIDO.md)** - Documentação completa
- **[AVISOS_IMPORTANTES.md](AVISOS_IMPORTANTES.md)** - Código crítico marcado

### Arquivos com Código Crítico (⚠️ NÃO MODIFICAR sem ler docs):
- `client/src/components/CustomPluggyConnect.tsx`
- `client/src/components/PluggyModal.tsx`
- `server/routes.ts`

## 📚 Documentação

| Documento | Descrição |
|-----------|-----------|
| **[PROBLEMA_PLUGGY_RESOLVIDO.md](PROBLEMA_PLUGGY_RESOLVIDO.md)** | ⚠️ Problema crítico + solução completa |
| **[AVISOS_IMPORTANTES.md](AVISOS_IMPORTANTES.md)** | ⚠️ Código crítico + avisos |
| **[REFERENCIA_RAPIDA.md](REFERENCIA_RAPIDA.md)** | 📖 Comandos + endpoints + debug |
| **[SETUP_REPLIT.md](SETUP_REPLIT.md)** | 🚀 Setup inicial (< 3 minutos) |
| **[replit.md](replit.md)** | 📋 Arquitetura + histórico |
| **[COMO_USAR_COLETA_COMPLETA.md](COMO_USAR_COLETA_COMPLETA.md)** | 📊 Sistema de coleta de dados |

## 🛠️ Stack Tecnológica

### Frontend
- React 18 + TypeScript
- Vite (build system)
- Wouter (routing)
- Shadcn/ui + Radix UI (componentes)
- Tailwind CSS (estilos)
- TanStack Query (server state)

### Backend
- Node.js + Express
- TypeScript (ESM modules)
- PostgreSQL + Drizzle ORM
- Pluggy.ai (integração bancária)

## 🔑 Configuração

### Secrets Necessários (Replit):
```bash
PLUGGY_CLIENT_ID=seu_client_id
PLUGGY_CLIENT_SECRET=seu_client_secret
```

Obtenha em: https://dashboard.pluggy.ai/ → API Keys

### Testar Credenciais:
```bash
curl http://localhost:5000/api/pluggy/test-credentials
```

## 📊 Funcionalidades

- ✅ Conexão com bancos brasileiros via QR Code
- ✅ Dashboard com saldos e transações
- ✅ Análise de faturas de cartão de crédito
- ✅ Projeções financeiras (12 meses)
- ✅ Detecção de parcelamentos
- ✅ Reconhecimento de padrões recorrentes
- ✅ Sincronização automática com Pluggy

## 🗂️ Estrutura

```
├── client/              # Frontend React
│   └── src/
│       ├── components/  # Componentes UI
│       └── pages/       # Páginas
├── server/              # Backend Express
│   ├── index.ts        # Servidor principal
│   ├── routes.ts       # Endpoints API
│   └── billing-service.ts  # Lógica financeira
├── shared/              # Código compartilhado
└── migrations/          # Migrações do banco
```

## 🔧 Comandos Úteis

### Desenvolvimento:
```bash
npm run dev          # Servidor de desenvolvimento
npm run build        # Build para produção
npm run start        # Executar em produção
npm run check        # Verificar tipos TypeScript
npm run db:push      # Sincronizar schema do banco
```

### Debug:
```bash
# Listar items do banco
curl http://localhost:5000/api/items

# Sincronizar items
curl -X POST http://localhost:5000/api/sync-items

# Importar item do Pluggy
curl -X POST http://localhost:5000/api/pluggy/import-item \
  -H "Content-Type: application/json" \
  -d '{"itemId": "SEU_ITEM_ID"}'
```

### Banco de Dados:
```sql
-- Ver items conectados
SELECT * FROM pluggy_items;

-- Ver transações
SELECT * FROM cached_transactions;

-- Ver faturas
SELECT * FROM cached_invoices;
```

## 🐛 Troubleshooting

### Dashboard vazio após conectar banco?
1. ✅ Ver logs: deve aparecer "✅ Item ... salvo no banco"
2. ✅ Verificar banco: `SELECT * FROM pluggy_items;`
3. ✅ Ler: [PROBLEMA_PLUGGY_RESOLVIDO.md](PROBLEMA_PLUGGY_RESOLVIDO.md)

### Erro de credenciais?
1. ✅ Testar: `curl http://localhost:5000/api/pluggy/test-credentials`
2. ✅ Verificar Secrets no Replit (Tools → Secrets)
3. ✅ Reiniciar servidor

## 🚢 Deploy

### Já configurado para Replit:
- **Tipo:** Autoscale (stateless)
- **Build:** `npm run build`
- **Run:** `npm run start`

Basta clicar em **Deploy/Publish** no Replit.

## 📝 Arquitetura do Pluggy

⚠️ **IMPORTANTE:** Pluggy removeu o endpoint `GET /items` por segurança.

### Fluxo de Dados:
```
1. Usuário conecta banco → Widget Pluggy
2. onSuccess → itemData
3. ⚠️ CRÍTICO: POST /api/items (salvar no banco local)
4. Dashboard busca do banco: GET /api/pluggy/all-items
```

### Endpoints Críticos:
- `POST /api/items` - Salvar item no banco ⚠️ CRÍTICO
- `GET /api/pluggy/all-items` - Buscar items do banco
- `POST /api/sync-items` - Sincronizar items
- `POST /api/pluggy/import-item` - Importar item do Pluggy

## 📞 Suporte

### Problema conhecido?
→ Ver [PROBLEMA_PLUGGY_RESOLVIDO.md](PROBLEMA_PLUGGY_RESOLVIDO.md)

### Precisa de ajuda?
1. Verificar logs do servidor
2. Verificar logs do browser (F12)
3. Testar endpoints (curl)
4. Verificar banco de dados (SQL)

## 📄 Licença

MIT

---

**Status:** ✅ Funcionando  
**Versão:** 1.0.0  
**Última atualização:** 09 de Outubro de 2025
