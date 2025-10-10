import type { Express } from "express";
import { createServer, type Server } from "http";
import { calculateMonthlyProjections } from "./billing-service";
import { pool } from "./db";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { cachedTransactions, cachedInvoices, cacheMetadata } from "../shared/db-schema";

// Função auxiliar para obter API Key do Pluggy
async function getPluggyApiKey(req?: any): Promise<string> {
  let clientId = req?.headers?.["x-pluggy-client-id"];
  let clientSecret = req?.headers?.["x-pluggy-client-secret"];

  if (!clientId || !clientSecret) {
    clientId = process.env.PLUGGY_CLIENT_ID;
    clientSecret = process.env.PLUGGY_CLIENT_SECRET;
  }

  if (!clientId || !clientSecret) {
    throw new Error("Credenciais do Pluggy não configuradas");
  }

  const authResponse = await fetch("https://api.pluggy.ai/auth", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      clientId,
      clientSecret,
    }),
  });

  if (!authResponse.ok) {
    const errorData = await authResponse.json();
    console.error("Erro na autenticação Pluggy:", errorData);
    throw new Error("Falha na autenticação com Pluggy");
  }

  const { apiKey } = await authResponse.json();
  
  if (!apiKey) {
    console.error("⚠️ API Key não encontrado na resposta do Pluggy /auth");
    throw new Error("API Key não retornado pelo Pluggy");
  }
  
  console.log(`✅ Pluggy API Key obtido com sucesso (${apiKey.substring(0, 20)}...)`);
  return apiKey;
}

