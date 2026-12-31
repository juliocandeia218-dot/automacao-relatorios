require('dotenv').config();
const fs = require('fs');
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
const {
  abrirTimRetencao,
  irParaSubRelatorioRetencaoOperacional,
  selecionarSupervisorRetencao,
  rolarEExportarTabelaRetencao,
} = require('./collector/retencaoCollector');
const {
  abrirPainelRoteiro,
  irParaRoteiroOperacional,
  selecionarSupervisorRoteiro,
  exportarTabelaRoteiro,
} = require('./collector/roteiroCollector');

const { processarOperacional } = require('./etl/transformers/operacional');
const { processarQualidade } = require('./etl/transformers/qualidade');
const { processarRetencao } = require('./etl/transformers/retencao');
const { processarRoteiro } = require('./etl/transformers/roteiro');
const { gerarPainelExcel } = require('./etl/loaders/excelReport');

async function main() {
  const outputPainel = process.env.OUTPUT_PAINEL || './output/painel_executivo.xlsx';
  const metaTmo = Number(process.env.META_TMO || 430);

  const inputOperacionalPadrao = path.resolve(
    process.env.INPUT_OPERACIONAL || './tmp/downloads/operacional.xlsx'
  );
  const inputQualidadePadrao = path.resolve('./tmp/downloads/qualidade.xlsx');
  const inputRetencaoPadrao = path.resolve('./tmp/downloads/retencao.xlsx');
  const inputRoteiroPadrao = path.resolve('./tmp/downloads/roteiro.xlsx');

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

  // 3. Abre o Chrome UMA única vez e executa o módulo selecionado
  const { browser, page } = await iniciarSessao();
  let caminhoOperacional = null;
  let caminhoQualidade = null;
  let caminhoRetencao = null;
  let caminhoRoteiro = null;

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

    // --- Módulo Retenção (Orby) ---
    if (relatorioEscolhido === 'retencao' || relatorioEscolhido === 'todos') {
      await abrirTimRetencao(page);
      await irParaSubRelatorioRetencaoOperacional(page);
      const okRet = await selecionarSupervisorRetencao(page, escolha.nome);
      if (okRet) {
        caminhoRetencao = await rolarEExportarTabelaRetencao(page);
      }
    }

    // --- Módulo Roteiro Indevido (Orby) ---
    if (relatorioEscolhido === 'roteiro' || relatorioEscolhido === 'todos') {
      if (relatorioEscolhido !== 'todos') {
        await abrirPainelRoteiro(page);
      }
      await irParaRoteiroOperacional(page);
      const okRot = await selecionarSupervisorRoteiro(page, escolha.nome);
      if (okRot) {
        caminhoRoteiro = await exportarTabelaRoteiro(page);
      }
    }
  } finally {
    await browser.close();
    console.log('[LOG] Navegador encerrado.');
  }

  // 4. ETL: Processa as bases baixadas e gera o painel_executivo.xlsx UMA única vez
  const arquivoOpParaLer = caminhoOperacional || inputOperacionalPadrao;
  let dadosOperacional = [];
  if (fs.existsSync(arquivoOpParaLer)) {
    console.log(`\n[LOG] Processando dados do Operacional: ${arquivoOpParaLer}`);
    dadosOperacional = processarOperacional(arquivoOpParaLer, { tmo: metaTmo });
    console.log(`[LOG] ${dadosOperacional.length} operador(es) do Operacional processado(s).`);
  }

  const arquivoQualParaLer = caminhoQualidade || inputQualidadePadrao;
  let dadosQualidade = [];
  if (fs.existsSync(arquivoQualParaLer)) {
    console.log(`[LOG] Processando dados de Qualidade: ${arquivoQualParaLer}`);
    dadosQualidade = processarQualidade(arquivoQualParaLer, dadosOperacional, {
      desconexao: 0.012,
      nps: 0.43,
      transferencia: 0.80,
    });
    console.log(`[LOG] ${dadosQualidade.length} operador(es) de Qualidade processado(s).`);
  }

  const arquivoRetParaLer = caminhoRetencao || inputRetencaoPadrao;
  let dadosOrby = [];
  if (fs.existsSync(arquivoRetParaLer)) {
    console.log(`[LOG] Processando dados de Retenção (Orby): ${arquivoRetParaLer}`);
    dadosOrby = processarRetencao(arquivoRetParaLer, dadosOperacional);
    console.log(`[LOG] ${dadosOrby.length} operador(es) de Retenção processado(s).`);
  }

  const arquivoRoteiroParaLer = caminhoRoteiro || inputRoteiroPadrao;
  if (fs.existsSync(arquivoRoteiroParaLer)) {
    console.log(`[LOG] Processando dados de Roteiro Indevido (Orby): ${arquivoRoteiroParaLer}`);
    const dadosRoteiro = processarRoteiro(arquivoRoteiroParaLer, dadosOperacional);
    console.log(`[LOG] ${dadosRoteiro.length} operador(es) de Roteiro Indevido processado(s).`);

    const mapaOrby = new Map();
    dadosOrby.forEach((item) => {
      mapaOrby.set(item.nome.toUpperCase().trim(), item);
    });

    dadosRoteiro.forEach((rot) => {
      const chave = rot.nome.toUpperCase().trim();
      if (mapaOrby.has(chave)) {
        mapaOrby.get(chave).roteiroIndevido = rot.roteiroIndevido;
      } else {
        dadosOrby.push({
          matricula: rot.matricula,
          nome: rot.nome,
          retencao: null,
          roteiroIndevido: rot.roteiroIndevido,
          aderenciaAgenteContas: null,
          naoFinalizadas: null,
        });
      }
    });
  }

  await gerarPainelExcel(
    dadosOperacional,
    path.resolve(outputPainel),
    metaTmo,
    dadosQualidade,
    dadosOrby
  );

  console.log('[LOG] Finalizando gravação e formatação do painel...');
  await new Promise((resolve) => setTimeout(resolve, 3000));
  console.log(`[LOG] Tudo pronto! Pode abrir: ${path.resolve(outputPainel)}`);
}

main().catch((err) => {
  console.error('[ERRO]:', err.message);
  process.exit(1);
});