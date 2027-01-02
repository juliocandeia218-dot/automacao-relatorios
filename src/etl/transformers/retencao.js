const XLSX = require('xlsx');
const { normalizarTexto, extrairNumero } = require('../../utils/text');

function processarRetencao(caminhoArquivo, dadosOperacional = []) {
  const wb = XLSX.readFile(caminhoArquivo);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const linhas = XLSX.utils.sheet_to_json(sheet, { defval: '' });

  if (linhas.length === 0) return [];

  const mapaEquipe = new Map();
  dadosOperacional.forEach((op) => {
    mapaEquipe.set(normalizarTexto(op.nome), {
      matricula: op.matricula,
      nome: op.nome,
    });
  });

  const resultados = [];

  for (const row of linhas) {
    const nomeBruto = String(row['NOME'] || '').trim();
    if (!nomeBruto || /^total$/i.test(nomeBruto)) continue;

    let retencaoPct = extrairNumero(row['Retenção (%)']);
    if (retencaoPct !== null && retencaoPct > 1) {
      retencaoPct = retencaoPct / 100;
    }

    const chaveNorm = normalizarTexto(nomeBruto);
    const infoOp = mapaEquipe.get(chaveNorm);

    resultados.push({
      matricula: infoOp ? infoOp.matricula : '-',
      nome: infoOp ? infoOp.nome : nomeBruto,
      retencao: retencaoPct,
      roteiroIndevido: null,
      aderenciaAgenteContas: null,
      naoFinalizadas: null,
    });
  }

  return resultados;
}

module.exports = { processarRetencao };