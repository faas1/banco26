# 🚀 Setup Rápido no Replit (< 3 minutos)

## ⚡ VERIFICAÇÃO RÁPIDA PRIMEIRO (30 segundos)

**IMPORTANTE:** Execute estas verificações ANTES de qualquer ação para evitar trabalho desnecessário.

### Verificar o que já está configurado:

```bash
# 1. Verificar dependências instaladas
[ -d "node_modules" ] && echo "✅ Dependências OK" || echo "❌ Precisa: npm install"

# 2. Verificar secrets do Pluggy
[ -n "$PLUGGY_CLIENT_ID" ] && [ -n "$PLUGGY_CLIENT_SECRET" ] && echo "✅ Secrets OK" || echo "❌ Precisa: Configurar secrets via Tools > Secrets"

# 3. Verificar se workflow existe
ps aux | grep "npm run dev" | grep -v grep && echo "✅ Servidor rodando" || echo "❌ Precisa: Iniciar servidor"
```

### 🔀 Decisão Rápida:
- ✅ **Tudo OK?** → Apenas acesse a aplicação
- ❌ **Falta algo?** → Siga apenas os passos necessários abaixo

---

## ✅ Checklist de Configuração

### 1. Instalar Dependências (somente se necessário)
```bash
npm install
```
- ⏱️ Tempo: ~30 segundos
- 📦 Pacotes: 488 dependências

### 2. Configurar Secrets do Pluggy (OBRIGATÓRIO)
1. Abra **Tools → Secrets** no Replit
2. Adicione estes 2 secrets:

| Secret | Valor | Onde Obter |
|--------|-------|------------|
| `PLUGGY_CLIENT_ID` | Seu Client ID | https://dashboard.pluggy.ai/ → API Keys |
| `PLUGGY_CLIENT_SECRET` | Seu Client Secret | https://dashboard.pluggy.ai/ → API Keys |

### 3. Testar Credenciais
```bash
curl http://localhost:5000/api/pluggy/test-credentials
```

**Resposta esperada:**
```json
{"success":true,"message":"Credenciais válidas!","apiKeyReceived":true}
```

❌ **Se der erro:** Revise os secrets no passo 2

### 4. Iniciar Servidor
O workflow já está configurado. Apenas clique em **Run** ou execute:
```bash
npm run dev
```

### 5. Verificar Aplicação
- ✅ Frontend: https://seu-repl.replit.dev/
- ✅ Dashboard: https://seu-repl.replit.dev/dashboard
- ✅ API Test: https://seu-repl.replit.dev/api/pluggy/test-credentials

## 📝 Comandos Úteis

```bash
# Testar credenciais do Pluggy
curl http://localhost:5000/api/pluggy/test-credentials

# Reiniciar servidor (se secrets não carregarem)
pkill -f "npm run dev" && npm run dev

# Build para produção
npm run build

# Rodar produção
npm run start

# Verificar tipos TypeScript
npm run check

# Atualizar banco de dados (se necessário)
npm run db:push
```

## 🐛 Troubleshooting Comum

| Problema | Causa | Solução |
|----------|-------|---------|
| Erro 500 ao conectar | Credenciais inválidas | Revise `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` nos Secrets |
| "Credenciais não configuradas" | Secrets não adicionados | Adicione via Tools → Secrets |
| Dashboard vazio | Nenhum banco conectado | Normal - clique em "Conectar Novo Banco" |
| API retorna HTML | Vite interceptando | Reinicie o servidor |
| HMR não conecta | Proxy mal configurado | Já configurado corretamente - ignore warning |

## 🎯 Fluxograma de Setup (Siga Esta Ordem)

```
INÍCIO
  │
  ▼
┌─────────────────────┐
│ node_modules existe?│
└─────────────────────┘
  │           │
 SIM         NÃO
  │           │
  │           ▼
  │     npm install
  │           │
  ▼           ▼
┌─────────────────────────────────┐
│ PLUGGY_CLIENT_ID existe?        │
│ PLUGGY_CLIENT_SECRET existe?    │
└─────────────────────────────────┘
  │                    │
 SIM                  NÃO
  │                    │
  │                    ▼
  │            Configurar via Tools > Secrets
  │                    │
  ▼                    ▼
┌─────────────────────────────────┐
│ Testar: curl /api/pluggy/...   │
└─────────────────────────────────┘
  │           │
 OK         ERRO
  │           │
  │           ▼
  │     Revisar secrets
  │           │
  ▼           ▼
┌─────────────────────────────────┐
│ Servidor rodando?               │
└─────────────────────────────────┘
  │           │
 SIM         NÃO
  │           │
  │           ▼
  │     npm run dev
  │           │
  ▼           ▼
┌─────────────────────────────────┐
│ ✅ PRONTO - Acessar aplicação   │
└─────────────────────────────────┘
```

## 🎯 Ordem de Configuração (Resumo)

**Execute SOMENTE os passos necessários após a verificação inicial:**

1. ⚠️ **SEMPRE verificar primeiro** (comando acima)
2. ✅ Se falta `node_modules` → `npm install`
3. ✅ Se falta secrets → Adicionar `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` via Tools > Secrets
4. ✅ Testar: `curl http://localhost:5000/api/pluggy/test-credentials`
5. ✅ Se não está rodando → `npm run dev`
6. ✅ Acessar aplicação e conectar banco

## 🔗 Links Importantes

- 📚 Documentação Pluggy: https://docs.pluggy.ai/
- 🔑 Dashboard Pluggy: https://dashboard.pluggy.ai/
- 💻 Código Frontend: `client/src/`
- 🔧 Código Backend: `server/`
- 📄 Docs Completa: `replit.md`

## 🚢 Deploy (Publicação)

A configuração de deploy já está pronta:
- **Tipo**: Autoscale (stateless)
- **Build**: `npm run build`
- **Run**: `npm run start`

Basta clicar em **Deploy/Publish** no Replit.

---

**Tempo total de setup: < 3 minutos** ⚡
