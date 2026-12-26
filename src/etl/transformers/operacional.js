const XLSX = require('xlsx');

function horaParaSegundos(valor) {
  if (!valor) return 0;
  if (typeof valor === 'number') {
    return Math.round(valor * 86400);
  }
  const partes = String(valor).trim().split(':').map(Number);
  if (partes.length === 3) {
    return (partes[0] || 0) * 3600 + (partes[1] || 0) * 60 + (partes[2] || 0);
  }
  return 0;
}

function segundosParaHora(seg) {
  const sinal = seg < 0 ? '-' : '';
  const abs = Math.abs(Math.round(seg));
  const h = String(Math.floor(abs / 3600)).padStart(2, '0');
  const m = String(Math.floor((abs % 3600) / 60)).padStart(2, '0');
  const s = String(abs % 60).padStart(2, '0');
  return `${sinal}${h}:${m}:${s}`;
}

function processarOperacional(caminhoArquivo, metas = {}) {
  const metaTmo = metas.tmo ?? 430;
  const metaRechamada = metas.rechamada ?? 0.22; // 22%
  const metaDisponibilidade = metas.disponibilidade ?? 0.94; // 94%
  const metaTempoLogadoSeg = metas.tempoLogadoSeg ?? horaParaSegundos('06:20:00');
  const metaPausaTotalSeg = metas.pausaTotalSeg ?? horaParaSegundos('00:50:00');
  const metaPausaNr17Seg = metas.pausaNr17Seg ?? horaParaSegundos('00:40:00');

  const workbook = XLSX.readFile(caminhoArquivo);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const linhas = XLSX.utils.sheet_to_json(sheet);

  return linhas
    .filter((row) => row['Operador'] && String(row['Operador']).includes(' - '))
    .map((row) => {
      const [matriculaRaw, ...nomeParts] = String(row['Operador']).split(' - ');
      const matricula = Number(matriculaRaw.trim());
      const nome = nomeParts.join(' - ').trim();

      // 1. TMO
      const tmo = Math.round(Number(row['TMO'] || 0));
      const desvioTmo = tmo > 0 ? tmo - metaTmo : null;
      const statusTmo = tmo === 0 ? 'Sem TMO' : tmo <= metaTmo ? 'Bateu' : 'Fora';

      // 2. % Rechamada 168h (< 22%)
      const rechamadaQtd = Number(row['Rechamada 168h'] || 0);
      const rechamadaPct = Number(row['% Rechamadas 168h'] || 0);
      const statusRechamada =
        rechamadaPct === 0 && rechamadaQtd === 0
          ? 'Sem dados'
          : rechamadaPct < metaRechamada
          ? 'Bateu'
          : 'Fora';

      // 3. Tempo Logado S/ HE (>= 06:20:00)
      const tempoLogadoSeg = horaParaSegundos(row['Tempo Logado S/ HE']);
      const statusTempoLogado =
        tempoLogadoSeg === 0
          ? 'Sem dados'
          : tempoLogadoSeg >= metaTempoLogadoSeg
          ? 'Bateu'
          : 'Fora';

      // 4. Pausa Total (<= 00:50:00)
      const pausaTotalSeg = horaParaSegundos(row['Pausa Total']);
      const statusPausaTotal = pausaTotalSeg <= metaPausaTotalSeg ? 'Bateu' : 'Fora';

      // 5. Pausa NR-17 (Descanso + Lanche <= 00:40:00)
      const lancheSeg = horaParaSegundos(row['Lanche']);
      const descansoSeg = horaParaSegundos(row['Descanso']);
      const pausaNr17Seg = lancheSeg + descansoSeg;
      const statusPausaNr17 = pausaNr17Seg <= metaPausaNr17Seg ? 'Bateu' : 'Fora';

      // 6. Desvio de Pausa (Fora NR-17) e Alinhamento
      const desvioPausaSeg = Math.max(0, pausaTotalSeg - pausaNr17Seg);
      const ultrapassouPausa =
        pausaTotalSeg > metaPausaTotalSeg || pausaNr17Seg > metaPausaNr17Seg;
      const statusDesvioPausa = ultrapassouPausa ? 'Alinhar' : 'OK';

      // 7. % Disponibilidade 901 (>= 94%)
      const disponibilidadePct = Number(row['% Disponibilidade 901'] || 0);
      const statusDisponibilidade =
        disponibilidadePct === 0
          ? 'Sem dados'
          : disponibilidadePct >= metaDisponibilidade
          ? 'Bateu'
          : 'Fora';

      return {
        matricula,
        nome,
        tmo,
        metaTmo,
        desvioTmo,
        statusTmo,
        rechamadaPct,
        statusRechamada,
        disponibilidadePct,
        statusDisponibilidade,
        tempoLogadoSemHE: segundosParaHora(tempoLogadoSeg),
        statusTempoLogado,
        pausaTotal: segundosParaHora(pausaTotalSeg),
        statusPausaTotal,
        pausaNr17: segundosParaHora(pausaNr17Seg),
        statusPausaNr17,
        desvioPausa: segundosParaHora(desvioPausaSeg),
        statusDesvioPausa,
      };
    });
}

module.exports = { processarOperacional };