const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');

const COR_TITULO = 'FF1F4E78';      // Azul-marinho executivo
const COR_CABECALHO = 'FF2F5597';   // Azul corporativo
const COR_BORDA = 'FFD9D9D9';       // Cinza suave
const COR_ZEBRA = 'FFF7F9FC';       // Cinza-azulado bem leve
const BORDA_FINA = {
  top: { style: 'thin', color: { argb: COR_BORDA } },
  left: { style: 'thin', color: { argb: COR_BORDA } },
  bottom: { style: 'thin', color: { argb: COR_BORDA } },
  right: { style: 'thin', color: { argb: COR_BORDA } },
};

function aplicarEstiloTitulo(ws, range, texto) {
  ws.mergeCells(range);
  const cell = ws.getCell(range.split(':')[0]);
  cell.value = texto;
  cell.font = { name: 'Calibri', bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_TITULO } };
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;
}

function aplicarEstiloCabecalho(ws, headers) {
  const row = ws.addRow(headers);
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_CABECALHO } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = BORDA_FINA;
  });
  return row;
}

function aplicarEstiloLinhaDados(row, index) {
  row.height = 20;
  const isPar = index % 2 === 1;
  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1F2937' } };
    cell.border = BORDA_FINA;
    cell.alignment = {
      horizontal: colNumber === 2 ? 'left' : 'center',
      vertical: 'middle',
    };
    if (isPar) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_ZEBRA } };
    }
  });
}

function aplicarStatus(cell, valor) {
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
  cell.border = BORDA_FINA;

  if (valor === 'Bateu' || valor === 'OK') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2EFDA' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF274E13' } };
  } else if (valor === 'Fora' || valor === 'Alinhar') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCE4D6' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF9C0006' } };
  } else {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.font = { name: 'Calibri', size: 10, bold: false, color: { argb: 'FF64748B' } };
  }
}

function calcularStatus(valor, meta, regra) {
  if (typeof valor !== 'number' || Number.isNaN(valor)) return 'Sem dados';
  if (regra === '>=') return valor >= meta ? 'Bateu' : 'Fora';
  if (regra === '>') return valor > meta ? 'Bateu' : 'Fora';
  if (regra === '<=') return valor <= meta ? 'Bateu' : 'Fora';
  if (regra === '<') return valor < meta ? 'Bateu' : 'Fora';
  return 'Sem dados';
}

