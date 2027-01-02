require('dotenv').config();
const { escolherSupervisor } = require('../src/collector/cliMenu');
const { carregarSupervisoresCache, iniciarSessao } = require('../src/collector/operacionalCollector');
const {
  abrirRelatorioBlueSix,
  irParaAderenciaVisaoAeC,
  selecionarSupervisorAderencia,
  expandirEExportarAderencia,
} = require('../src/collector/aderenciaCollector');

async function main() {
  const supervisores = carregarSupervisoresCache();
  const escolha = await escolherSupervisor(supervisores);
  if (escolha.acao !== 'baixar' && escolha.acao !== 'selecionar') return;

  const { browser, page } = await iniciarSessao();
  try {
    await abrirRelatorioBlueSix(page);
    await irParaAderenciaVisaoAeC(page);
    await selecionarSupervisorAderencia(page, escolha.nome);
    await expandirEExportarAderencia(page);
  } finally {
    await browser.close();
    console.log('[LOG] Navegador encerrado.');
  }
}

main().catch((err) => {
  console.error('[ERRO]:', err.message);
  process.exit(1);
});