export async function registerRoutes(app: Express): Promise<Server> {
  
  // ===== ENDPOINTS DE PERSISTÊNCIA DE ITEMS =====
  // ⚠️ ⚠️ ⚠️ CRÍTICO - ESTES ENDPOINTS SÃO FUNDAMENTAIS ⚠️ ⚠️ ⚠️
  // NÃO MODIFICAR SEM LER: PROBLEMA_PLUGGY_RESOLVIDO.md
  // Pluggy removeu GET /items, agora salvamos localmente no PostgreSQL
  
  // POST /api/items - Salvar item no banco
  // ⚠️ CRÍTICO: Este endpoint é chamado pelo frontend após cada conexão bem-sucedida
  app.post("/api/items", async (req, res) => {
    try {
      const { id, connectorId, connectorName, status, executionStatus } = req.body;
      
      if (!id || !connectorId || !connectorName || !status || !executionStatus) {
        return res.status(400).json({
          error: "Todos os campos são obrigatórios: id, connectorId, connectorName, status, executionStatus",
        });
      }

      const checkResult = await pool.query(
        'SELECT id FROM pluggy_items WHERE id = $1',
        [id]
      );
      
      if (checkResult.rows.length > 0) {
        const updateResult = await pool.query(
          'UPDATE pluggy_items SET connector_id = $1, connector_name = $2, status = $3, execution_status = $4, updated_at = NOW() WHERE id = $5 RETURNING *',
          [connectorId, connectorName, status, executionStatus, id]
        );
        
        console.log(`✅ Item ${id.substring(0, 8)}... atualizado no banco`);
        return res.json(updateResult.rows[0]);
      } else {
        const insertResult = await pool.query(
          'INSERT INTO pluggy_items (id, connector_id, connector_name, status, execution_status) VALUES ($1, $2, $3, $4, $5) RETURNING *',
          [id, connectorId, connectorName, status, executionStatus]
        );
        
        console.log(`✅ Item ${id.substring(0, 8)}... salvo no banco`);
        return res.json(insertResult.rows[0]);
      }
    } catch (error) {
      console.error("Erro ao salvar item no banco:", error);
      return res.status(500).json({
        error: "Erro ao salvar item",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // GET /api/items - Listar items do banco
  app.get("/api/items", async (req, res) => {
    try {
      const result = await pool.query('SELECT * FROM pluggy_items');
      console.log(`📋 ${result.rows.length} item(s) carregado(s) do banco`);
      return res.json(result.rows);
    } catch (error) {
      console.error("Erro ao listar items do banco:", error);
      return res.status(500).json({
        error: "Erro ao listar items",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // GET /api/pluggy/all-items - Buscar items do banco de dados local
  // ⚠️ CRÍTICO: Este endpoint substitui o GET /items do Pluggy que foi removido
  // IMPORTANTE: Pluggy removeu o endpoint GET /items por questões de segurança
  // Agora precisamos guardar os itemIds no banco quando são criados via widget
  app.get("/api/pluggy/all-items", async (req, res) => {
    try {
      console.log("🔍 Buscando items do banco de dados local...");
      
      // Buscar todos os items salvos no banco
      const dbResult = await pool.query('SELECT * FROM pluggy_items ORDER BY created_at DESC');
      const items = dbResult.rows;
      
      console.log(`📦 ${items.length} item(s) encontrado(s) no banco de dados`);
      
      // Para cada item, buscar dados atualizados do Pluggy
      const apiKey = await getPluggyApiKey(req);
      const itemsWithDetails = [];
      
      for (const dbItem of items) {
        try {
          // Buscar dados atualizados do item específico via GET /items/{id}
          const itemResponse = await fetch(`https://api.pluggy.ai/items/${dbItem.id}`, {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              "X-API-KEY": apiKey,
            },
          });
          
          if (itemResponse.ok) {
            const itemData = await itemResponse.json();
            itemsWithDetails.push(itemData);
            console.log(`✅ Item ${dbItem.id.substring(0, 8)}... atualizado da API Pluggy`);
          } else {
            // Se falhar, usar dados do banco
            console.log(`⚠️ Não foi possível atualizar item ${dbItem.id.substring(0, 8)}..., usando dados do banco`);
            itemsWithDetails.push({
              id: dbItem.id,
              connector: {
                id: dbItem.connector_id,
                name: dbItem.connector_name,
              },
              status: dbItem.status,
              executionStatus: dbItem.execution_status,
              createdAt: dbItem.created_at,
              updatedAt: dbItem.updated_at,
            });
          }
        } catch (error) {
          console.error(`Erro ao buscar item ${dbItem.id}:`, error);
          // Usar dados do banco se houver erro
          itemsWithDetails.push({
            id: dbItem.id,
            connector: {
              id: dbItem.connector_id,
              name: dbItem.connector_name,
            },
            status: dbItem.status,
            executionStatus: dbItem.execution_status,
            createdAt: dbItem.created_at,
            updatedAt: dbItem.updated_at,
          });
        }
      }
      
      return res.json(itemsWithDetails);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/all-items:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // POST /api/pluggy/import-item - Importar um item existente do Pluggy para o banco
  // Use este endpoint para items criados no dashboard do Pluggy
  app.post("/api/pluggy/import-item", async (req, res) => {
    try {
      const { itemId } = req.body;
      
      if (!itemId) {
        return res.status(400).json({
          error: "itemId é obrigatório",
        });
      }
      
      console.log(`🔄 Importando item ${itemId.substring(0, 8)}... do Pluggy...`);
      
      const apiKey = await getPluggyApiKey(req);
      
      // Buscar dados do item no Pluggy
      const itemResponse = await fetch(`https://api.pluggy.ai/items/${itemId}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey,
        },
      });
      
      if (!itemResponse.ok) {
        const errorData = await itemResponse.json();
        console.error("Erro ao buscar item do Pluggy:", errorData);
        return res.status(itemResponse.status).json({
          error: "Falha ao buscar item do Pluggy",
          details: errorData,
        });
      }
      
      const item = await itemResponse.json();
      
      // Verificar se já existe no banco
      const checkResult = await pool.query(
        'SELECT id FROM pluggy_items WHERE id = $1',
        [item.id]
      );
      
      if (checkResult.rows.length > 0) {
        // Atualizar item existente
        await pool.query(
          'UPDATE pluggy_items SET connector_id = $1, connector_name = $2, status = $3, execution_status = $4, updated_at = NOW() WHERE id = $5',
          [item.connector.id, item.connector.name, item.status, item.executionStatus, item.id]
        );
        console.log(`✅ Item ${item.id.substring(0, 8)}... atualizado`);
        return res.json({
          success: true,
          message: "Item atualizado com sucesso",
          item: item,
        });
      } else {
        // Inserir novo item
        await pool.query(
          'INSERT INTO pluggy_items (id, connector_id, connector_name, status, execution_status) VALUES ($1, $2, $3, $4, $5)',
          [item.id, item.connector.id, item.connector.name, item.status, item.executionStatus]
        );
        console.log(`✅ Item ${item.id.substring(0, 8)}... importado com sucesso`);
        return res.json({
          success: true,
          message: "Item importado com sucesso",
          item: item,
        });
      }
    } catch (error) {
      console.error("Erro ao importar item:", error);
      return res.status(500).json({
        error: "Erro ao importar item",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // POST /api/sync-items - Sincronizar items do banco de dados com Pluggy
  // ⚠️ CRÍTICO: Sincroniza APENAS items já salvos no banco (não lista da API)
  // IMPORTANTE: Agora sincroniza items JÁ SALVOS no banco (não tenta listar todos da API)
  app.post("/api/sync-items", async (req, res) => {
    try {
      console.log("🔄 Iniciando sincronização de items do banco → Pluggy API...");
      
      const apiKey = await getPluggyApiKey(req);
      
      // 1. Buscar items do banco de dados
      const dbResult = await pool.query('SELECT * FROM pluggy_items');
      const dbItems = dbResult.rows;
      console.log(`💾 ${dbItems.length} item(s) no banco de dados`);
      
      if (dbItems.length === 0) {
        return res.json({
          success: true,
          message: "Nenhum item para sincronizar. Use /api/pluggy/import-item para adicionar items.",
          pluggyItems: 0,
          dbItems: 0,
          updated: 0,
        });
      }

      // 2. Atualizar dados de cada item do Pluggy
      let updatedCount = 0;
      let errorCount = 0;
      
      for (const dbItem of dbItems) {
        try {
          // Buscar dados atualizados do item no Pluggy
          const itemResponse = await fetch(`https://api.pluggy.ai/items/${dbItem.id}`, {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              "X-API-KEY": apiKey,
            },
          });
          
          if (itemResponse.ok) {
            const item = await itemResponse.json();
            
            // Atualizar item no banco
            await pool.query(
              'UPDATE pluggy_items SET connector_id = $1, connector_name = $2, status = $3, execution_status = $4, updated_at = NOW() WHERE id = $5',
              [item.connector.id, item.connector.name, item.status, item.executionStatus, item.id]
            );
            updatedCount++;
            console.log(`✅ Item ${dbItem.id.substring(0, 8)}... sincronizado`);
          } else {
            errorCount++;
            console.log(`⚠️ Erro ao sincronizar item ${dbItem.id.substring(0, 8)}...`);
          }
        } catch (error) {
          errorCount++;
          console.error(`Erro ao sincronizar item ${dbItem.id}:`, error);
        }
      }

      // 3. Retornar resultado da sincronização
      const finalResult = await pool.query('SELECT * FROM pluggy_items');
      
      console.log(`✨ Sincronização completa: ${updatedCount} atualizados, ${errorCount} erros, ${finalResult.rows.length} total no banco`);
      
      return res.json({
        success: true,
        pluggyItems: dbItems.length,
        dbItems: finalResult.rows.length,
        updated: updatedCount,
        errors: errorCount,
        items: finalResult.rows,
      });
    } catch (error) {
      console.error("Erro ao sincronizar items:", error);
      return res.status(500).json({
        error: "Erro ao sincronizar items",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // ===== FIM DOS ENDPOINTS DE PERSISTÊNCIA =====
  
  // Endpoint de teste para verificar credenciais do Pluggy
  app.get("/api/pluggy/test-credentials", async (req, res) => {
    try {
      const clientId = process.env.PLUGGY_CLIENT_ID;
      const clientSecret = process.env.PLUGGY_CLIENT_SECRET;

      if (!clientId || !clientSecret) {
        return res.status(400).json({
          success: false,
          message: "Credenciais não configuradas",
          details: "PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET não foram encontrados nos secrets"
        });
      }

      // Mostra apenas os primeiros e últimos caracteres para segurança
      const maskedClientId = clientId.substring(0, 8) + "..." + clientId.substring(clientId.length - 4);
      const maskedSecret = "***" + clientSecret.substring(clientSecret.length - 4);

      const authResponse = await fetch("https://api.pluggy.ai/auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          clientId,
          clientSecret,
        }),
      });

      const responseData = await authResponse.json();

      if (!authResponse.ok) {
        return res.status(authResponse.status).json({
          success: false,
          message: "Falha na autenticação com Pluggy",
          statusCode: authResponse.status,
          clientId: maskedClientId,
          clientSecret: maskedSecret,
          error: responseData
        });
      }

      return res.json({
        success: true,
        message: "Credenciais válidas! Autenticação bem-sucedida",
        clientId: maskedClientId,
        apiKeyReceived: true
      });
    } catch (error) {
      console.error("Erro ao testar credenciais:", error);
      return res.status(500).json({
        success: false,
        message: "Erro ao testar credenciais",
        error: error instanceof Error ? error.message : "Erro desconhecido"
      });
    }
  });

  // Endpoint de debug completo - testa auth + busca items
  app.get("/api/pluggy/debug-full", async (req, res) => {
    try {
      const clientId = process.env.PLUGGY_CLIENT_ID;
      const clientSecret = process.env.PLUGGY_CLIENT_SECRET;

      console.log("\n=== DEBUG PLUGGY - INÍCIO ===");
      console.log("1. Credenciais encontradas:", {
        clientIdPresent: !!clientId,
        clientSecretPresent: !!clientSecret,
        clientId: clientId?.substring(0, 10) + "...",
      });

      // Passo 1: Autenticar
      const authResponse = await fetch("https://api.pluggy.ai/auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          clientId,
          clientSecret,
        }),
      });

      const authData = await authResponse.json();
      console.log("2. Resposta /auth:", {
        status: authResponse.status,
        ok: authResponse.ok,
        hasApiKey: !!authData.apiKey,
        apiKeyPreview: authData.apiKey?.substring(0, 20) + "...",
      });

      if (!authResponse.ok) {
        return res.json({
          step: "auth",
          success: false,
          status: authResponse.status,
          data: authData,
        });
      }

      const apiKey = authData.apiKey;

      // Passo 2: Buscar items
      const itemsResponse = await fetch("https://api.pluggy.ai/items", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey,
        },
      });

      const itemsData = await itemsResponse.json();
      console.log("3. Resposta /items:", {
        status: itemsResponse.status,
        ok: itemsResponse.ok,
        data: itemsData,
      });
      console.log("=== DEBUG PLUGGY - FIM ===\n");

      return res.json({
        auth: {
          success: authResponse.ok,
          status: authResponse.status,
          hasApiKey: !!apiKey,
        },
        items: {
          success: itemsResponse.ok,
          status: itemsResponse.status,
          count: itemsData.results?.length || 0,
          data: itemsData,
        },
      });
    } catch (error) {
      console.error("Erro no debug:", error);
      return res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });
  
  // Criar item no Pluggy (substitui o widget)
  app.post("/api/pluggy/create-item", async (req, res) => {
    try {
      const { connectorId, cpf } = req.body;

      if (!connectorId || !cpf) {
        return res.status(400).json({
          error: "connectorId e cpf são obrigatórios",
        });
      }

      const apiKey = await getPluggyApiKey(req);

      // Criar item no Pluggy
      const createItemResponse = await fetch("https://api.pluggy.ai/items", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey,
        },
        body: JSON.stringify({
          connectorId: Number(connectorId),
          parameters: {
            cpf: cpf.replace(/\D/g, ""), // Remove formatação
          },
          clientUserId: `user-${Date.now()}`,
        }),
      });

      if (!createItemResponse.ok) {
        const errorData = await createItemResponse.json();
        console.error("Erro ao criar item no Pluggy:", errorData);
        return res.status(createItemResponse.status).json({
          error: "Falha ao criar conexão bancária",
          details: errorData,
        });
      }

      const itemData = await createItemResponse.json();
      return res.json(itemData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/create-item:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // Obter status do item (para polling)
  app.get("/api/pluggy/item/:itemId", async (req, res) => {
    try {
      const { itemId } = req.params;

      if (!itemId) {
        return res.status(400).json({
          error: "itemId é obrigatório",
        });
      }

      const apiKey = await getPluggyApiKey(req);

      // Buscar item no Pluggy
      const itemResponse = await fetch(`https://api.pluggy.ai/items/${itemId}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey,
        },
      });

      if (!itemResponse.ok) {
        const errorData = await itemResponse.json();
        console.error("Erro ao buscar item no Pluggy:", errorData);
        return res.status(itemResponse.status).json({
          error: "Falha ao buscar status da conexão",
          details: errorData,
        });
      }

      const itemData = await itemResponse.json();
      return res.json(itemData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/item/:itemId:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // Listar todos os items do usuário
  app.get("/api/pluggy/items", async (req, res) => {
    try {
      const apiKey = await getPluggyApiKey(req);

      const itemsResponse = await fetch("https://api.pluggy.ai/items", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey,
        },
      });

      if (!itemsResponse.ok) {
        const errorData = await itemsResponse.json();
        console.error("Erro ao buscar items:", errorData);
        return res.status(itemsResponse.status).json({
          error: "Falha ao buscar items",
          details: errorData,
        });
      }

      const itemsData = await itemsResponse.json();
      return res.json(itemsData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/items:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // [LEGACY] Endpoint antigo para compatibilidade (caso necessário)
  app.get("/api/pluggy/connect-token", async (req, res) => {
    try {
      const apiKey = await getPluggyApiKey(req);

      // Gerar Connect Token com clientUserId fixo para manter items associados
      const connectTokenResponse = await fetch("https://api.pluggy.ai/connect_token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey,
        },
        body: JSON.stringify({
          clientUserId: "demo-user-1",
        }),
      });

      if (!connectTokenResponse.ok) {
        const errorData = await connectTokenResponse.json();
        console.error("Erro ao gerar Connect Token:", errorData);
        return res.status(connectTokenResponse.status).json({
          error: "Falha ao gerar Connect Token",
          details: errorData,
        });
      }

      const { accessToken } = await connectTokenResponse.json();
      return res.json({ accessToken });
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/connect-token:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // Buscar accounts de um item
  app.get("/api/pluggy/items/:itemId/accounts", async (req, res) => {
    try {
      const { itemId } = req.params;

      if (!itemId) {
        return res.status(400).json({
          error: "itemId é obrigatório",
        });
      }

      const apiKey = await getPluggyApiKey(req);

      const accountsResponse = await fetch(`https://api.pluggy.ai/accounts?itemId=${itemId}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey,
        },
      });

      if (!accountsResponse.ok) {
        const errorData = await accountsResponse.json();
        console.error("Erro ao buscar accounts:", errorData);
        return res.status(accountsResponse.status).json({
          error: "Falha ao buscar contas",
          details: errorData,
        });
      }

      const accountsData = await accountsResponse.json();
      
      // LOG DETALHADO para debug
      console.log(`\n🔍 DEBUG - Contas retornadas pela API Pluggy para itemId ${itemId}:`);
      console.log(`   Total de contas: ${accountsData.results?.length || 0}`);
      if (accountsData.results) {
        accountsData.results.forEach((acc: any, index: number) => {
          console.log(`   Conta ${index + 1}:`, {
            id: acc.id?.substring(0, 8) + '...',
            name: acc.name,
            type: acc.type,
            balance: acc.balance,
            creditCardBrand: acc.creditCardBrand || 'N/A'
          });
        });
      }
      console.log('\n');
      
      return res.json(accountsData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/items/:itemId/accounts:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // Buscar transações de uma account
  app.get("/api/pluggy/transactions", async (req, res) => {
    try {
      const { accountId, from, to, page, pageSize } = req.query;

      if (!accountId) {
        return res.status(400).json({
          error: "accountId é obrigatório",
        });
      }

      const apiKey = await getPluggyApiKey(req);

      // Construir URL com parâmetros
      let url = `https://api.pluggy.ai/transactions?accountId=${accountId}`;
      if (from) url += `&from=${from}`;
      if (to) url += `&to=${to}`;
      if (page) url += `&page=${page}`;
      if (pageSize) url += `&pageSize=${pageSize}`;

      const transactionsResponse = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey,
        },
      });

      if (!transactionsResponse.ok) {
        const errorData = await transactionsResponse.json();
        console.error("Erro ao buscar transações:", errorData);
        return res.status(transactionsResponse.status).json({
          error: "Falha ao buscar transações",
          details: errorData,
        });
      }

      const transactionsData = await transactionsResponse.json();
      return res.json(transactionsData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/transactions:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // Buscar bills (faturas) de uma conta de cartão de crédito
  app.get("/api/pluggy/bills", async (req, res) => {
    try {
      const { accountId } = req.query;

      if (!accountId) {
        return res.status(400).json({
          error: "accountId é obrigatório",
        });
      }

      const apiKey = await getPluggyApiKey(req);

      const billsResponse = await fetch(`https://api.pluggy.ai/bills?accountId=${accountId}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey,
        },
      });

      if (!billsResponse.ok) {
        const errorData = await billsResponse.json();
        console.error("Erro ao buscar bills:", errorData);
        return res.status(billsResponse.status).json({
          error: "Falha ao buscar faturas",
          details: errorData,
        });
      }

      const billsData = await billsResponse.json();
      return res.json(billsData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/bills:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  app.get("/api/pluggy/monthly-projections", async (req, res) => {
    try {
      const { accountId } = req.query;

      if (!accountId) {
        return res.status(400).json({
          error: "accountId é obrigatório",
        });
      }

      const apiKey = await getPluggyApiKey(req);

      let allTransactions: any[] = [];
      let page = 1;
      let totalPages = 1;

      while (page <= totalPages) {
        const transactionsResponse = await fetch(
          `https://api.pluggy.ai/transactions?accountId=${accountId}&page=${page}`,
          {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              "X-API-KEY": apiKey,
            },
          }
        );

        if (!transactionsResponse.ok) {
          const errorData = await transactionsResponse.json();
          console.error("Erro ao buscar transações:", errorData);
          return res.status(transactionsResponse.status).json({
            error: "Falha ao buscar transações",
            details: errorData,
          });
        }

        const data = await transactionsResponse.json();
        allTransactions = allTransactions.concat(data.results || []);
        totalPages = data.totalPages || 1;
        page++;
      }

      const accountResponse = await fetch(`https://api.pluggy.ai/accounts/${accountId}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey,
        },
      });

      if (!accountResponse.ok) {
        const errorData = await accountResponse.json();
        console.error("Erro ao buscar account:", errorData);
        return res.status(accountResponse.status).json({
          error: "Falha ao buscar conta",
          details: errorData,
        });
      }

      const accountData = await accountResponse.json();

      const transactionsWithAccountType = allTransactions.map(t => ({
        ...t,
        accountType: accountData.type,
        accountId: accountData.id,
      }));

      const projections = calculateMonthlyProjections(transactionsWithAccountType);

      return res.json(projections);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/monthly-projections:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  });

  // ===== FUNÇÕES DE CACHE =====

  // Verificar se o cache é válido (menos de 1 hora)
  async function verificarCacheValido(itemId: string): Promise<boolean> {
    try {
      const metadata = await db
        .select()
        .from(cacheMetadata)
        .where(eq(cacheMetadata.itemId, itemId))
        .limit(1);

      if (metadata.length === 0) {
        console.log(`📭 Nenhum cache encontrado para item ${itemId.substring(0, 8)}...`);
        return false;
      }

      const lastSync = new Date(metadata[0].lastSync);
      const agora = new Date();
      const diferencaHoras = (agora.getTime() - lastSync.getTime()) / (1000 * 60 * 60);

      const valido = diferencaHoras < 1;
      
      if (valido) {
        console.log(`✅ Cache válido (${Math.round(diferencaHoras * 60)} minutos atrás)`);
      } else {
        console.log(`⏰ Cache expirado (${Math.round(diferencaHoras * 60)} minutos atrás)`);
      }

      return valido;
    } catch (error) {
      console.error('❌ Erro ao verificar cache:', error instanceof Error ? error.message : error);
      return false;
    }
  }

  // Buscar dados do cache
  async function buscarDoCache(itemId: string, apiKey?: string) {
    try {
      console.log(`🔍 Buscando dados do cache para item ${itemId.substring(0, 8)}...`);

      const [metadata, transacoes, faturas] = await Promise.all([
        db.select().from(cacheMetadata).where(eq(cacheMetadata.itemId, itemId)).limit(1),
        db.select().from(cachedTransactions).where(eq(cachedTransactions.itemId, itemId)),
        db.select().from(cachedInvoices).where(eq(cachedInvoices.itemId, itemId))
      ]);

      if (metadata.length === 0) {
        return null;
      }

      console.log(`📊 Cache encontrado: ${transacoes.length} transações, ${faturas.length} faturas`);

      // Buscar contas da API (rápido, não precisa cache)
      let contas: any[] = [];
      if (apiKey) {
        try {
          contas = await buscarTodasContas(apiKey, itemId);
        } catch (err) {
          console.warn('⚠️ Erro ao buscar contas, continuando com cache:', err);
        }
      }

      return {
        sucesso: true,
        contas,
        transacoes: transacoes.map(t => t.rawData),
        faturasCartao: faturas.map(f => f.rawData),
        estatisticas: metadata[0].rawStats || {
          totalContas: contas.length,
          totalTransacoes: transacoes.length,
          totalFaturas: faturas.length,
        },
        fromCache: true
      };
    } catch (error) {
      console.error('❌ Erro ao buscar do cache:', error instanceof Error ? error.message : error);
      return null;
    }
  }

  // Limpar cache antigo
  async function limparCacheAntigo(itemId: string) {
    try {
      await Promise.all([
        db.delete(cachedTransactions).where(eq(cachedTransactions.itemId, itemId)),
        db.delete(cachedInvoices).where(eq(cachedInvoices.itemId, itemId)),
        db.delete(cacheMetadata).where(eq(cacheMetadata.itemId, itemId))
      ]);
      console.log('🗑️ Cache antigo limpo');
    } catch (error) {
      console.error('❌ Erro ao limpar cache:', error instanceof Error ? error.message : error);
    }
  }

  // Salvar dados no cache
  async function salvarNoCache(itemId: string, dados: any) {
    try {
      console.log(`💾 Salvando ${dados.transacoes.length} transações e ${dados.faturasCartao.length} faturas no cache...`);

      await limparCacheAntigo(itemId);

      // Deduplicar transações por ID antes de salvar
      const transacoesUnicas = new Map();
      dados.transacoes.forEach((t: any) => {
        if (!transacoesUnicas.has(t.id)) {
          transacoesUnicas.set(t.id, t);
        }
      });

      const transacoesParaSalvar = Array.from(transacoesUnicas.values()).map((t: any) => ({
        id: t.id,
        itemId: itemId,
        accountId: t.accountId,
        description: t.description,
        amount: String(t.amount),
        date: t.date,
        type: t.type,
        category: t.category,
        rawData: t
      }));

      // Deduplicar faturas por ID antes de salvar
      const faturasUnicas = new Map();
      dados.faturasCartao.forEach((f: any) => {
        if (!faturasUnicas.has(f.id)) {
          faturasUnicas.set(f.id, f);
        }
      });

      const faturasParaSalvar = Array.from(faturasUnicas.values()).map((f: any) => ({
        id: f.id,
        itemId: itemId,
        accountId: f.accountId || '',
        dueDate: f.dueDate,
        totalAmount: f.totalAmount ? String(f.totalAmount) : null,
        lineItemsCount: f.items?.length || 0,
        rawData: f
      }));

      const metadataParaSalvar = {
        itemId: itemId,
        lastSync: new Date(),
        totalAccounts: dados.estatisticas.totalContas,
        totalTransactions: dados.estatisticas.totalTransacoes,
        totalInvoices: dados.estatisticas.totalFaturas,
        periodStart: dados.estatisticas.periodo?.inicio,
        periodEnd: dados.estatisticas.periodo?.fim,
        rawStats: dados.estatisticas
      };

      if (transacoesParaSalvar.length > 0) {
        await db.insert(cachedTransactions).values(transacoesParaSalvar);
      }

      if (faturasParaSalvar.length > 0) {
        await db.insert(cachedInvoices).values(faturasParaSalvar);
      }

      await db.insert(cacheMetadata).values(metadataParaSalvar);

      console.log('✅ Dados salvos no cache com sucesso!');
    } catch (error) {
      console.error('❌ Erro ao salvar no cache:', error instanceof Error ? error.message : error);
    }
  }

  // ===== FUNÇÕES AUXILIARES PARA COLETA COMPLETA DE DADOS =====

  // Sincronizar item forçadamente
  async function sincronizarItem(itemId: string, apiKey: string, aguardarSegundos = 10) {
    console.log('🔄 Iniciando sincronização forçada...');
    
    try {
      const response = await fetch(`https://api.pluggy.ai/items/${itemId}/sync`, {
        method: 'POST',
        headers: { 'X-API-KEY': apiKey }
      });

      if (!response.ok) {
        console.log(`⚠️ Sincronização retornou status ${response.status}`);
      }

      console.log(`⏳ Aguardando ${aguardarSegundos} segundos para processar...`);
      await new Promise(resolve => setTimeout(resolve, aguardarSegundos * 1000));

      // Verificar status
      const statusResponse = await fetch(`https://api.pluggy.ai/items/${itemId}`, {
        headers: { 'X-API-KEY': apiKey }
      });

      if (statusResponse.ok) {
        const item = await statusResponse.json();
        console.log(`✅ Status: ${item.status}, Última atualização: ${item.lastUpdatedAt}`);
        return item;
      }

      return null;
    } catch (error) {
      console.error('❌ Erro ao sincronizar:', error instanceof Error ? error.message : error);
      return null;
    }
  }

  // Buscar todas transações com paginação completa
  async function buscarTodasTransacoesPaginadas(apiKey: string, accountId?: string, itemId?: string, mesesAtras = 12) {
    let todasTransacoes: any[] = [];
    let pagina = 1;
    let temMaisPaginas = true;

    const hoje = new Date();
    const dataInicio = new Date();
    dataInicio.setMonth(hoje.getMonth() - mesesAtras);
    const from = dataInicio.toISOString().split('T')[0];
    const to = hoje.toISOString().split('T')[0];

    console.log(`📅 Buscando transações de ${from} até ${to}`);

    while (temMaisPaginas) {
      try {
        let url = `https://api.pluggy.ai/transactions?page=${pagina}&pageSize=500&from=${from}&to=${to}`;
        if (accountId) url += `&accountId=${accountId}`;
        if (itemId) url += `&itemId=${itemId}`;

        const response = await fetch(url, {
          headers: { 'X-API-KEY': apiKey }
        });

        if (!response.ok) {
          console.log(`⚠️ Página ${pagina} retornou status ${response.status}`);
          break;
        }

        const data = await response.json();
        
        if (data.results && data.results.length > 0) {
          todasTransacoes = [...todasTransacoes, ...data.results];
          console.log(`✅ Página ${pagina}: ${data.results.length} transações`);
          
          if (data.results.length < 500) {
            temMaisPaginas = false;
          } else {
            pagina++;
            await new Promise(resolve => setTimeout(resolve, 500)); // Rate limiting
          }
        } else {
          temMaisPaginas = false;
        }
      } catch (error) {
        console.error(`❌ Erro na página ${pagina}:`, error instanceof Error ? error.message : error);
        temMaisPaginas = false;
      }
    }

    return todasTransacoes;
  }

  // Buscar faturas de cartão de crédito
  async function buscarFaturasCartao(apiKey: string, accountId: string) {
    console.log('💳 Buscando faturas de cartão de crédito...');
    
    let todasFaturas: any[] = [];
    let pagina = 1;
    let temMaisPaginas = true;

    while (temMaisPaginas) {
      try {
        const url = `https://api.pluggy.ai/accounts/${accountId}/credit-card-invoices?page=${pagina}&pageSize=100`;

        const response = await fetch(url, {
          headers: { 'X-API-KEY': apiKey }
        });

        if (!response.ok) {
          if (response.status === 404) {
            console.log('⚠️ Conta não possui faturas ou não é cartão de crédito');
          }
          break;
        }

        const data = await response.json();
        
        if (data.results && data.results.length > 0) {
          console.log(`📄 Página ${pagina}: ${data.results.length} faturas`);

          // Para cada fatura, buscar detalhes completos
          for (const fatura of data.results) {
            try {
              const detalheUrl = `https://api.pluggy.ai/accounts/${accountId}/credit-card-invoices/${fatura.id}`;
              const detalheResponse = await fetch(detalheUrl, {
                headers: { 'X-API-KEY': apiKey }
              });

              if (detalheResponse.ok) {
                const faturaCompleta = await detalheResponse.json();
                
                if (faturaCompleta.lineItems && faturaCompleta.lineItems.length > 0) {
                  console.log(`  ✅ Fatura ${fatura.id.substring(0, 8)}...: ${faturaCompleta.lineItems.length} itens`);
                  todasFaturas.push({
                    ...faturaCompleta,
                    items: faturaCompleta.lineItems
                  });
                }
              }

              await new Promise(resolve => setTimeout(resolve, 300));
            } catch (error) {
              console.error(`❌ Erro ao buscar fatura ${fatura.id}:`, error instanceof Error ? error.message : error);
            }
          }
          
          if (data.results.length < 100) {
            temMaisPaginas = false;
          } else {
            pagina++;
          }
        } else {
          temMaisPaginas = false;
        }
      } catch (error) {
        console.error('❌ Erro ao buscar faturas:', error instanceof Error ? error.message : error);
        temMaisPaginas = false;
      }
    }

    console.log(`✅ TOTAL: ${todasFaturas.length} faturas coletadas`);
    return todasFaturas;
  }

  // Buscar todas as contas
  async function buscarTodasContas(apiKey: string, itemId: string) {
    console.log('🏦 Buscando todas as contas do item...');
    
    try {
      const response = await fetch(`https://api.pluggy.ai/accounts?itemId=${itemId}`, {
        headers: { 'X-API-KEY': apiKey }
      });

      if (!response.ok) {
        console.error(`❌ Erro ao buscar contas: status ${response.status}`);
        return [];
      }

      const data = await response.json();
      const contas = data.results || [];
      
      console.log(`✅ ${contas.length} conta(s) encontrada(s):`);
      contas.forEach((conta: any) => {
        console.log(`  - ${conta.name} (${conta.type}) - ${conta.number}`);
      });

      return contas;
    } catch (error) {
      console.error('❌ Erro ao buscar contas:', error instanceof Error ? error.message : error);
      return [];
    }
  }

  // Função principal - Coletar dados completos
  async function coletarDadosCompletos(itemId: string, apiKey: string) {
    console.log('\n🚀 ===== INICIANDO COLETA COMPLETA =====\n');
    
    const resultado = {
      sucesso: false,
      contas: [] as any[],
      transacoes: [] as any[],
      faturasCartao: [] as any[],
      estatisticas: {} as any,
      erros: [] as string[]
    };

    try {
      // 1. SINCRONIZAR DADOS
      console.log('ETAPA 1: Sincronização');
      await sincronizarItem(itemId, apiKey, 10);

      // 2. BUSCAR CONTAS
      console.log('\nETAPA 2: Buscando contas');
      resultado.contas = await buscarTodasContas(apiKey, itemId);

      if (resultado.contas.length === 0) {
        throw new Error('Nenhuma conta encontrada');
      }

      // 3. BUSCAR TRANSAÇÕES DE CADA CONTA
      console.log('\nETAPA 3: Buscando transações por conta');
      
      for (const conta of resultado.contas) {
        console.log(`\n📊 Processando: ${conta.name}`);
        
        // Transações normais
        const transacoesConta = await buscarTodasTransacoesPaginadas(apiKey, conta.id, undefined, 12);
        resultado.transacoes = [...resultado.transacoes, ...transacoesConta];

        // Se for cartão de crédito, buscar faturas
        if (conta.type === 'CREDIT' || conta.subtype === 'CREDIT_CARD') {
          console.log(`💳 Conta é cartão de crédito, buscando faturas...`);
          const faturas = await buscarFaturasCartao(apiKey, conta.id);
          resultado.faturasCartao = [...resultado.faturasCartao, ...faturas];
        }

        await new Promise(resolve => setTimeout(resolve, 1000));
      }

      // 4. BUSCAR TRANSAÇÕES GERAIS DO ITEM (backup)
      console.log('\nETAPA 4: Buscando transações gerais do item');
      const transacoesGerais = await buscarTodasTransacoesPaginadas(apiKey, undefined, itemId, 12);
      
      // Adicionar apenas transações que não existem
      const idsExistentes = new Set(resultado.transacoes.map(t => t.id));
      const novasTransacoes = transacoesGerais.filter(t => !idsExistentes.has(t.id));
      
      if (novasTransacoes.length > 0) {
        console.log(`➕ Adicionando ${novasTransacoes.length} transações extras`);
        resultado.transacoes = [...resultado.transacoes, ...novasTransacoes];
      }

      // 5. ESTATÍSTICAS
      resultado.estatisticas = {
        totalContas: resultado.contas.length,
        totalTransacoes: resultado.transacoes.length,
        totalFaturas: resultado.faturasCartao.length,
        contasCartao: resultado.contas.filter(c => c.type === 'CREDIT').length,
        periodo: {
          inicio: resultado.transacoes.length > 0 
            ? new Date(Math.min(...resultado.transacoes.map(t => new Date(t.date).getTime()))).toISOString().split('T')[0]
            : null,
          fim: resultado.transacoes.length > 0
            ? new Date(Math.max(...resultado.transacoes.map(t => new Date(t.date).getTime()))).toISOString().split('T')[0]
            : null
        }
      };

      resultado.sucesso = true;

      console.log('\n✅ ===== COLETA CONCLUÍDA =====');
      console.log(`📊 Contas: ${resultado.estatisticas.totalContas}`);
      console.log(`💰 Transações: ${resultado.estatisticas.totalTransacoes}`);
      console.log(`💳 Faturas: ${resultado.estatisticas.totalFaturas}`);
      console.log(`📅 Período: ${resultado.estatisticas.periodo.inicio} até ${resultado.estatisticas.periodo.fim}`);

    } catch (error) {
      console.error('\n❌ ERRO FATAL:', error instanceof Error ? error.message : error);
      resultado.erros.push(error instanceof Error ? error.message : 'Erro desconhecido');
    }

    return resultado;
  }

  // ===== ENDPOINT PRINCIPAL - DADOS COMPLETOS =====
  
  app.get("/api/pluggy/dados-completos/:itemId", async (req, res) => {
    const { itemId } = req.params;
    const forceRefresh = req.query.forceRefresh === 'true';

    if (!itemId) {
      return res.status(400).json({ 
        error: 'ItemId é obrigatório' 
      });
    }

    console.log(`\n🔍 Requisição recebida para buscar dados completos do item: ${itemId}`);
    if (forceRefresh) {
      console.log('🔄 Forçando refresh do cache');
    }

    try {
      const apiKey = await getPluggyApiKey(req);

      // 1. Verificar se tem cache válido (a menos que force refresh)
      if (!forceRefresh) {
        const cacheValido = await verificarCacheValido(itemId);
        
        if (cacheValido) {
          const dadosCache = await buscarDoCache(itemId, apiKey);
          
          if (dadosCache) {
            console.log('✅ Retornando dados do cache');
            return res.json({
              success: true,
              message: 'Dados do cache (atualizados há menos de 1 hora)',
              dados: {
                contas: dadosCache.contas,
                transacoes: dadosCache.transacoes,
                faturas: dadosCache.faturasCartao,
                estatisticas: dadosCache.estatisticas
              },
              fromCache: true
            });
          }
        }
      }

      // 2. Cache inválido ou não existe - buscar da API
      console.log('📡 Buscando dados da API Pluggy...');
      const dados = await coletarDadosCompletos(itemId, apiKey);

      if (!dados.sucesso) {
        return res.status(500).json({
          error: 'Falha na coleta de dados',
          detalhes: dados.erros
        });
      }

      // 3. Salvar no cache
      await salvarNoCache(itemId, dados);

      // 4. Retornar dados
      res.json({
        success: true,
        message: 'Dados coletados com sucesso da API',
        dados: {
          contas: dados.contas,
          transacoes: dados.transacoes,
          faturas: dados.faturasCartao,
          estatisticas: dados.estatisticas
        },
        fromCache: false
      });

    } catch (error) {
      console.error('❌ Erro no endpoint /api/pluggy/dados-completos:', error);
      res.status(500).json({ 
        error: 'Erro interno no servidor',
        message: error instanceof Error ? error.message : 'Erro desconhecido'
      });
    }
  });

  // ENDPOINT PARA VALIDAR TOKEN
  app.get("/api/pluggy/validar-token", async (req, res) => {
    try {
      const apiKey = await getPluggyApiKey(req);

      const response = await fetch('https://api.pluggy.ai/items', {
        headers: { 'X-API-KEY': apiKey }
      });

      if (response.ok) {
        res.json({ valido: true, mensagem: 'Token válido' });
      } else {
        res.json({ valido: false, mensagem: 'Token inválido ou expirado' });
      }

    } catch (error) {
      res.status(500).json({ 
        valido: false, 
        mensagem: error instanceof Error ? error.message : 'Erro desconhecido'
      });
    }
  });

  // ENDPOINT DE STREAMING COM PROGRESSO (Server-Sent Events)
  app.get("/api/pluggy/dados-completos-stream/:itemId", async (req, res) => {
    const { itemId } = req.params;
    const forceRefresh = req.query.forceRefresh === 'true';

    if (!itemId) {
      return res.status(400).json({ error: 'ItemId é obrigatório' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const enviarProgresso = (tipo: string, mensagem: string, dados?: any) => {
      const evento = {
        tipo,
        mensagem,
        timestamp: new Date().toISOString(),
        ...dados
      };
      res.write(`data: ${JSON.stringify(evento)}\n\n`);
    };

    try {
      enviarProgresso('inicio', `Iniciando coleta para item ${itemId.substring(0, 8)}...`);

      const apiKey = await getPluggyApiKey(req);

      // Verificar cache
      if (!forceRefresh) {
        enviarProgresso('etapa', 'Verificando cache...', { etapa: 'cache' });
        const cacheValido = await verificarCacheValido(itemId);

        if (cacheValido) {
          enviarProgresso('etapa', 'Cache válido encontrado!', { etapa: 'cache' });
          const dadosCache = await buscarDoCache(itemId, apiKey);

          if (dadosCache) {
            enviarProgresso('sucesso', 'Dados carregados do cache', {
              totalTransacoes: dadosCache.transacoes.length,
              totalFaturas: dadosCache.faturasCartao.length,
              fromCache: true,
              progresso: 100
            });

            res.write(`data: ${JSON.stringify({ tipo: 'completo', dados: dadosCache })}\n\n`);
            return res.end();
          }
        }
      }

      // Buscar da API
      enviarProgresso('etapa', 'Cache não encontrado, buscando da API...', { etapa: 'api' });

      // ETAPA 1: Sincronização
      enviarProgresso('etapa', 'Sincronizando dados do banco...', { etapa: 'sync', progresso: 20 });
      await sincronizarItem(itemId, apiKey, 10);

      // ETAPA 2: Contas
      enviarProgresso('etapa', 'Buscando contas...', { etapa: 'contas', progresso: 40 });
      const contas = await buscarTodasContas(apiKey, itemId);

      enviarProgresso('sucesso', `${contas.length} conta(s) encontrada(s)`, {
        totalContas: contas.length
      });

      // ETAPA 3: Transações
      enviarProgresso('etapa', 'Buscando transações...', { etapa: 'transacoes', progresso: 60 });
      let todasTransacoes: any[] = [];

      for (let i = 0; i < contas.length; i++) {
        const conta = contas[i];
        enviarProgresso('info', `Processando conta ${i + 1}/${contas.length}: ${conta.name}`);

        const transacoesConta = await buscarTodasTransacoesPaginadas(apiKey, conta.id, undefined, 12);
        todasTransacoes = [...todasTransacoes, ...transacoesConta];

        if (conta.type === 'CREDIT' || conta.subtype === 'CREDIT_CARD') {
          enviarProgresso('info', 'Buscando faturas de cartão...');
        }
      }

      // ETAPA 4: Transações gerais
      enviarProgresso('etapa', 'Buscando transações gerais...', { etapa: 'transacoes-gerais', progresso: 80 });
      const transacoesGerais = await buscarTodasTransacoesPaginadas(apiKey, undefined, itemId, 12);

      const idsExistentes = new Set(todasTransacoes.map(t => t.id));
      const novasTransacoes = transacoesGerais.filter(t => !idsExistentes.has(t.id));
      todasTransacoes = [...todasTransacoes, ...novasTransacoes];

      // ETAPA 5: Faturas
      enviarProgresso('etapa', 'Buscando faturas de cartão...', { etapa: 'faturas', progresso: 90 });
      let todasFaturas: any[] = [];

      for (const conta of contas) {
        if (conta.type === 'CREDIT' || conta.subtype === 'CREDIT_CARD') {
          const faturas = await buscarFaturasCartao(apiKey, conta.id);
          todasFaturas = [...todasFaturas, ...faturas];
        }
      }

      const resultado = {
        sucesso: true,
        contas,
        transacoes: todasTransacoes,
        faturasCartao: todasFaturas,
        estatisticas: {
          totalContas: contas.length,
          totalTransacoes: todasTransacoes.length,
          totalFaturas: todasFaturas.length,
          periodo: {
            inicio: todasTransacoes.length > 0
              ? new Date(Math.min(...todasTransacoes.map(t => new Date(t.date).getTime()))).toISOString().split('T')[0]
              : null,
            fim: todasTransacoes.length > 0
              ? new Date(Math.max(...todasTransacoes.map(t => new Date(t.date).getTime()))).toISOString().split('T')[0]
              : null
          }
        }
      };

      // Salvar no cache
      enviarProgresso('etapa', 'Salvando no cache...', { progresso: 95 });
      await salvarNoCache(itemId, resultado);

      // Enviar resultado final
      enviarProgresso('sucesso', 'Coleta completa!', {
        totalTransacoes: todasTransacoes.length,
        totalFaturas: todasFaturas.length,
        fromCache: false,
        progresso: 100
      });

      res.write(`data: ${JSON.stringify({ tipo: 'completo', dados: resultado })}\n\n`);
      res.end();

    } catch (error) {
      const mensagemErro = error instanceof Error ? error.message : 'Erro desconhecido';
      console.error('❌ Erro no streaming:', mensagemErro);
      enviarProgresso('erro', mensagemErro);
      res.write(`event: error\ndata: ${JSON.stringify({ tipo: 'erro', mensagem: mensagemErro })}\n\n`);
      res.end();
    }
  });

  const httpServer = createServer(app);

  return httpServer;
}
