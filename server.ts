import express, { Request, Response, NextFunction } from "express";
import path from "path";
import fs from "fs";
import zlib from "zlib";
import { spawn } from "child_process";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import {
  buildNcmIndex,
  FiscalDataset,
  getNcmInfo,
  NcmIndex,
  onlyDigits,
} from "./src/engines/ncmEngine";
import { setFiscalIndex } from "./src/data/fiscalStore";
import { analyzeNfeAccessKeyWithoutXml, parseNfeXml } from "./src/engines/xmlParserEngine";
import { CnpjLookupResult, FavoriteNcm, TaxRegime, WorkspacePersistenceData } from "./types";

// Carrega .env / .env.local (GEMINI_API_KEY, GEMINI_MODEL, PORT), se existirem
for (const envFile of [".env.local", ".env"]) {
  try {
    (process as any).loadEnvFile?.(path.resolve(process.cwd(), envFile));
  } catch {
    // arquivo ausente: segue sem ele
  }
}

const IS_PRODUCTION = process.env.NODE_ENV === "production" || /server\.cjs$/.test(process.argv[1] || "");
const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: "4mb" }));

// ==========================================
// 1. Limite de requisições por IP
// ==========================================
interface RateBucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(maxRequests: number, windowMs: number, message: string) {
  const buckets = new Map<string, RateBucket>();
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const bucket = buckets.get(ip);
    if (!bucket || now > bucket.resetAt) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) return res.status(429).json({ error: message });
    bucket.count += 1;
    return next();
  };
}

app.use("/api", createRateLimiter(240, 60_000, "Muitas requisições por minuto. Aguarde alguns instantes."));
const aiRateLimiter = createRateLimiter(15, 60_000, "Limite de sugestões por IA por minuto atingido.");

// ==========================================
// 2. Base fiscal (NCM + TIPI + TEC + PIS/COFINS + CEST)
// ==========================================
const DATASET_FILE = path.resolve(process.cwd(), "fiscal-data", "fiscal-dataset.json");

let fiscal: { index: NcmIndex; raw: Buffer; gzip: Buffer; etag: string } | null = null;

function loadFiscalDataset(): void {
  const raw = fs.readFileSync(DATASET_FILE);
  const dataset = JSON.parse(raw.toString("utf-8")) as FiscalDataset;
  const index = buildNcmIndex(dataset);
  fiscal = {
    index,
    raw,
    gzip: zlib.gzipSync(raw, { level: 9 }),
    etag: `"${dataset.generatedAt}"`,
  };
  setFiscalIndex(index);
  console.log(
    `[base fiscal] ${index.leaves.length} NCMs de 8 dígitos — ${dataset.meta.ncm.vigencia} (${dataset.meta.ncm.ato})`
  );
}

try {
  loadFiscalDataset();
} catch (err) {
  console.error(
    `[base fiscal] Não foi possível carregar ${DATASET_FILE}. Rode "npm run update-data".`,
    err
  );
}

app.get("/api/fiscal-dataset", (req, res) => {
  if (!fiscal) return res.status(503).json({ error: "Base fiscal não carregada no servidor." });
  res.setHeader("ETag", fiscal.etag);
  res.setHeader("Cache-Control", "no-cache");
  if (req.headers["if-none-match"] === fiscal.etag) return res.status(304).end();
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (String(req.headers["accept-encoding"] || "").includes("gzip")) {
    res.setHeader("Content-Encoding", "gzip");
    return res.end(fiscal.gzip);
  }
  return res.end(fiscal.raw);
});

app.get("/api/fiscal-meta", (_req, res) => {
  if (!fiscal) return res.status(503).json({ error: "Base fiscal não carregada." });
  const ds = fiscal.index.dataset;
  const ageDays = Math.floor((Date.now() - new Date(ds.generatedAt).getTime()) / 86_400_000);
  res.json({
    generatedAt: ds.generatedAt,
    ageDays,
    meta: ds.meta,
    counts: {
      ncm8: fiscal.index.leaves.length,
      tipi: Object.keys(ds.tipi).length,
      tec: Object.keys(ds.tec).length,
      pisCofins: ds.pisCofins.length,
      cest: ds.cest?.length || 0,
    },
    updateRunning,
  });
});

