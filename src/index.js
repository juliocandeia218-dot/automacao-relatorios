require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { escolherSupervisor, escolherRelatorio } = require('./cli/menu');
const {
  carregarSupervisoresCache,
  iniciarSessao,
  abrirRelatorioOperacional,
  extrairListaSupervisores,
  selecionarSupervisor,
  irParaHierarquiaEBaixarOperacional,
} = require('./collector/extractors/operacional/operacionalCollector');
const {
  abrirDashboardQualidade,
  selecionarSupervisorQualidade,
  selecionarIndicadoresEExportarQualidade,
} = require('./collector/extractors/qualidade/qualidadeCollector');
const {
  abrirTimRetencao,
  irParaSubRelatorioRetencaoOperacional,
  selecionarSupervisorRetencao,
  rolarEExportarTabelaRetencao,
} = require('./collector/extractors/orbi/retencaoCollector');
const {
  irParaRoteiroOperacional,
  selecionarSupervisorRoteiro,
  exportarTabelaRoteiro,
} = require('./collector/extractors/orbi/roteiroCollector');
const {
  abrirRelatorioBlueSix,
  irParaAderenciaVisaoAeC,
  selecionarSupervisorAderencia,
  expandirEExportarAderencia,
} = require('./collector/extractors/orbi/aderenciaCollector');

const {
  abrirBlueSixParaNaoFinalizadas,
  irParaNaoAtendidasVisaoOperacional,
  selecionarSupervisorNaoFinalizadas,
  expandirEExportarNaoFinalizadas,
} = require('./collector/extractors/orbi/naoFinalizadasCollector');

const { processarOperacional } = require('./etl/transformers/operacional');
const { processarQualidade } = require('./etl/transformers/qualidade');
const { processarRetencao } = require('./etl/transformers/retencao');
const { processarRoteiro } = require('./etl/transformers/roteiro');
const { processarAderencia } = require('./etl/transformers/aderencia');
const { gerarPainelExcel } = require('./etl/loaders/excelReport');
const { processarNaoFinalizadas } = require('./etl/transformers/naoFinalizadas');

const DOWNLOAD_DIR = path.resolve('./tmp/downloads');
const ESTADO_PATH = path.resolve('./tmp/estado_coleta.json');

function carregarEstado() {
  if (!fs.existsSync(ESTADO_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(ESTADO_PATH, 'utf-8'));
  } catch {
    return {};
  }
}

