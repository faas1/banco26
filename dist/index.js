// server/index.ts
import express2 from "express";

// server/routes.ts
import { createServer } from "http";
async function getPluggyApiKey(req) {
  let clientId = req?.headers?.["x-pluggy-client-id"];
  let clientSecret = req?.headers?.["x-pluggy-client-secret"];
  if (!clientId || !clientSecret) {
    clientId = process.env.PLUGGY_CLIENT_ID;
    clientSecret = process.env.PLUGGY_CLIENT_SECRET;
  }
  if (!clientId || !clientSecret) {
    throw new Error("Credenciais do Pluggy n\xE3o configuradas");
  }
  const authResponse = await fetch("https://api.pluggy.ai/auth", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      clientId,
      clientSecret
    })
  });
  if (!authResponse.ok) {
    const errorData = await authResponse.json();
    console.error("Erro na autentica\xE7\xE3o Pluggy:", errorData);
    throw new Error("Falha na autentica\xE7\xE3o com Pluggy");
  }
  const { apiKey } = await authResponse.json();
  return apiKey;
}
async function registerRoutes(app2) {
  app2.post("/api/pluggy/create-item", async (req, res) => {
    try {
      const { connectorId, cpf } = req.body;
      if (!connectorId || !cpf) {
        return res.status(400).json({
          error: "connectorId e cpf s\xE3o obrigat\xF3rios"
        });
      }
      const apiKey = await getPluggyApiKey(req);
      const createItemResponse = await fetch("https://api.pluggy.ai/items", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey
        },
        body: JSON.stringify({
          connectorId: Number(connectorId),
          parameters: {
            cpf: cpf.replace(/\D/g, "")
            // Remove formatação
          },
          clientUserId: `user-${Date.now()}`
        })
      });
      if (!createItemResponse.ok) {
        const errorData = await createItemResponse.json();
        console.error("Erro ao criar item no Pluggy:", errorData);
        return res.status(createItemResponse.status).json({
          error: "Falha ao criar conex\xE3o banc\xE1ria",
          details: errorData
        });
      }
      const itemData = await createItemResponse.json();
      return res.json(itemData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/create-item:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido"
      });
    }
  });
  app2.get("/api/pluggy/item/:itemId", async (req, res) => {
    try {
      const { itemId } = req.params;
      if (!itemId) {
        return res.status(400).json({
          error: "itemId \xE9 obrigat\xF3rio"
        });
      }
      const apiKey = await getPluggyApiKey(req);
      const itemResponse = await fetch(`https://api.pluggy.ai/items/${itemId}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey
        }
      });
      if (!itemResponse.ok) {
        const errorData = await itemResponse.json();
        console.error("Erro ao buscar item no Pluggy:", errorData);
        return res.status(itemResponse.status).json({
          error: "Falha ao buscar status da conex\xE3o",
          details: errorData
        });
      }
      const itemData = await itemResponse.json();
      return res.json(itemData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/item/:itemId:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido"
      });
    }
  });
  app2.get("/api/pluggy/items", async (req, res) => {
    try {
      const apiKey = await getPluggyApiKey(req);
      const itemsResponse = await fetch("https://api.pluggy.ai/items", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey
        }
      });
      if (!itemsResponse.ok) {
        const errorData = await itemsResponse.json();
        console.error("Erro ao buscar items:", errorData);
        return res.status(itemsResponse.status).json({
          error: "Falha ao buscar items",
          details: errorData
        });
      }
      const itemsData = await itemsResponse.json();
      return res.json(itemsData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/items:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido"
      });
    }
  });
  app2.get("/api/pluggy/connect-token", async (req, res) => {
    try {
      const apiKey = await getPluggyApiKey(req);
      const connectTokenResponse = await fetch("https://api.pluggy.ai/connect_token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey
        },
        body: JSON.stringify({
          clientUserId: "demo-user-1"
        })
      });
      if (!connectTokenResponse.ok) {
        const errorData = await connectTokenResponse.json();
        console.error("Erro ao gerar Connect Token:", errorData);
        return res.status(connectTokenResponse.status).json({
          error: "Falha ao gerar Connect Token",
          details: errorData
        });
      }
      const { accessToken } = await connectTokenResponse.json();
      return res.json({ accessToken });
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/connect-token:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido"
      });
    }
  });
  app2.get("/api/pluggy/items/:itemId/accounts", async (req, res) => {
    try {
      const { itemId } = req.params;
      if (!itemId) {
        return res.status(400).json({
          error: "itemId \xE9 obrigat\xF3rio"
        });
      }
      const apiKey = await getPluggyApiKey(req);
      const accountsResponse = await fetch(`https://api.pluggy.ai/accounts?itemId=${itemId}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey
        }
      });
      if (!accountsResponse.ok) {
        const errorData = await accountsResponse.json();
        console.error("Erro ao buscar accounts:", errorData);
        return res.status(accountsResponse.status).json({
          error: "Falha ao buscar contas",
          details: errorData
        });
      }
      const accountsData = await accountsResponse.json();
      return res.json(accountsData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/items/:itemId/accounts:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido"
      });
    }
  });
  app2.get("/api/pluggy/transactions", async (req, res) => {
    try {
      const { accountId, from, to } = req.query;
      if (!accountId) {
        return res.status(400).json({
          error: "accountId \xE9 obrigat\xF3rio"
        });
      }
      const apiKey = await getPluggyApiKey(req);
      let url = `https://api.pluggy.ai/transactions?accountId=${accountId}`;
      if (from) url += `&from=${from}`;
      if (to) url += `&to=${to}`;
      const transactionsResponse = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey
        }
      });
      if (!transactionsResponse.ok) {
        const errorData = await transactionsResponse.json();
        console.error("Erro ao buscar transa\xE7\xF5es:", errorData);
        return res.status(transactionsResponse.status).json({
          error: "Falha ao buscar transa\xE7\xF5es",
          details: errorData
        });
      }
      const transactionsData = await transactionsResponse.json();
      return res.json(transactionsData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/transactions:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido"
      });
    }
  });
  app2.get("/api/pluggy/bills", async (req, res) => {
    try {
      const { accountId } = req.query;
      if (!accountId) {
        return res.status(400).json({
          error: "accountId \xE9 obrigat\xF3rio"
        });
      }
      const apiKey = await getPluggyApiKey(req);
      const billsResponse = await fetch(`https://api.pluggy.ai/bills?accountId=${accountId}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey
        }
      });
      if (!billsResponse.ok) {
        const errorData = await billsResponse.json();
        console.error("Erro ao buscar bills:", errorData);
        return res.status(billsResponse.status).json({
          error: "Falha ao buscar faturas",
          details: errorData
        });
      }
      const billsData = await billsResponse.json();
      return res.json(billsData);
    } catch (error) {
      console.error("Erro no endpoint /api/pluggy/bills:", error);
      return res.status(500).json({
        error: "Erro interno do servidor",
        message: error instanceof Error ? error.message : "Erro desconhecido"
      });
    }
  });
  const httpServer = createServer(app2);
  return httpServer;
}

// server/vite.ts
import express from "express";
import fs from "fs";
import path2 from "path";
import { createServer as createViteServer, createLogger } from "vite";

// vite.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";
var vite_config_default = defineConfig({
  plugins: [
    react(),
    runtimeErrorOverlay(),
    ...process.env.NODE_ENV !== "production" && process.env.REPL_ID !== void 0 ? [
      await import("@replit/vite-plugin-cartographer").then(
        (m) => m.cartographer()
      ),
      await import("@replit/vite-plugin-dev-banner").then(
        (m) => m.devBanner()
      )
    ] : []
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets")
    }
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true
  },
  server: {
    host: "0.0.0.0",
    port: 5e3,
    strictPort: true,
    hmr: {
      clientPort: 443,
      protocol: "wss"
    },
    fs: {
      strict: true,
      deny: ["**/.*"]
    }
  }
});

// server/vite.ts
import { nanoid } from "nanoid";
var viteLogger = createLogger();
function log(message, source = "express") {
  const formattedTime = (/* @__PURE__ */ new Date()).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true
  });
  console.log(`${formattedTime} [${source}] ${message}`);
}
async function setupVite(app2, server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true
  };
  const vite = await createViteServer({
    ...vite_config_default,
    configFile: false,
    customLogger: {
      ...viteLogger,
      error: (msg, options) => {
        viteLogger.error(msg, options);
        process.exit(1);
      }
    },
    server: serverOptions,
    appType: "custom"
  });
  app2.use(vite.middlewares);
  app2.use("*", async (req, res, next) => {
    const url = req.originalUrl;
    try {
      const clientTemplate = path2.resolve(
        import.meta.dirname,
        "..",
        "client",
        "index.html"
      );
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e);
      next(e);
    }
  });
}
function serveStatic(app2) {
  const distPath = path2.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }
  app2.use(express.static(distPath));
  app2.use("*", (_req, res) => {
    res.sendFile(path2.resolve(distPath, "index.html"));
  });
}

// server/index.ts
var app = express2();
app.use(express2.json());
app.use(express2.urlencoded({ extended: false }));
app.use((req, res, next) => {
  const start = Date.now();
  const path3 = req.path;
  let capturedJsonResponse = void 0;
  const originalResJson = res.json;
  res.json = function(bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };
  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path3.startsWith("/api")) {
      let logLine = `${req.method} ${path3} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }
      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "\u2026";
      }
      log(logLine);
    }
  });
  next();
});
(async () => {
  const server = await registerRoutes(app);
  app.use((err, _req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";
    res.status(status).json({ message });
    throw err;
  });
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }
  const port = parseInt(process.env.PORT || "5000", 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true
  }, () => {
    log(`serving on port ${port}`);
  });
})();
