const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');

function aplicarStatus(cell, valor) {
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
  cell.font = { bold: true };
  if (valor === 'Bateu' || valor === 'OK') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2EFDA' } };
    cell.font = { bold: true, color: { argb: 'FF274E13' } };
  } else if (valor === 'Fora' || valor === 'Alinhar') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCE4D6' } };
    cell.font = { bold: true, color: { argb: 'FF9C0006' } };
  }
}

async function gerarPainelExcel(dadosOperacional, caminhoSaida, metaTmo = 430) {
  const dir = path.dirname(caminhoSaida);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Automação Operacional';
  workbook.created = new Date();

  // ================= ABA 1: OPERACIONAL =================
  const wsOp = workbook.addWorksheet('Operacional', {
    views: [{ state: 'frozen', ySplit: 2 }],
  });

  wsOp.mergeCells('A1:P1');
  const titulo = wsOp.getCell('A1');
  titulo.value = `PAINEL OPERACIONAL — TMO (≤${metaTmo}s) | RECHAMADA 168h (<22%) | TEMPO LOGADO (≥06:20:00) | PAUSA TOTAL (≤00:50:00) | NR-17 (≤00:40:00)`;
  titulo.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  titulo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
  titulo.alignment = { horizontal: 'center', vertical: 'middle' };
  wsOp.getRow(1).height = 28;

  const headersOp = [
    'Matrícula',
    'Colaborador',
    'TMO',
    'Meta TMO',
    'Desvio TMO',
    'Status TMO',
    '% Rech. 168h',
    'Status Rech.',
    'Tempo Logado S/ HE',
    'Status Logado',
    'Pausa Total',
    'Status Pausa',
    'Pausa NR-17',
    'Status NR-17',
    'Desvio Fora NR-17',
    'Alinhamento Pausa',
  ];

  const headerRow = wsOp.addRow(headersOp);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F5597' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  dadosOperacional.forEach((d) => {
    const row = wsOp.addRow([
      d.matricula,
      d.nome,
      d.tmo,
      d.metaTmo,
      d.desvioTmo,
      d.statusTmo,
      d.rechamadaPct,
      d.statusRechamada,
      d.tempoLogadoSemHE,
      d.statusTempoLogado,
      d.pausaTotal,
      d.statusPausaTotal,
      d.pausaNr17,
      d.statusPausaNr17,
      d.desvioPausa,
      d.statusDesvioPausa,
    ]);

    row.getCell(7).numFmt = '0.00%';
    [1, 3, 4, 5, 7, 9, 11, 13, 15].forEach((col) => {
      row.getCell(col).alignment = { horizontal: 'center' };
    });

    aplicarStatus(row.getCell(6), d.statusTmo);
    aplicarStatus(row.getCell(8), d.statusRechamada);
    aplicarStatus(row.getCell(10), d.statusTempoLogado);
    aplicarStatus(row.getCell(12), d.statusPausaTotal);
    aplicarStatus(row.getCell(14), d.statusPausaNr17);
    aplicarStatus(row.getCell(16), d.statusDesvioPausa);
  });

  wsOp.columns = [
    { width: 12 }, { width: 38 }, { width: 9 }, { width: 10 }, { width: 11 },
    { width: 12 }, { width: 13 }, { width: 13 }, { width: 18 }, { width: 14 },
    { width: 13 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 17 },
    { width: 17 },
  ];

  // ================= ABA 2: DASHBOARD QUALIDADE (ESTRUTURA) =================
  const wsQual = workbook.addWorksheet('Dashboard Qualidade');
  const hQual = wsQual.addRow([
    'Matrícula', 'Colaborador', 'Desconexão', 'NPS', 'Transferência', 'Disponibilidade',
  ]);
  hQual.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F5597' } };
    cell.alignment = { horizontal: 'center' };
  });
  wsQual.columns = [
    { width: 12 }, { width: 38 }, { width: 15 }, { width: 12 }, { width: 15 }, { width: 16 },
  ];

  // ================= ABA 3: ORBY (ESTRUTURA) =================
  const wsOrby = workbook.addWorksheet('Orby');
  const hOrby = wsOrby.addRow([
    'Matrícula', 'Colaborador', 'Retenção', 'Roteiro Indevido', 'Aderência Agente de Contas', 'Não Finalizadas',
  ]);
  hOrby.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F5597' } };
    cell.alignment = { horizontal: 'center' };
  });
  wsOrby.columns = [
    { width: 12 }, { width: 38 }, { width: 14 }, { width: 18 }, { width: 26 }, { width: 18 },
  ];

  await workbook.xlsx.writeFile(caminhoSaida);
  console.log(`Painel gerado com sucesso em: ${caminhoSaida}`);
}

module.exports = { gerarPainelExcel };