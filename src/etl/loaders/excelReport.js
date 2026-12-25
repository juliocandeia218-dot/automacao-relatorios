const ExcelJS = require('exceljs');
const path = require('path');

async function gerarPainelExcel(dados, caminhoSaida, metaTmo = 430) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('TMO', {
    views: [{ showGridLines: false }],
  });

  // Largura das colunas
  sheet.columns = [
    { key: 'matricula', width: 14 },
    { key: 'nome', width: 38 },
    { key: 'tmo', width: 14 },
    { key: 'metaTmo', width: 12 },
    { key: 'desvioTmo', width: 12 },
    { key: 'statusTmo', width: 14 },
    { key: 'pausaTotal', width: 14 },
    { key: 'tempoLogadoSemHE', width: 18 },
  ];

  // Cabeçalho principal (A1:H2)
  sheet.mergeCells('A1:H2');
  const titulo = sheet.getCell('A1');
  titulo.value = 'PAINEL DE INDICADORES OPERACIONAIS — TMO';
  titulo.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  titulo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B365D' } };
  titulo.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Cards de resumo (Linha 4 = Título / Linha 5 = Valor)
  const comTmo = dados.filter((d) => d.tmo > 0);
  const mediaEquipe = comTmo.length
    ? Math.round(comTmo.reduce((acc, d) => acc + d.tmo, 0) / comTmo.length)
    : 0;
  const bateram = comTmo.filter((d) => d.tmo <= metaTmo).length;
  const fora = comTmo.filter((d) => d.tmo > metaTmo).length;

  const cards = [
    { col: 'A', label: 'ATENDENTES', value: dados.length, bg: 'FFF1F5F9', fg: 'FF1B365D' },
    { col: 'C', label: 'META TMO', value: metaTmo, bg: 'FFEBF4FF', fg: 'FF1B365D' },
    { col: 'D', label: 'MÉDIA EQUIPE', value: mediaEquipe, bg: 'FFF1F5F9', fg: 'FF1B365D' },
    { col: 'E', label: 'BATERAM META', value: bateram, bg: 'FFDCFCE7', fg: 'FF166534' },
    { col: 'F', label: 'FORA DA META', value: fora, bg: 'FFFEE2E2', fg: 'FF991B1B' },
  ];

  cards.forEach(({ col, label, value, bg, fg }) => {
    const lbl = sheet.getCell(`${col}4`);
    lbl.value = label;
    lbl.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF4A5568' } };
    lbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    lbl.alignment = { horizontal: 'center', vertical: 'middle' };

    const val = sheet.getCell(`${col}5`);
    val.value = value;
    val.font = { name: 'Calibri', size: 14, bold: true, color: { argb: fg } };
    val.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    val.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  // Cabeçalho da tabela (Linha 7)
  const headers = [
    'MATRÍCULA',
    'COLABORADOR',
    'TMO REAL',
    'META',
    'DESVIO',
    'STATUS',
    'PAUSA TOTAL',
    'LOGADO S/ HE',
  ];
  const headerRow = sheet.getRow(7);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B365D' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  headerRow.height = 24;

  // Dados (a partir da Linha 8)
  dados.forEach((item, index) => {
    const row = sheet.getRow(8 + index);
    row.values = [
      item.matricula,
      item.nome,
      item.tmo,
      item.metaTmo,
      item.desvioTmo === null ? '-' : item.desvioTmo,
      item.statusTmo,
      item.pausaTotal,
      item.tempoLogadoSemHE,
    ];

    const coresStatus = {
      Bateu: { bg: 'FFDCFCE7', fg: 'FF166534' },
      Fora: { bg: 'FFFEE2E2', fg: 'FF991B1B' },
      'Sem TMO': { bg: 'FFF1F5F9', fg: 'FF64748B' },
    }[item.statusTmo];

    row.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF2D3748' } };
      cell.alignment = {
        horizontal: colNumber === 2 ? 'left' : 'center',
        vertical: 'middle',
      };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };

      if (colNumber === 3 || colNumber === 6) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: coresStatus.bg } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: coresStatus.fg } };
      }
    });
  });

  await workbook.xlsx.writeFile(path.resolve(caminhoSaida));
  console.log(`Painel gerado com sucesso em: ${caminhoSaida}`);
}

module.exports = { gerarPainelExcel };