# Pluggy.ai Banking Authentication MVP

## Overview
This project is a minimalist MVP for testing Pluggy.ai banking credentials through a QR code-based authentication flow. It allows users to select a Brazilian bank, input their CPF, and connect their bank account using Pluggy's official widget. The system aims to provide a reliable and user-friendly banking integration solution, inspired by leading fintech designs. The project includes a dashboard displaying connected banks, accounts (balances), and transactions/invoices with real-time synchronization. A key feature is an advanced billing service that analyzes transactions to show monthly payment projections, including contextual sign analysis, installment detection, recurring pattern recognition, and 12-month projections with detailed breakdowns.

## User Preferences
Preferred communication style: Simple, everyday language (Portuguese).

## System Architecture

### Frontend
- **Framework**: React 18 with TypeScript, Vite build system, and Wouter for routing.
- **UI/UX**: Shadcn/ui (New York variant) with Radix UI primitives and Tailwind CSS, supporting light/dark mode. Emphasizes trust, clean interfaces, and progressive disclosure.
- **State Management**: TanStack Query for server state and data fetching; local React state for UI flow.
- **Flow**: Multi-step wizard for Bank Selection, CPF Entry, and Pluggy Widget integration (QR code authentication).
- **Layout**: Persistent header, sidebar navigation, and modal-based Pluggy widget integration.
- **Core Features**: Responsive bank selection grid with search, CPF input with masking and real-time validation, secure Pluggy widget integration using `react-pluggy-connect`, status indicators, and responsive design.

### Backend
- **Framework**: Express.js on Node.js with ESM modules and TypeScript.
- **API Design**: RESTful endpoints under `/api`, primarily `GET/POST /api/pluggy/connect-token` for generating Pluggy authentication tokens.
- **Authentication Flow**: Orchestrates Pluggy authentication by obtaining an API key, generating a connect token with a unique client user ID, and returning an access token to the frontend.
- **Multi-User Configuration**: Supports custom Pluggy credentials via HTTP headers with a fallback to Replit Secrets.
- **Persistence**: PostgreSQL database configured with Drizzle ORM for storing Pluggy items.
- **Core Features**:
    - **Transaction Logic**: Distinguishes between credit card and checking/savings account transactions, applying appropriate accounting logic for positive/negative amounts. Integrates Pluggy's Bills API for accurate invoice calculations.
    - **Monthly Projections & Invoice Forecasting**: Analyzes transactions to project monthly payments, including contextual sign analysis (credit card vs. checking/savings), installment detection (e.g., "4/10"), recurring pattern recognition (based on historical data), and generates 12-month projections with detailed breakdowns of installments and recurring charges.
    - **Synchronization**: Implements automatic synchronization of Pluggy items to the PostgreSQL database, including upsert logic for new and existing items, and automatic migration of items from localStorage to the database.

### Replit Environment Configuration
- **Development**: Port 5000 (frontend/backend), host 0.0.0.0, `allowedHosts: true` for proxy, `npm run dev` workflow.
- **Deployment**: Autoscale target, `npm run build` (build command), `npm run start` (run command).

## External Dependencies

- **Pluggy.ai**: Primary service for banking data aggregation.
    - Requires `PLUGGY_CLIENT_ID` and `PLUGGY_CLIENT_SECRET`.
    - API Endpoints: `https://api.pluggy.ai/auth`, `https://api.pluggy.ai/connect_token`.
    - Frontend Component: `react-pluggy-connect` widget.
- **Design System**: Google Fonts CDN (Inter), Radix UI primitives, Tailwind CSS with PostCSS.
- **Type Safety & Validation**: Zod for runtime validation and type inference.
- **Database**: PostgreSQL for data persistence, managed with Drizzle ORM.

## ⚠️ PROBLEMAS CONHECIDOS E SOLUÇÕES

### 🔴 CRÍTICO: Items não aparecem no dashboard após conexão
**Documentação completa:** `PROBLEMA_PLUGGY_RESOLVIDO.md`

**Sintoma:** Usuário conecta banco mas dashboard fica vazio  
**Causa:** Handler `onSuccess` do Pluggy não salva item no banco de dados  
**Solução:** SEMPRE chamar `POST /api/items` após `onSuccess`

**Arquivos críticos com avisos:**
- ✅ `client/src/components/CustomPluggyConnect.tsx` - Corrigido com avisos
- ✅ `client/src/components/PluggyModal.tsx` - Padrão de referência
- ✅ `server/routes.ts` - Endpoints marcados como críticos

**Código obrigatório em handlers Pluggy:**
```typescript
const handlePluggySuccess = async (itemData: any) => {
  const item = itemData.item;
  if (item?.id) {
    await fetch('/api/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: item.id,
        connectorId: item.connector?.id || 0,
        connectorName: item.connector?.name || 'Banco',
        status: item.status || 'UPDATED',
        executionStatus: item.executionStatus || 'SUCCESS',
      }),
    });
  }
};
```

---

## Recent Changes

