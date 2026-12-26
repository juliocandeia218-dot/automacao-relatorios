require('dotenv').config();
const path = require('path');
const { escolherSupervisor } = require('./collector/cliMenu');
const {
  carregarSupervisoresCache,
  iniciarSessao,
  abrirRelatorioOperacional,
  extrairListaSupervisores,
  selecionarSupervisor,
  irParaHierarquiaEBaixarOperacional,
} = require('./collector/operacionalCollector');
const { processarOperacional } = require('./etl/transformers/operacional');
const { gerarPainelExcel } = require('./etl/loaders/excelReport');

async function main() {
  const outputPainel = process.env.OUTPUT_PAINEL || './output/painel_executivo.xlsx';
  const metaTmo = Number(process.env.META_TMO || 430);

  // 1. Lê o cache e pergunta no terminal ANTES de abrir o Chrome
  const supervisores = carregarSupervisoresCache();
  let escolha;

  if (supervisores && supervisores.length > 0) {
    escolha = await escolherSupervisor(supervisores);
  } else {
    console.log('[LOG] Nenhum cache encontrado. Vamos abrir o portal para buscar a lista primeiro.');
    escolha = { acao: 'atualizar' };
  }

  // 2. Coleta no Orbi / Power BI (Playwright)
  const { browser, page } = await iniciarSessao();
  let caminhoPlanilhaBaixada = null;

  try {
    await abrirRelatorioOperacional(page);

    if (escolha.acao === 'atualizar') {
      await extrairListaSupervisores(page);
      console.log('\n[LOG] Lista atualizada em tmp/supervisores.json! Rode novamente para escolher o supervisor e gerar o painel.');
      return;
    }

    const ok = await selecionarSupervisor(page, escolha.nome);
    if (!ok) {
      throw new Error(`Não foi possível selecionar o supervisor: ${escolha.nome}`);
    }

    caminhoPlanilhaBaixada = await irParaHierarquiaEBaixarOperacional(page);
  } finally {
    await browser.close();
    console.log('[LOG] Navegador encerrado.');
  }

  // 3. ETL: Lê a planilha recém-baixada e atualiza o painel_executivo.xlsx
  if (caminhoPlanilhaBaixada) {
    console.log(`\n[LOG] Processando dados de: ${caminhoPlanilhaBaixada}`);
    const dados = processarOperacional(caminhoPlanilhaBaixada, { tmo: metaTmo });
    console.log(`[LOG] ${dados.length} operador(es) processado(s).`);

    await gerarPainelExcel(dados, path.resolve(outputPainel), metaTmo);
  }
}

main().catch((err) => {
  console.error('[ERRO]:', err.message);
  process.exit(1);
});