// Atualização da base a partir das fontes oficiais (roda scripts/update-fiscal-data.mjs)
let updateRunning = false;
app.post("/api/fiscal-data/update", (_req, res) => {
  if (updateRunning) return res.status(409).json({ error: "Atualização já em andamento." });
  updateRunning = true;
  const script = path.resolve(process.cwd(), "scripts", "update-fiscal-data.mjs");
  const child = spawn(process.execPath, [script], { cwd: process.cwd() });
  let log = "";
  child.stdout.on("data", (d) => (log += d.toString()));
  child.stderr.on("data", (d) => (log += d.toString()));
  const timer = setTimeout(() => child.kill(), 5 * 60_000);
  child.on("close", (code) => {
    clearTimeout(timer);
    updateRunning = false;
    if (code !== 0) {
      return res.status(502).json({ error: "Falha ao atualizar a base fiscal.", log: log.slice(-2000) });
    }
    try {
      loadFiscalDataset();
      res.json({ ok: true, log: log.slice(-2000), generatedAt: fiscal?.index.dataset.generatedAt });
    } catch (err: any) {
      res.status(500).json({ error: `Base baixada, mas não foi possível carregá-la: ${err?.message}` });
    }
  });
});

// ==========================================
// 3. Persistência do workspace (favoritos, histórico, clientes, parâmetros)
// ==========================================
const DATA_DIR = path.resolve(process.cwd(), "data");
const WORKSPACE_FILE = path.join(DATA_DIR, "detecta_workspace.json");

function createDefaultWorkspace(): WorkspacePersistenceData {
  return {
    favorites: [],
    ncmHistory: [],
    cfopConsultations: [],
    savedClients: [],
    companyParams: {
      companyName: "Detecta Manutenção Industrial Ltda.",
      cnpj: "",
      city: "Santos Dumont",
      state: "MG",
      defaultRegime: TaxRegime.REAL,
      defaultIcmsInternalMg: 18,
      defaultSimplesDasRate: 9.5,
    },
    savedReports: [],
    updatedAt: Date.now(),
  };
}

/** Aceita favoritos no formato antigo (objeto de classificação completo) e no novo. */
function normalizeFavorites(list: unknown): FavoriteNcm[] {
  if (!Array.isArray(list)) return [];
  const out: FavoriteNcm[] = [];
  for (const f of list as any[]) {
    const digits = onlyDigits(f?.code || "");
    if (digits.length !== 8) continue;
    const info = fiscal ? getNcmInfo(fiscal.index, digits) : null;
    out.push({
      code: info?.formatted || f.code,
      description: String(f.description || info?.fullDescription || f.officialDescription || ""),
      note: typeof f.note === "string" ? f.note.slice(0, 300) : undefined,
      addedAt: Number(f.addedAt || Date.now()),
    });
  }
  return out.slice(0, 300);
}

function readWorkspace(): WorkspacePersistenceData {
  try {
    if (!fs.existsSync(WORKSPACE_FILE)) return createDefaultWorkspace();
    const parsed = JSON.parse(fs.readFileSync(WORKSPACE_FILE, "utf-8"));
    const defaults = createDefaultWorkspace();
    return {
      ...defaults,
      ...parsed,
      companyParams: { ...defaults.companyParams, ...(parsed.companyParams || {}) },
      favorites: normalizeFavorites(parsed.favorites),
      ncmHistory: Array.isArray(parsed.ncmHistory) ? parsed.ncmHistory : [],
      cfopConsultations: Array.isArray(parsed.cfopConsultations) ? parsed.cfopConsultations : [],
      savedClients: Array.isArray(parsed.savedClients) ? parsed.savedClients : [],
      savedReports: Array.isArray(parsed.savedReports) ? parsed.savedReports : [],
    };
  } catch {
    return createDefaultWorkspace();
  }
}

function writeWorkspace(data: WorkspacePersistenceData): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${WORKSPACE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify({ ...data, updatedAt: Date.now() }, null, 2), "utf-8");
  fs.renameSync(tmpFile, WORKSPACE_FILE);
}

function mergeWorkspace(current: WorkspacePersistenceData, body: any, cap: boolean): WorkspacePersistenceData {
  const take = <T,>(arr: unknown, fallback: T[], max: number): T[] =>
    Array.isArray(arr) ? (cap ? (arr as T[]).slice(0, max) : (arr as T[])) : fallback;
  return {
    favorites: Array.isArray(body.favorites) ? normalizeFavorites(body.favorites) : current.favorites,
    ncmHistory: take(body.ncmHistory, current.ncmHistory, 100),
    cfopConsultations: take(body.cfopConsultations, current.cfopConsultations, 100),
    savedClients: take(body.savedClients, current.savedClients, 200),
    companyParams:
      body.companyParams && typeof body.companyParams === "object"
        ? { ...current.companyParams, ...body.companyParams }
        : current.companyParams,
    savedReports: take(body.savedReports, current.savedReports, 100),
    updatedAt: Date.now(),
  };
}

