#!/usr/bin/env node
/**
 * Gera fiscal-data/fiscal-dataset.json — base fiscal completa usada pelo app.
 *
 * Conteúdo:
 *   - Nomenclatura NCM completa (capítulos, posições, subposições, itens e subitens)
 *   - TIPI (alíquotas de IPI, incluindo Ex)
 *   - TEC (Imposto de Importação aplicado pelo Brasil, marcação BK/BIT)
 *   - PIS/COFINS: NCMs com tratamento diferenciado (monofásico, alíquota zero, suspensão...) — Tabelas SPED 4.3.10 a 4.3.17
 *   - CEST x NCM (Convênio ICMS 142/2018) — tabela mantida pela OCA (Odoo Community Association, l10n-brazil)
 *
 * Fontes:
 *   1. NCM: Portal Único Siscomex (JSON oficial). Se o portal não responder, usa o espelho abaixo.
 *   2. Espelho mantido em domínio público, atualizado automaticamente a partir dos arquivos oficiais
 *      (Siscomex, Receita Federal/TIPI, Camex/TEC, SPED): github.com/davezant/imposto-produtos-brasil
 *
 * Uso:
 *   node scripts/update-fiscal-data.mjs                 -> baixa as fontes da internet
 *   node scripts/update-fiscal-data.mjs --local <pasta> -> lê de um clone local do espelho
 *   node scripts/update-fiscal-data.mjs --no-siscomex   -> não tenta o portal oficial
 *   node scripts/update-fiscal-data.mjs --cest-file <csv> -> usa um CSV CEST local
 */
import fs from 'node:fs';
import path from 'node:path';

const MIRROR = 'https://raw.githubusercontent.com/davezant/imposto-produtos-brasil/main';
const SISCOMEX_NCM_URL =
  'https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json?perfil=PUBLICO';
const CEST_URL =
  'https://raw.githubusercontent.com/OCA/l10n-brazil/18.0/l10n_br_fiscal/data/l10n_br_fiscal.cest.csv';
const OUT_FILE = path.resolve(process.cwd(), 'fiscal-data', 'fiscal-dataset.json');

const args = process.argv.slice(2);
const localIdx = args.indexOf('--local');
const LOCAL_DIR = localIdx >= 0 ? path.resolve(args[localIdx + 1]) : null;
const cestIdx = args.indexOf('--cest-file');
const CEST_FILE = cestIdx >= 0 ? path.resolve(args[cestIdx + 1]) : null;
const TRY_SISCOMEX = !args.includes('--no-siscomex');

async function readSource(relPath) {
  if (LOCAL_DIR) return fs.readFileSync(path.join(LOCAL_DIR, relPath), 'utf-8');
  const res = await fetch(`${MIRROR}/${relPath}`);
  if (!res.ok) throw new Error(`Falha ao baixar ${relPath}: HTTP ${res.status}`);
  return res.text();
}