function salvarEstado(estado) {
  const dir = path.dirname(ESTADO_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(ESTADO_PATH, JSON.stringify(estado, null, 2), 'utf-8');
}

function normalizarNome(nome) {
  return String(nome || '').trim().toUpperCase();
}

async function main() {
  const outputPainel = process.env.OUTPUT_PAINEL || './output/painel_executivo.xlsx';
  const metaTmo = Number(process.env.META_TMO || 430);

  // 1. Pergunta QUAL relatório atualizar
  const relatorioEscolhido = await escolherRelatorio();

  // 2. Pergunta QUAL supervisor
  const supervisores = carregarSupervisoresCache();
  let escolha;

  if (supervisores && supervisores.length > 0) {
    escolha = await escolherSupervisor(supervisores);
  } else {
    console.log('[LOG] Nenhum cache encontrado. Vamos abrir o portal para buscar a lista primeiro.');
    escolha = { acao: 'atualizar' };
  }

  // 3. Abre o Chrome UMA única vez e executa apenas o que foi pedido
  const { browser, page } = await iniciarSessao();
  const arquivos = {
    operacional: path.join(DOWNLOAD_DIR, 'operacional.xlsx'),
    qualidade: path.join(DOWNLOAD_DIR, 'qualidade.xlsx'),
    retencao: path.join(DOWNLOAD_DIR, 'retencao.xlsx'),
    roteiro: path.join(DOWNLOAD_DIR, 'roteiro.xlsx'),
    aderencia: path.join(DOWNLOAD_DIR, 'aderencia.xlsx'),
    naoFinalizadas: path.join(DOWNLOAD_DIR, 'nao_finalizadas.xlsx'),
  };
  const atualizadosAgora = new Set();

  try {
    if (escolha.acao === 'atualizar') {
      await abrirRelatorioOperacional(page);
      await extrairListaSupervisores(page);
      console.log('\n[LOG] Lista atualizada em tmp/supervisores.json! Rode novamente para gerar o painel.');
      return;
    }

    if (relatorioEscolhido === 'operacional' || relatorioEscolhido === 'todos') {
      await abrirRelatorioOperacional(page);
      const ok = await selecionarSupervisor(page, escolha.nome);
      if (!ok) throw new Error(`Não foi possível selecionar o supervisor no Operacional: ${escolha.nome}`);
      await irParaHierarquiaEBaixarOperacional(page);
      atualizadosAgora.add('operacional');
    }

    if (relatorioEscolhido === 'qualidade' || relatorioEscolhido === 'todos') {
      await abrirDashboardQualidade(page);
      await selecionarSupervisorQualidade(page, escolha.nome);
      await selecionarIndicadoresEExportarQualidade(page);
      atualizadosAgora.add('qualidade');
    }

    if (relatorioEscolhido === 'retencao' || relatorioEscolhido === 'todos') {
      await abrirTimRetencao(page);
      await irParaSubRelatorioRetencaoOperacional(page);
      await selecionarSupervisorRetencao(page, escolha.nome);
      await rolarEExportarTabelaRetencao(page);
      atualizadosAgora.add('retencao');
    }

    if (relatorioEscolhido === 'roteiro' || relatorioEscolhido === 'todos') {
      if (relatorioEscolhido !== 'todos') {
        await abrirTimRetencao(page);
      }
      await irParaRoteiroOperacional(page);
      await selecionarSupervisorRoteiro(page, escolha.nome);
      await exportarTabelaRoteiro(page);
      atualizadosAgora.add('roteiro');
    }
    if (relatorioEscolhido === 'aderencia' || relatorioEscolhido === 'todos') {
      await abrirRelatorioBlueSix(page);
      await irParaAderenciaVisaoAeC(page);
      await selecionarSupervisorAderencia(page, escolha.nome);
      await expandirEExportarAderencia(page);
      atualizadosAgora.add('aderencia');
    }

    if (relatorioEscolhido === 'naoFinalizadas' || relatorioEscolhido === 'todos') {
      await abrirBlueSixParaNaoFinalizadas(page);
      await irParaNaoAtendidasVisaoOperacional(page);
      const okNf = await selecionarSupervisorNaoFinalizadas(page, escolha.nome);
      if (okNf) {
        await expandirEExportarNaoFinalizadas(page);
        atualizadosAgora.add('naoFinalizadas');
      }
    }
  } finally {
    await browser.close();
    console.log('[LOG] Navegador encerrado.');
  }

  // 4. Atualiza o estado do supervisor por arquivo e limpa dados de OUTROS supervisores
  const estado = carregarEstado();
  const supAtual = normalizarNome(escolha.nome);

  // Marca os arquivos recém-baixados com o supervisor atual
  atualizadosAgora.forEach((chave) => {
    estado[chave] = supAtual;
  });

  // Se algum arquivo antigo for de OUTRO supervisor, descarta para não misturar equipes
  Object.keys(arquivos).forEach((chave) => {
    if (!atualizadosAgora.has(chave) && estado[chave] && estado[chave] !== supAtual) {
      console.log(`[LOG] Removendo "${chave}" antigo (era de outro supervisor: ${estado[chave]}).`);
      if (fs.existsSync(arquivos[chave])) {
        fs.unlinkSync(arquivos[chave]);
      }
      delete estado[chave];
    }
  });

  salvarEstado(estado);

  // 5. ETL: processa APENAS os arquivos válidos do supervisor atual
  let dadosOperacional = [];
  if (fs.existsSync(arquivos.operacional) && estado.operacional === supAtual) {
    console.log(`\n[LOG] Processando dados do Operacional: ${arquivos.operacional}`);
    dadosOperacional = processarOperacional(arquivos.operacional, { tmo: metaTmo });
    console.log(`[LOG] ${dadosOperacional.length} operador(es) do Operacional processado(s).`);
  }

  let dadosQualidade = [];
  if (fs.existsSync(arquivos.qualidade) && estado.qualidade === supAtual) {
    console.log(`[LOG] Processando dados de Qualidade: ${arquivos.qualidade}`);
    dadosQualidade = processarQualidade(arquivos.qualidade, dadosOperacional);
    console.log(`[LOG] ${dadosQualidade.length} operador(es) de Qualidade processado(s).`);
  }

  let dadosOrby = [];
  const mapaOrby = new Map();

  function garantirOperadorOrby(matricula, nome) {
    const k = normalizarNome(nome);
    if (!mapaOrby.has(k)) {
      const novo = {
        matricula: matricula || '-',
        nome,
        retencao: null,
        roteiroIndevido: null,
        aderenciaAgenteContas: null,
        naoFinalizadas: null,
      };
      mapaOrby.set(k, novo);
      dadosOrby.push(novo);
    }
    return mapaOrby.get(k);
  }

  if (fs.existsSync(arquivos.retencao) && estado.retencao === supAtual) {
    console.log(`[LOG] Processando dados de Retenção (Orby): ${arquivos.retencao}`);
    const dadosRetencao = processarRetencao(arquivos.retencao, dadosOperacional);
    console.log(`[LOG] ${dadosRetencao.length} operador(es) de Retenção processado(s).`);
    dadosRetencao.forEach((item) => {
      garantirOperadorOrby(item.matricula, item.nome).retencao = item.retencao;
    });
  }

  if (fs.existsSync(arquivos.roteiro) && estado.roteiro === supAtual) {
    console.log(`[LOG] Processando dados de Roteiro Indevido (Orby): ${arquivos.roteiro}`);
    const dadosRoteiro = processarRoteiro(arquivos.roteiro, dadosOperacional);
    console.log(`[LOG] ${dadosRoteiro.length} operador(es) de Roteiro Indevido processado(s).`);
    dadosRoteiro.forEach((item) => {
      garantirOperadorOrby(item.matricula, item.nome).roteiroIndevido = item.roteiroIndevido;
    });
  }

  if (fs.existsSync(arquivos.aderencia) && estado.aderencia === supAtual) {
    console.log(`[LOG] Processando dados de Aderência Agente de Contas (Orby): ${arquivos.aderencia}`);
    const dadosAderencia = processarAderencia(arquivos.aderencia, dadosOperacional);
    console.log(`[LOG] ${dadosAderencia.length} operador(es) de Aderência processado(s).`);
    dadosAderencia.forEach((item) => {
      garantirOperadorOrby(item.matricula, item.nome).aderenciaAgenteContas =
        item.aderenciaAgenteContas;
    });
  }
  if (fs.existsSync(arquivos.naoFinalizadas) && estado.naoFinalizadas === supAtual) {
    console.log(`[LOG] Processando dados de Não Finalizadas (Orby): ${arquivos.naoFinalizadas}`);
    const dadosNf = processarNaoFinalizadas(arquivos.naoFinalizadas, dadosOperacional);
    console.log(`[LOG] ${dadosNf.length} operador(es) de Não Finalizadas processado(s).`);
    dadosNf.forEach((item) => {
      garantirOperadorOrby(item.matricula, item.nome).naoFinalizadas = item.naoFinalizadas;
    });
  }

  await gerarPainelExcel(
    dadosOperacional,
    path.resolve(outputPainel),
    metaTmo,
    dadosQualidade,
    dadosOrby
  );
}

main().catch((err) => {
  console.error('[ERRO]:', err.message);
  process.exit(1);
});