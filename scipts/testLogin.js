require('dotenv').config();
const { escolherSupervisor } = require('../src/collector/cliMenu');
const {
  carregarSupervisoresCache,
  iniciarSessao,
  abrirRelatorioOperacional,
  extrairListaSupervisores,
  selecionarSupervisor,
  irParaHierarquiaEBaixarOperacional,
} = require('../src/collector/operacionalCollector');

async function main() {
  let supervisores = carregarSupervisoresCache();
  let escolha = null;

  if (supervisores && supervisores.length > 0) {
    escolha = await escolherSupervisor(supervisores);
  } else {
    console.log('[LOG] Nenhum cache encontrado. Vamos abrir o portal para buscar a lista primeiro.');
    escolha = { acao: 'atualizar' };
  }

  const { browser, page } = await iniciarSessao();

  try {
    await abrirRelatorioOperacional(page);

    if (escolha.acao === 'atualizar') {
      await extrairListaSupervisores(page);
      console.log('[LOG] Lista atualizada em tmp/supervisores.json!');
    } else if (escolha.acao === 'selecionar') {
      const ok = await selecionarSupervisor(page, escolha.nome);
      if (ok) {
        await irParaHierarquiaEBaixarOperacional(page);
      }
    }

    console.log('\n[LOG] Aguardando 5s antes de encerrar o navegador...');
    await page.waitForTimeout(5000);
  } finally {
    await browser.close();
    console.log('[LOG] Navegador encerrado.');
  }
}

main().catch((err) => {
  console.error('[ERRO]:', err.message);
  process.exit(1);
});