/** Parser CSV (RFC 4180): vírgula, aspas duplas, quebras de linha dentro de aspas. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.length > 1 || r[0] !== '');
  return body.map((r) => Object.fromEntries(header.map((h, idx) => [h.trim(), (r[idx] ?? '').trim()])));
}

const digits = (s) => String(s || '').replace(/\D/g, '');
const brDateToIso = (s) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s || '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : String(s || '').trim();
};
const pct = (frac) => {
  if (frac === '' || frac == null) return null;
  if (String(frac).toUpperCase() === 'NT') return 'NT';
  const n = Number(frac);
  return Number.isFinite(n) ? Math.round(n * 10000) / 100 : null;
};

async function loadSiscomexNcm() {
  if (!TRY_SISCOMEX) return null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 30000);
    const res = await fetch(SISCOMEX_NCM_URL, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!Array.isArray(json?.Nomenclaturas) || json.Nomenclaturas.length < 10000) {
      throw new Error('formato inesperado');
    }
    const nodes = json.Nomenclaturas.map((n) => [
      digits(n.Codigo),
      String(n.Descricao || '').trim(),
      brDateToIso(n.Data_Inicio),
    ]);
    return {
      nodes,
      vigencia: String(json.Data_Ultima_Atualizacao_NCM || ''),
      ato: String(json.Ato || ''),
      fonte: 'Portal Único Siscomex (download direto)',
    };
  } catch (err) {
    console.warn(`[NCM] Portal Siscomex indisponível (${err.message}); usando espelho.`);
    return null;
  }
}

async function main() {
  const manifest = JSON.parse(await readSource('manifest.json'));
  const refs = manifest.referencias || {};

  // ---------- NCM ----------
  let ncm = await loadSiscomexNcm();
  if (!ncm) {
    const nodes = [];
    for (const group of Object.values(manifest['index-ncm'])) {
      for (const rel of Object.values(group)) {
        for (const r of parseCsv(await readSource(rel))) {
          if (r.data_fim) continue; // só vigentes
          nodes.push([digits(r.codigo_ncm), r.descricao, r.data_inicio]);
        }
      }
    }
    ncm = {
      nodes,
      vigencia: refs.NCM?.observacao || '',
      ato: refs.NCM?.resolucao || '',
      fonte: 'Espelho da tabela oficial do Portal Único Siscomex',
    };
  }
  ncm.nodes.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  // ---------- TIPI ----------
  const tipi = {}; // code -> { r: rate|'NT', ex?: [[ex, rate, desc]] }
  for (const rel of Object.values(manifest['index-tipi'])) {
    for (const r of parseCsv(await readSource(rel))) {
      const code = digits(r.codigo_ncm);
      const entry = (tipi[code] ||= {});
      const rate = pct(r.aliquota);
      if (!r.ex) entry.r = rate;
      else (entry.ex ||= []).push([r.ex, rate, r.descricao_ex]);
    }
  }

  // ---------- TEC ----------
  const tec = {}; // code -> [iiAplicado, tecMercosul, 'BK'|'BIT'|'']
  for (const rel of Object.values(manifest['index-tec'])) {
    for (const r of parseCsv(await readSource(rel))) {
      tec[digits(r.codigo_ncm)] = [pct(r.aliquota), pct(r.aliquota_tec_mercosul), r.bit_bk || ''];
    }
  }

  // ---------- PIS/COFINS (tratamentos por NCM) ----------
  const pisCofins = [];
  const pcFile = manifest['relacao-pis_cofins']?.excecoes;
  if (pcFile) {
    for (const r of parseCsv(await readSource(pcFile))) {
      if (!r.ncm_prefixo) continue;
      if (r.vigencia_fim && r.vigencia_fim < new Date().toISOString().slice(0, 10)) continue;
      pisCofins.push({
        p: digits(r.ncm_prefixo),
        ex: r.ncm_ex || undefined,
        t: r.tipo,
        cst: r.cst,
        tab: r.tabela_sped,
        d: r.descricao,
        pis: pct(r.aliquota_pis),
        cof: pct(r.aliquota_cofins),
        un: r.unidade || undefined,
        ini: r.vigencia_inicio || undefined,
      });
    }
  }

  // ---------- CEST (Convênio ICMS 142/2018) ----------
  const cestText = CEST_FILE
    ? fs.readFileSync(CEST_FILE, 'utf-8')
    : await fetch(CEST_URL).then((r) => {
        if (!r.ok) throw new Error(`Falha ao baixar tabela CEST: HTTP ${r.status}`);
        return r.text();
      });
  const cest = parseCsv(cestText)
    .map((r) => [
      r.code,
      r.name,
      String(r.ncms || '')
        .split(',')
        .map((n) => digits(n))
        .filter(Boolean),
    ])
    .filter((c) => /^\d{2}\.\d{3}\.\d{2}$/.test(c[0]));

  const dataset = {
    schema: 1,
    generatedAt: new Date().toISOString(),
    meta: {
      ncm: { vigencia: ncm.vigencia, ato: ncm.ato, fonte: ncm.fonte },
      tipi: {
        ato: refs.aliquotas?.federal?.TIPI?.resolucao || 'Decreto nº 11.158/2022 (TIPI)',
        atualizadoEm: refs.aliquotas?.federal?.TIPI?.ultima_atualizacao || '',
        fonte: 'Receita Federal — TIPI (tipi.xlsx)',
      },
      tec: {
        ato: refs.aliquotas?.federal?.TEC?.resolucao || 'Resolução Gecex nº 272/2021 (TEC)',
        atualizadoEm: refs.aliquotas?.federal?.TEC?.ultima_atualizacao || '',
        fonte: 'Camex/MDIC — TEC',
      },
      pisCofins: {
        atualizadoEm: refs.aliquotas?.federal?.['PIS/COFINS']?.ultima_atualizacao || '',
        fonte: 'SPED — Tabelas 4.3.10 a 4.3.17 (EFD-Contribuições)',
      },
      cest: { fonte: 'Convênio ICMS 142/2018 — tabela CEST x NCM da OCA (github.com/OCA/l10n-brazil)' },
      espelho: 'github.com/davezant/imposto-produtos-brasil (domínio público)',
    },
    nodes: ncm.nodes,
    tipi,
    tec,
    pisCofins,
    cest,
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(dataset));
  const leaves = ncm.nodes.filter((n) => n[0].length === 8).length;
  console.log(
    `OK: ${ncm.nodes.length} nós NCM (${leaves} códigos de 8 dígitos), ${Object.keys(tipi).length} TIPI, ` +
      `${Object.keys(tec).length} TEC, ${pisCofins.length} regras PIS/COFINS, ${cest.length} CEST -> ${path.relative(process.cwd(), OUT_FILE)} ` +
      `(${(fs.statSync(OUT_FILE).size / 1024 / 1024).toFixed(2)} MB)`
  );
}

main().catch((err) => {
  console.error('Falha na atualização da base fiscal:', err);
  process.exit(1);
});
