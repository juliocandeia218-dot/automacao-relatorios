require('dotenv').config();
const { processarOperacional } = require('./etl/transformers/operacional');
const { gerarPainelExcel } = require('./etl/loaders/excelReport');

async function main() {
  const input = process.env.INPUT_OPERACIONAL || './tmp/downloads/data.xlsx';
  const output = process.env.OUTPUT_PAINEL || './output/painel_executivo.xlsx';
  const metaTmo = Number(process.env.META_TMO || 430);

  const dados = processarOperacional(input, metaTmo);
  console.log(`Processados ${dados.length} operadores.`);

  await gerarPainelExcel(dados, output, metaTmo);
}

main().catch((err) => {
  console.error('Erro ao executar pipeline:', err);
  process.exit(1);
});