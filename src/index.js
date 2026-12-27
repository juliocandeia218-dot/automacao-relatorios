require('dotenv').config();
const { processarQualidade } = require('./etl/transformers/qualidade');
const path = require('path');
const { escolherSupervisor, escolherRelatorio } = require('./collector/cliMenu');
const {
  carregarSupervisoresCache,
  iniciarSessao,
  abrirRelatorioOperacional,
  extrairListaSupervisores,
  selecionarSupervisor,
  irParaHierarquiaEBaixarOperacional,
} = require('./collector/operacionalCollector');
const {
  abrirDashboardQualidade,
  selecionarSupervisorQualidade,
  selecionarIndicadoresEExportarQualidade,
} = require('./collector/qualidadeCollector');
const { processarOperacional } = require('./etl/transformers/operacional');
const { gerarPainelExcel } = require('./etl/loaders/excelReport');

async function main() {
  const outputPainel = process.env.OUTPUT_PAINEL || './output/painel_executivo.xlsx';
  const inputOperacionalPadrao = path.resolve(
    process.env.INPUT_OPERACIONAL || './tmp/downloads/operacional.xlsx'
  );
  const metaTmo = Number(process.env.META_TMO || 430);

  // 1. Pergunta QUAL relatório atualizar
  const relatorioEscolhido = await escolherRelatorio();

  // 2. Lê o cache e pergunta QUAL supervisor
  const supervisores = carregarSupervisoresCache();
  let escolha;

  if (supervisores && supervisores.length > 0) {
    escolha = await escolherSupervisor(supervisores);
  } else {
    console.log('[LOG] Nenhum cache encontrado. Vamos abrir o portal para buscar a lista primeiro.');
    escolha = { acao: 'atualizar' };
  }

  // 3. Abre o Chrome UMA única vez e executa apenas o módulo selecionado
  const { browser, page } = await iniciarSessao();
  let caminhoOperacional = null;
  let caminhoQualidade = null;

  try {
    if (escolha.acao === 'atualizar') {
      await abrirRelatorioOperacional(page);
      await extrairListaSupervisores(page);
      console.log('\n[LOG] Lista atualizada em tmp/supervisores.json! Rode novamente para gerar o painel.');
      return;
    }

    // --- Módulo Operacional ---
    if (relatorioEscolhido === 'operacional' || relatorioEscolhido === 'todos') {
      await abrirRelatorioOperacional(page);
      const ok = await selecionarSupervisor(page, escolha.nome);
      if (!ok) {
        throw new Error(`Não foi possível selecionar o supervisor no Operacional: ${escolha.nome}`);
      }
      caminhoOperacional = await irParaHierarquiaEBaixarOperacional(page);
    }

    // --- Módulo Dashboard Qualidade ---
    if (relatorioEscolhido === 'qualidade' || relatorioEscolhido === 'todos') {
      await abrirDashboardQualidade(page);
      await selecionarSupervisorQualidade(page, escolha.nome);
      caminhoQualidade = await selecionarIndicadoresEExportarQualidade(page);
    }
  } finally {
    await browser.close();
    console.log('[LOG] Navegador encerrado.');
  }

  const arquivoOpParaLer = caminhoOperacional || inputOperacionalPadrao;
  console.log(`\n[LOG] Processando dados do Operacional: ${arquivoOpParaLer}`);
  const dadosOperacional = processarOperacional(arquivoOpParaLer, { tmo: metaTmo });

  const inputQualidadePadrao = path.resolve('./tmp/downloads/qualidade.xlsx');
  const arquivoQualParaLer = caminhoQualidade || inputQualidadePadrao;
  let dadosQualidade = [];
  if (require('fs').existsSync(arquivoQualParaLer)) {
    console.log(`[LOG] Processando dados de Qualidade: ${arquivoQualParaLer}`);
    dadosQualidade = processarQualidade(arquivoQualParaLer, dadosOperacional, {
      desconexao: 0.012,
      nps: 0.43,
      transferencia: 0.80,
    });
  }

  await gerarPainelExcel(dadosOperacional, path.resolve(outputPainel), metaTmo, dadosQualidade);
  console.log('[LOG] Finalizando gravação e formatação do painel...');
  await new Promise((resolve) => setTimeout(resolve, 3000));
  console.log(`[LOG] Tudo pronto! Pode abrir: ${path.resolve(outputPainel)}`);
}

main().catch((err) => {
  console.error('[ERRO]:', err.message);
  process.exit(1);
});