### 2025-10-09 (Latest): 🚀 Fresh GitHub Clone - Setup Completo no Replit ✅
- ✅ **Repositório importado do GitHub**: Clone fresco configurado no ambiente Replit
- ✅ **Dependências instaladas**: 489 pacotes npm instalados com sucesso (28s)
- ✅ **Banco de dados PostgreSQL**: Banco já provisionado e conectado com sucesso
- ✅ **Schema sincronizado**: `npm run db:push` executado com sucesso
- ✅ **Credenciais Pluggy.ai configuradas**: `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` adicionados aos Secrets
- ✅ **API Pluggy testada e funcionando**: Autenticação bem-sucedida com credenciais válidas
- ✅ **Workflow configurado**: Servidor rodando na porta 5000 com Vite HMR
- ✅ **Frontend verificado**: Interface "Faturamento" carregando perfeitamente em português
- ✅ **Deployment configurado**: Autoscale deployment com `npm run build` e `npm run start`
- ✅ **.gitignore criado**: Arquivo de ignore configurado para Node.js
- 📝 **Status**: Sistema operacional e pronto para conectar bancos! 🎉

### 2025-10-09: 🔧 CORREÇÃO CRÍTICA - Pluggy removeu endpoint GET /items
- ✅ **Sistema de Coleta 100% Implementado**: Solução completa para capturar todas as transações e faturas do Pluggy
- ✅ **Paginação Completa**: Busca TODAS as transações (API retorna max 500 por página, agora faz múltiplas requisições)
- ✅ **Múltiplas Contas**: Busca transações de todas as contas de um item (corrente, poupança, cartão)
- ✅ **Faturas de Cartão**: Implementado endpoint separado para buscar faturas de cartão de crédito (credit-card-invoices)
- ✅ **Sincronização Forçada**: Sistema força sincronização do item antes de buscar dados
- ✅ **Período de 12 Meses**: Filtro de data configurado para buscar últimos 12 meses
- ✅ **Prevenção de Duplicatas**: Remove transações duplicadas entre diferentes buscas
- ✅ **Rate Limiting**: Delays entre requisições para evitar bloqueio da API
- ✅ **Novo Endpoint**: `GET /api/pluggy/dados-completos/:itemId` - busca tudo de uma vez
- ✅ **Endpoint de Validação**: `GET /api/pluggy/validar-token` - valida credenciais
- ✅ **Logs Detalhados**: Console mostra progresso de cada etapa da coleta
- 📝 **Documentação**: Criado `COMO_USAR_COLETA_COMPLETA.md` com instruções completas
- 📝 **Status**: Sistema captura 100% das transações e faturas! Veja documentação para usar.

### 2025-10-09: Fresh Clone - Setup Completo no Replit ✅
- ✅ **Repositório clonado do GitHub**: Clone fresco do projeto importado
- ✅ **Dependências instaladas**: 489 pacotes npm instalados com sucesso (33s)
- ✅ **Banco de dados PostgreSQL existente**: Conectado ao banco já provisionado
- ✅ **Schema sincronizado**: `npm run db:push` executado com sucesso
- ✅ **Credenciais Pluggy configuradas**: `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` solicitados e adicionados
- ✅ **API Pluggy testada**: Autenticação funcionando, accessToken gerado corretamente
- ✅ **Workflow configurado**: Servidor na porta 5000 com hot reload (Vite)
- ✅ **Frontend verificado**: Interface "Faturamento" carregando perfeitamente em português
- ✅ **Deployment configurado**: Autoscale com build e start scripts
- ✅ **.gitignore criado**: Arquivo de ignore configurado para Node.js
- 📝 **Status**: Sistema operacional e pronto para conectar bancos!

### 2025-10-09: GitHub Import - Setup Completo no Replit ✅
- ✅ **Projeto importado do GitHub e configurado no ambiente Replit**
- ✅ **Node.js 20 instalado**: Versão LTS mais recente com gerenciador de pacotes npm
- ✅ **Dependências instaladas**: Todas as 489 dependências npm instaladas com sucesso (32s)
- ✅ **Banco de dados PostgreSQL**: Provisionado e configurado com Drizzle ORM
- ✅ **Migrações executadas**: Schema do banco sincronizado (`npm run db:push`)
- ✅ **Credenciais Pluggy.ai configuradas**: `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` adicionados aos Secrets
- ✅ **Autenticação Pluggy testada e funcionando**: API Key obtido com sucesso, endpoints respondendo corretamente
- ✅ **Workflow de desenvolvimento**: Servidor rodando na porta 5000 com Vite HMR
- ✅ **Frontend carregando perfeitamente**: Interface em português "Faturamento" operacional
- ✅ **Persistência e sincronização**: Endpoints `/api/items`, `/api/sync-items`, `/api/pluggy/all-items` funcionando
- ✅ **Logs de debug adicionados**: Função `getPluggyApiKey()` com logging detalhado para rastreamento
- ✅ **Deployment configurado**: Autoscale com `npm run build` e `npm run start`
- ✅ **.gitignore criado**: Arquivo de ignore para Node.js e arquivos temporários
- 📝 **Status**: Pronto para uso! Conecte seu primeiro banco via botão "Conectar Novo Banco"
- ⚠️ **IMPORTANTE**: Pluggy removeu o endpoint GET /items por segurança. Items agora devem ser salvos no banco quando conectados.
- ✅ **Novo endpoint**: POST /api/pluggy/import-item - para importar items criados no dashboard do Pluggy
- ✅ **Items são buscados do banco local** e sincronizados individualmente via GET /items/{id}