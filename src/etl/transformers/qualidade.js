const XLSX = require('xlsx');

function normalizarNome(nome) {
  return String(nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function parsePercentual(valor) {
  if (valor === null || valor === undefined || valor === '' || valor === '--') return null;
  if (typeof valor === 'number') {
    return valor > 1 ? valor / 100 : valor;
  }
  const limpo = String(valor).replace('%', '').replace(/\./g, '').replace(',', '.').trim();
  const num = Number(limpo);
  if (Number.isNaN(num)) return null;
  return num > 1 ? num / 100 : num;
}

function processarQualidade(caminhoArquivo, dadosOperacional = [], metas = {}) {
  const metaDesconexao = metas.desconexao ?? 0.012; // <= 1,2%
  const metaNps = metas.nps ?? 0.43; // >= 43%
  const metaTransferencia = metas.transferencia ?? 0.80; // >= 80%

  // Mapa para puxar matrícula pelo nome (vindo do Operacional)
  const mapaMatriculas = new Map();
  dadosOperacional.forEach((op) => {
    if (op.nome && op.matricula) {
      mapaMatriculas.set(normalizarNome(op.nome), op.matricula);
    }
  });

  const workbook = XLSX.readFile(caminhoArquivo);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const linhas = XLSX.utils.sheet_to_json(sheet, { defval: null });

  if (linhas.length === 0) return [];

  const colunas = Object.keys(linhas[0]);
  // Prioridade estrita para "Operador" (Coluna B)
  const colNome =
    colunas.find((c) => /operador/i.test(c)) ||
    colunas.find((c) => /nome/i.test(c)) ||
    colunas[1];
  const colDesconexao = colunas.find((c) => /desconex/i.test(c));
  const colNps = colunas.find((c) => /\bnps\b/i.test(c));
  const colTransf = colunas.find((c) => /transf/i.test(c));

  return linhas
    .filter((row) => {
      const nome = String(row[colNome] || '').trim();
      if (!nome) return false;
      if (/^total$/i.test(nome)) return false; // ignora a linha 2 ("Total")
      return true;
    })
    .map((row) => {
      const nomeBruto = String(row[colNome]).trim();
      const nomeNorm = normalizarNome(nomeBruto);
      const matricula = mapaMatriculas.get(nomeNorm) || '';

      // 1. Desconexão (<= 1,2%)
      const desconexaoPct = colDesconexao ? parsePercentual(row[colDesconexao]) : null;
      const statusDesconexao =
        desconexaoPct === null
          ? 'Sem dados'
          : desconexaoPct <= metaDesconexao
          ? 'Bateu'
          : 'Fora';

      // 2. NPS (>= 43%)
      const npsPct = colNps ? parsePercentual(row[colNps]) : null;
      const statusNps =
        npsPct === null ? 'Sem dados' : npsPct >= metaNps ? 'Bateu' : 'Fora';

      // 3. Transferência (>= 80%)
      const transferenciaPct = colTransf ? parsePercentual(row[colTransf]) : null;
      const statusTransferencia =
        transferenciaPct === null
          ? 'Sem dados'
          : transferenciaPct >= metaTransferencia
          ? 'Bateu'
          : 'Fora';

      return {
        matricula,
        nome: nomeBruto,
        desconexaoPct,
        metaDesconexao,
        statusDesconexao,
        npsPct,
        metaNps,
        statusNps,
        transferenciaPct,
        metaTransferencia,
        statusTransferencia,
      };
    });
}

module.exports = { processarQualidade };