async function gerarPainelExcel(
  dadosOperacional,
  caminhoSaida,
  metaTmo = 430,
  dadosQualidade = [],
  dadosOrby = []
) {
  const dir = path.dirname(caminhoSaida);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Automação Operacional';
  workbook.created = new Date();

  // Metas da aba Orby
  const META_RETENCAO = 0.85;       // > 85% (ou >= 85%)
  const META_ROTEIRO = 0.10;        // < 10%
  const META_ADERENCIA = 0.80;      // > 80% (ou >= 80%)
  const META_NAO_FINALIZADAS = 0.18; // < 18%

  // ================= ABA 1: OPERACIONAL =================
  const wsOp = workbook.addWorksheet('Operacional', {
    views: [{ state: 'frozen', ySplit: 2, showGridLines: false }],
  });

  aplicarEstiloTitulo(
    wsOp,
    'A1:R1',
    `PAINEL OPERACIONAL — TMO (≤${metaTmo}s) | RECH. 168h (<22%) | DISP. (≥94%) | LOGADO (≥06:20:00) | PAUSA (≤00:50:00) | NR-17 (≤00:40:00)`
  );

  aplicarEstiloCabecalho(wsOp, [
    'Matrícula',
    'Colaborador',
    'TMO',
    'Meta TMO',
    'Desvio TMO',
    'Status TMO',
    '% Rech. 168h',
    'Status Rech.',
    '% Disp.',
    'Status Disp.',
    'Tempo Logado S/ HE',
    'Status Logado',
    'Pausa Total',
    'Status Pausa',
    'Pausa NR-17',
    'Status NR-17',
    'Desvio Fora NR-17',
    'Alinhamento Pausa',
  ]);

  dadosOperacional.forEach((d, idx) => {
    const row = wsOp.addRow([
      d.matricula,
      d.nome,
      d.tmo,
      d.metaTmo,
      d.desvioTmo,
      d.statusTmo,
      d.rechamadaPct,
      d.statusRechamada,
      d.disponibilidadePct,
      d.statusDisponibilidade,
      d.tempoLogadoSemHE,
      d.statusTempoLogado,
      d.pausaTotal,
      d.statusPausaTotal,
      d.pausaNr17,
      d.statusPausaNr17,
      d.desvioPausa,
      d.statusDesvioPausa,
    ]);

    aplicarEstiloLinhaDados(row, idx);
    row.getCell(7).numFmt = '0.00%';
    row.getCell(9).numFmt = '0.00%';

    aplicarStatus(row.getCell(6), d.statusTmo);
    aplicarStatus(row.getCell(8), d.statusRechamada);
    aplicarStatus(row.getCell(10), d.statusDisponibilidade);
    aplicarStatus(row.getCell(12), d.statusTempoLogado);
    aplicarStatus(row.getCell(14), d.statusPausaTotal);
    aplicarStatus(row.getCell(16), d.statusPausaNr17);
    aplicarStatus(row.getCell(18), d.statusDesvioPausa);
  });

  wsOp.autoFilter = 'A2:R2';
  wsOp.columns = [
    { width: 12 }, { width: 38 }, { width: 9 }, { width: 11 }, { width: 12 }, { width: 13 },
    { width: 14 }, { width: 13 }, { width: 11 }, { width: 13 }, { width: 19 }, { width: 14 },
    { width: 13 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 18 }, { width: 18 },
  ];

  // ================= ABA 2: DASHBOARD QUALIDADE =================
  const wsQual = workbook.addWorksheet('Dashboard Qualidade', {
    views: [{ state: 'frozen', ySplit: 2, showGridLines: false }],
  });

  aplicarEstiloTitulo(
    wsQual,
    'A1:K1',
    'DASHBOARD QUALIDADE — DESCONEXÃO (≤1,20%) | NPS (≥43,00%) | TRANSFERÊNCIA (≥80,00%)'
  );

  aplicarEstiloCabecalho(wsQual, [
    'Matrícula',
    'Colaborador',
    'Desconexão',
    'Meta Desc.',
    'Status Desc.',
    'NPS',
    'Meta NPS',
    'Status NPS',
    'Transferência',
    'Meta Transf.',
    'Status Transf.',
  ]);

  dadosQualidade.forEach((q, idx) => {
    const row = wsQual.addRow([
      q.matricula,
      q.nome,
      q.desconexaoPct,
      q.metaDesconexao,
      q.statusDesconexao,
      q.npsPct,
      q.metaNps,
      q.statusNps,
      q.transferenciaPct,
      q.metaTransferencia,
      q.statusTransferencia,
    ]);

    aplicarEstiloLinhaDados(row, idx);
    [3, 4, 6, 7, 9, 10].forEach((col) => {
      row.getCell(col).numFmt = '0.00%';
    });

    aplicarStatus(row.getCell(5), q.statusDesconexao);
    aplicarStatus(row.getCell(8), q.statusNps);
    aplicarStatus(row.getCell(11), q.statusTransferencia);
  });

  wsQual.autoFilter = 'A2:K2';
  wsQual.columns = [
    { width: 12 }, { width: 38 }, { width: 13 }, { width: 12 }, { width: 14 },
    { width: 11 }, { width: 11 }, { width: 13 }, { width: 14 }, { width: 13 },
    { width: 14 },
  ];

  // ================= ABA 3: ORBY =================
  const wsOrby = workbook.addWorksheet('Orby', {
    views: [{ state: 'frozen', ySplit: 2, showGridLines: false }],
  });

  aplicarEstiloTitulo(
    wsOrby,
    'A1:N1',
    'PAINEL ORBY — RETENÇÃO (≥85,00%) | ROTEIRO INDEVIDO (<10,00%) | ADERÊNCIA IA (≥80,00%) | NÃO FINALIZADAS (<18,00%)'
  );

  aplicarEstiloCabecalho(wsOrby, [
    'Matrícula',
    'Colaborador',
    'Retenção',
    'Meta Ret.',
    'Status Ret.',
    'Roteiro Indevido',
    'Meta Rot.',
    'Status Rot.',
    'Aderência IA',
    'Meta Ader.',
    'Status Ader.',
    'Não Finalizadas',
    'Meta NF',
    'Status NF',
  ]);

  dadosOrby.forEach((d, idx) => {
    const statusRet = calcularStatus(d.retencao, META_RETENCAO, '>=');
    const statusRot = calcularStatus(d.roteiroIndevido, META_ROTEIRO, '<');
    const statusAder = calcularStatus(d.aderenciaAgenteContas, META_ADERENCIA, '>=');
    const statusNf = calcularStatus(d.naoFinalizadas, META_NAO_FINALIZADAS, '<');

    const row = wsOrby.addRow([
      d.matricula,
      d.nome,
      d.retencao,
      META_RETENCAO,
      statusRet,
      d.roteiroIndevido,
      META_ROTEIRO,
      statusRot,
      d.aderenciaAgenteContas,
      META_ADERENCIA,
      statusAder,
      d.naoFinalizadas,
      META_NAO_FINALIZADAS,
      statusNf,
    ]);

    aplicarEstiloLinhaDados(row, idx);
    [3, 4, 6, 7, 9, 10, 12, 13].forEach((col) => {
      row.getCell(col).numFmt = '0.00%';
    });

    aplicarStatus(row.getCell(5), statusRet);
    aplicarStatus(row.getCell(8), statusRot);
    aplicarStatus(row.getCell(11), statusAder);
    aplicarStatus(row.getCell(14), statusNf);
  });

  wsOrby.autoFilter = 'A2:N2';
  wsOrby.columns = [
    { width: 12 }, { width: 38 },
    { width: 13 }, { width: 11 }, { width: 13 },
    { width: 17 }, { width: 11 }, { width: 13 },
    { width: 15 }, { width: 11 }, { width: 13 },
    { width: 16 }, { width: 11 }, { width: 13 },
  ];

  await workbook.xlsx.writeFile(caminhoSaida);
  console.log(`Painel gerado com sucesso em: ${caminhoSaida}`);
}

module.exports = { gerarPainelExcel };