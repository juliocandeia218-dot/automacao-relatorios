const XLSX = require('xlsx');

function processarOperacional(caminhoArquivo, metaTmo = 430) {
  const workbook = XLSX.readFile(caminhoArquivo);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const linhas = XLSX.utils.sheet_to_json(sheet);

  return linhas
    .filter((row) => row['Operador'] && String(row['Operador']).includes(' - '))
    .map((row) => {
      const [matriculaRaw, ...nomeParts] = String(row['Operador']).split(' - ');
      const matricula = Number(matriculaRaw.trim());
      const nome = nomeParts.join(' - ').trim();
      const tmo = Math.round(Number(row['TMO'] || 0));

      let statusTmo = 'Sem TMO';
      let desvioTmo = null;
      if (tmo > 0) {
        desvioTmo = tmo - metaTmo;
        statusTmo = tmo <= metaTmo ? 'Bateu' : 'Fora';
      }

      return {
        matricula,
        nome,
        tmo,
        metaTmo,
        desvioTmo,
        statusTmo,
        pausaTotal: row['Pausa Total'] || '00:00:00',
        tempoLogadoSemHE: row['Tempo Logado S/ HE'] || '00:00:00',
      };
    });
}

module.exports = { processarOperacional };