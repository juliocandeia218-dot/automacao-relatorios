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

module.exports = {
  normalizarTexto,
  extrairNumero,
};