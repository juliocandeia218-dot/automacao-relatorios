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

function processarNaoFinalizadas(caminhoArquivo, dadosOperacional = []) {
  const wb = XLSX.readFile(caminhoArquivo);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  // header: 1 lê como matriz de arrays para lidar com o cabeçalho duplo do Power BI (linhas 1 e 2)
  const linhas = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

  if (linhas.length < 3) return [];

  // Encontra a coluna do "Total" na Linha 1 (ex.: coluna G, índice 6)
  const linha1 = linhas[0] || [];
  let idxTotal = linha1.findIndex((c) => /^total$/i.test(String(c || '').trim()));
  if (idxTotal === -1) {
    idxTotal = 6; // fallback: Coluna G
  }

  // Encontra a coluna do "NOME" na Linha 2 (ex.: coluna B, índice 1)
  const linha2 = linhas[1] || [];
  let idxNome = linha2.findIndex((c) => /^nome$/i.test(String(c || '').trim()));
  if (idxNome === -1) {
    idxNome = 1; // fallback: Coluna B
  }

  // Mapa rápido nome -> { matricula, nome } usando a base Operacional
  const mapaEquipe = new Map();
  dadosOperacional.forEach((op) => {
    mapaEquipe.set(normalizarTexto(op.nome), {
      matricula: op.matricula,
      nome: op.nome,
    });
  });

  const resultados = [];

  for (let i = 2; i < linhas.length; i++) {
    const row = linhas[i];
    if (!row || row.length === 0) continue;

    const colA = String(row[0] || '').trim();
    const nomeBruto = String(row[idxNome] || '').trim();

    // Ignora linha de rodapé "Total", "Filtros aplicados:" e o subtotal do supervisor
    if (/^total$/i.test(colA) || /^filtros\s+aplicados/i.test(colA)) continue;
    if (!nomeBruto || /^total$/i.test(nomeBruto)) continue;

    let nfPct = extrairNumero(row[idxTotal]);
    if (nfPct !== null && nfPct > 1) {
      nfPct = nfPct / 100;
    }

    const chaveNorm = normalizarTexto(nomeBruto);
    const infoOp = mapaEquipe.get(chaveNorm);

    resultados.push({
      matricula: infoOp ? infoOp.matricula : '-',
      nome: infoOp ? infoOp.nome : nomeBruto,
      naoFinalizadas: nfPct,
    });
  }

  return resultados;
}

module.exports = { processarNaoFinalizadas };