app.get("/api/workspace", (_req, res) => res.json(readWorkspace()));

app.put("/api/workspace", (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object") {
      return res.status(400).json({ error: "Payload inválido para persistência." });
    }
    const updated = mergeWorkspace(readWorkspace(), req.body, true);
    writeWorkspace(updated);
    res.json(updated);
  } catch {
    res.status(500).json({ error: "Erro ao salvar dados no servidor." });
  }
});

app.get("/api/workspace/export", (_req, res) => {
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="detecta-ncm-backup-${new Date().toISOString().slice(0, 10)}.json"`
  );
  res.json({ schemaVersion: 3, exportedAt: new Date().toISOString(), data: readWorkspace() });
});

app.post("/api/workspace/import", (req, res) => {
  try {
    const payload = req.body?.data || req.body;
    if (!payload || typeof payload !== "object") {
      return res.status(400).json({ error: "Arquivo de backup inválido." });
    }
    const merged = mergeWorkspace(readWorkspace(), payload, false);
    writeWorkspace(merged);
    res.json(merged);
  } catch {
    res.status(500).json({ error: "Falha ao restaurar backup." });
  }
});

// ==========================================
// 4. Sugestão por IA (opcional) — só devolve códigos que existem na NCM vigente
// ==========================================
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
let aiClient: GoogleGenAI | null = null;
const aiCache = new Map<string, { at: number; value: unknown }>();

function getAi(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  if (!aiClient) aiClient = new GoogleGenAI({ apiKey: key });
  return aiClient;
}

app.get("/api/ai-status", (_req, res) => {
  res.json({ enabled: Boolean(process.env.GEMINI_API_KEY), model: GEMINI_MODEL });
});

const AI_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      code: { type: Type.STRING, description: "Código NCM de 8 dígitos (ex.: 8454.90.90)" },
      reasoning: {
        type: Type.STRING,
        description: "Justificativa objetiva: RGI aplicada, Nota de Seção/Capítulo, função e material",
      },
      doubts: { type: Type.ARRAY, items: { type: Type.STRING }, description: "O que pode mudar a classificação" },
    },
    required: ["code", "reasoning"],
  },
};

app.post("/api/ai-suggest", aiRateLimiter, async (req, res) => {
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
  if (description.length < 4 || description.length > 1500) {
    return res.status(400).json({ error: "Descreva o item (entre 4 e 1500 caracteres)." });
  }
  const ai = getAi();
  if (!ai) return res.status(503).json({ error: "Sugestão por IA desativada: configure GEMINI_API_KEY no servidor." });
  if (!fiscal) return res.status(503).json({ error: "Base fiscal não carregada." });

  const cacheKey = description.toLowerCase();
  const cached = aiCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 30 * 60_000) return res.json(cached.value);

  const prompt = `Você é especialista em classificação fiscal NCM/SH (Brasil) para peças e equipamentos industriais.
Item a classificar: """${description}"""

Regras:
- Sugira até 4 códigos NCM de 8 dígitos, do mais provável ao menos provável.
- Aplique as RGI, as Notas de Seção (ex.: Nota 2 da Seção XV e da Seção XVI) e as Notas de Capítulo.
- Não invente códigos nem alíquotas. Se faltar informação (material, função, máquina de destino, potência), diga em "doubts".`;

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: { responseMimeType: "application/json", responseSchema: AI_SCHEMA },
    });
    const parsed = JSON.parse(response.text || "[]");
    const suggestions: Array<{ code: string; reasoning: string; doubts: string[]; info: unknown }> = [];
    const discarded: string[] = [];
    for (const s of Array.isArray(parsed) ? parsed : []) {
      const digits = onlyDigits(s?.code || "");
      const info = digits.length === 8 ? getNcmInfo(fiscal.index, digits) : null;
      if (!info) {
        if (s?.code) discarded.push(String(s.code));
        continue;
      }
      if (suggestions.some((x) => (x.info as any).code === info.code)) continue;
      suggestions.push({
        code: info.formatted,
        reasoning: String(s.reasoning || ""),
        doubts: Array.isArray(s.doubts) ? s.doubts.map(String) : [],
        info,
      });
    }
    const value = { suggestions, discarded, model: GEMINI_MODEL };
    aiCache.set(cacheKey, { at: Date.now(), value });
    if (aiCache.size > 300) aiCache.delete(aiCache.keys().next().value as string);
    res.json(value);
  } catch (err: any) {
    res.status(502).json({ error: `Falha na consulta à IA (${GEMINI_MODEL}): ${err?.message || "erro desconhecido"}` });
  }
});

// ==========================================
// 5. Conferência de NF-e (XML) ou chave de acesso
// ==========================================
app.post("/api/analyze-document", (req, res) => {
  try {
    const xmlContent = typeof req.body?.xmlContent === "string" ? req.body.xmlContent : "";
    const nfKey = typeof req.body?.nfKey === "string" ? req.body.nfKey : "";
    if (xmlContent.trim()) {
      if (xmlContent.length > 3 * 1024 * 1024) {
        return res.status(413).json({ error: "Arquivo XML excede o limite de 3 MB." });
      }
      return res.json(parseNfeXml(xmlContent, fiscal?.index || null));
    }
    if (nfKey.trim()) return res.json(analyzeNfeAccessKeyWithoutXml(nfKey));
    return res.status(400).json({ error: "Informe o XML da NF-e ou a chave de acesso de 44 dígitos." });
  } catch {
    res.status(500).json({ error: "Erro ao processar documento fiscal." });
  }
});

// ==========================================
// 6. Consulta de CNPJ (bases públicas, sem IA)
// ==========================================
function isValidCnpjCheckDigits(cnpj: string): boolean {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1+$/.test(cnpj)) return false;
  const calc = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cnpj[i]) * weights[i];
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return calc(12) === Number(cnpj[12]) && calc(13) === Number(cnpj[13]);
}

async function fetchJsonWithTimeout(url: string, ms = 4500): Promise<any | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), ms);
  try {
    const r = await fetch(url, { signal: controller.signal });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

app.post("/api/lookup-cnpj", async (req, res) => {
  const cnpjClean = String(req.body?.cnpj || "").replace(/\D/g, "");
  if (!isValidCnpjCheckDigits(cnpjClean)) {
    return res.status(400).json({ error: "CNPJ inválido. Verifique os 14 dígitos informados." });
  }
  const consultedAt = new Date().toISOString();
  const sources: Array<[string, string]> = [
    [`https://brasilapi.com.br/api/cnpj/v1/${cnpjClean}`, "BrasilAPI / Receita Federal (dados cadastrais públicos)"],
    [`https://minhareceita.org/${cnpjClean}`, "MinhaReceita / Receita Federal"],
  ];
  for (const [url, source] of sources) {
    const data = await fetchJsonWithTimeout(url);
    if (!data?.razao_social) continue;
    const ies = Array.isArray(data.inscricoes_estaduais) ? data.inscricoes_estaduais : [];
    const activeIe = ies.find((ie: any) => ie.ativo) || ies[0];
    const ie = activeIe?.inscricao_estadual ? String(activeIe.inscricao_estadual) : undefined;
    const result: CnpjLookupResult = {
      cnpj: cnpjClean,
      razaoSocial: String(data.razao_social),
      nomeFantasia: data.nome_fantasia ? String(data.nome_fantasia) : undefined,
      uf: String(data.uf || ""),
      municipio: data.municipio ? String(data.municipio) : undefined,
      situacaoCadastral: data.descricao_situacao_cadastral ? String(data.descricao_situacao_cadastral) : "Não informada",
      cnaeCodigo: data.cnae_fiscal ? String(data.cnae_fiscal) : undefined,
      cnaeDescricao: data.cnae_fiscal_descricao ? String(data.cnae_fiscal_descricao) : undefined,
      inscricaoEstadual: ie,
      ieStatus: ie ? "confirmada_api" : "nao_confirmada_requer_validacao_manual",
      contributorIndicator: ie ? "contribuinte_confirmado" : "pendente_confirmacao_manual",
      source,
      consultedAt,
      manualConfirmationMessage: ie
        ? "Inscrição Estadual localizada na resposta da API. Confirmar situação habilitada no SINTEGRA/CCC antes da emissão."
        : "A base federal (CNPJ/CNAE) não confirma Inscrição Estadual nem condição de contribuinte de ICMS. Consulte o SINTEGRA ou o CCC.",
    };
    return res.json(result);
  }
  return res.status(404).json({
    error:
      "Não foi possível obter os dados do CNPJ nas bases públicas (BrasilAPI / MinhaReceita). Preencha manualmente após conferir o Comprovante de Inscrição da RFB e o SINTEGRA/CCC.",
  });
});

app.get("/api/health", (_req, res) => res.json({ status: "ok", fiscalLoaded: Boolean(fiscal) }));

// ==========================================
// 7. Front-end
// ==========================================
async function startServer() {
  if (!IS_PRODUCTION) {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*all", (_req, res) => res.sendFile(path.join(distPath, "index.html")));
  }
  app.listen(PORT, "0.0.0.0", () => console.log(`Servidor em http://localhost:${PORT}`));
}

startServer();
