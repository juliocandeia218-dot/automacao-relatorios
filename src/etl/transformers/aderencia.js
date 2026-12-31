const XLSX = require('xlsx');

function normalizarTexto(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function extrairNumero(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'number') return valor;
  const limpo = String(valor).replace('%', '').replace(',', '.').trim();
  const num = Number(limpo);
  return Number.isNaN(num) ? null : num;
}

function processarAderencia(caminhoArquivo, dadosOperacional = []) {
  const wb = XLSX.readFile(caminhoArquivo);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const linhas = XLSX.utils.sheet_to_json(sheet, { defval: '' });

  if (linhas.length === 0) return [];

  const chaves = Object.keys(linhas[0]);
  const colNome =
    chaves.find((k) => /nome[_\s]*operador|operador|colaborador|nome/i.test(k)) ||
    chaves[0];
  const colAderente =
    chaves.find((k) => /aderente|ader[eê]ncia/i.test(k)) || chaves[4];

  // Mapa rápido nome -> { matricula, nome } usando a base Operacional
  const mapaEquipe = new Map();
  dadosOperacional.forEach((op) => {
    mapaEquipe.set(normalizarTexto(op.nome), {
      matricula: op.matricula,
      nome: op.nome,
    });
  });

  const resultados = [];

  for (const row of linhas) {
    const nomeBruto = String(row[colNome] || '').trim();
if (!nomeBruto || /^total$/i.test(nomeBruto) || /^filtros aplicados/i.test(nomeBruto)) {
      continue;
    }
    let aderenciaPct = colAderente ? extrairNumero(row[colAderente]) : null;
    if (aderenciaPct !== null && aderenciaPct > 1) {
      aderenciaPct = aderenciaPct / 100;
    }

    const chaveNorm = normalizarTexto(nomeBruto);
    const infoOp = mapaEquipe.get(chaveNorm);

    resultados.push({
      matricula: infoOp ? infoOp.matricula : '-',
      nome: infoOp ? infoOp.nome : nomeBruto,
      aderenciaAgenteContas: aderenciaPct,
    });
  }

  return resultados;
}

module.exports = { processarAderencia };