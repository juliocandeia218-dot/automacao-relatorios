const fs = require('fs');
const path = require('path');

const DOWNLOAD_DIR = path.resolve('./tmp/downloads');
const URL_TIM_RETENCAO =
  'https://contactcenter6.aec.com.br/Orbi/modulo-relatorios/visualizar/empresarial-qualidade-tim-tim-retencao-powerbi';

function obterFramePowerBI(page) {
  return page
    .frames()
    .find((f) => f.url().includes('app.powerbi.com/reportEmbed'));
}

async function abrirTimRetencao(page) {
  console.log('[LOG] Abrindo o relatório TIM - Retenção...');
  await page.goto(URL_TIM_RETENCAO, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });

  console.log('[LOG] Aguardando iframe do Power BI (Tim Retenção) aparecer...');
  await page.waitForSelector('iframe[src*="reportEmbed"]', { timeout: 40000 });
  await page.waitForTimeout(6000);
}

async function irParaSubRelatorioRetencaoOperacional(page) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI (Tim Retenção) não encontrado.');
  }

  console.log('[LOG] Clicando no subrelatório "Retenção - Visão Operacional"...');
  const btnSub = pbiFrame
    .locator('[role="button"]')
    .filter({ hasText: /Retenção\s*-?\s*Visão Operacional/i })
    .first();

  await btnSub.waitFor({ state: 'visible', timeout: 25000 });
  await btnSub.click({ force: true });
  await page.waitForTimeout(4000);
}

async function selecionarSupervisorRetencao(page, nomeSupervisor) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI (Tim Retenção) não encontrado.');
  }

  console.log(`[LOG] Selecionando supervisor em Retenção: ${nomeSupervisor}`);

  // Localiza e abre o slicer "Supervisor"
  const slicerSupervisor = pbiFrame
    .locator('div.slicer-container, div.visual-slicer')
    .filter({ hasText: /^Supervisor\b/i })
    .first();

  await slicerSupervisor.waitFor({ state: 'visible', timeout: 25000 });

  const dropdownBtn = slicerSupervisor
    .locator('div.slicer-restatement, div.slicer-dropdown-menu, i.dropdown-chevron')
    .first();

  if ((await dropdownBtn.count()) > 0) {
    await dropdownBtn.click({ force: true });
  } else {
    await slicerSupervisor.click({ force: true });
  }
  await page.waitForTimeout(1500);

  const popup = pbiFrame.locator('div.slicer-dropdown-popup:visible').last();
  await popup.waitFor({ state: 'visible', timeout: 10000 });

  // Tenta pesquisar se houver input de busca visível
  const campoBusca = popup.locator('input.searchInput:visible').first();
  if ((await campoBusca.count()) > 0) {
    await campoBusca.click();
    await campoBusca.fill('');
    await campoBusca.pressSequentially(nomeSupervisor, { delay: 30 });
    await page.waitForTimeout(1500);
  } else {
    // Fallback com rolagem caso o slicer não tenha barra de busca
    const box = await popup.boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    }
    const regexNome = new RegExp(
      nomeSupervisor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'i'
    );
    for (let i = 0; i < 40; i++) {
      const achou = popup.locator('div.slicerItemContainer').filter({ hasText: regexNome }).first();
      if ((await achou.count()) > 0 && (await achou.isVisible())) break;
      await page.mouse.wheel(0, 150);
      await page.waitForTimeout(250);
    }
  }

  const opcao = popup
    .locator('div.slicerItemContainer')
    .filter({
      hasText: new RegExp(
        nomeSupervisor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i'
      ),
    })
    .first();

  if ((await opcao.count()) > 0 && (await opcao.isVisible())) {
    await opcao.click();
    await page.waitForTimeout(2500);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1000);
    console.log(`[LOG] Supervisor "${nomeSupervisor}" selecionado!`);
    return true;
  }

  console.log(`[AVISO] Supervisor "${nomeSupervisor}" não encontrado no filtro de Retenção.`);
  return false;
}

async function rolarEExportarTabelaRetencao(page) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI (Tim Retenção) não encontrado.');
  }

  if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
  }

  console.log('[LOG] Rolando até a tabela de Retenção (com Variação Mês)...');
  const tabelaRetencao = pbiFrame
    .locator('div.visual-pivotTable, div.visual-tableEx')
    .filter({ hasText: /Retenção Mês Anterior|Variação Mês/i })
    .last();

  await tabelaRetencao.waitFor({ state: 'visible', timeout: 25000 });
  await tabelaRetencao.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1000);

  // 1. Verifica se a lista dos colaboradores está recolhida (+) e expande se precisar
  console.log('[LOG] Verificando se a lista de colaboradores está expandida...');
  const btnExpandir = tabelaRetencao
    .locator(
      'i[aria-label="Recolhido"], [role="button"][aria-label="Recolhido"], i.pbi-glyph-explore-content-single, button.expandCollapseButton[aria-expanded="false"]'
    )
    .first();

  if ((await btnExpandir.count()) > 0 && (await btnExpandir.isVisible().catch(() => false))) {
    console.log('[LOG] Lista recolhida (+) encontrada! Expandindo colaboradores...');
    await btnExpandir.click({ force: true });
    await page.waitForTimeout(2500);
    console.log('[LOG] Lista de colaboradores expandida com sucesso!');
  } else {
    console.log('[LOG] Lista de colaboradores já está expandida.');
  }

  // 2. Dá um clique em um elemento interno da tabela para ativar o foco e habilitar os 3 pontinhos (...)
  console.log('[LOG] Clicando na tabela para habilitar o botão de 3 pontinhos (...)...');
  const alvoFoco = tabelaRetencao.locator('[role="columnheader"], [role="rowheader"]').last();
  if ((await alvoFoco.count()) > 0 && (await alvoFoco.isVisible().catch(() => false))) {
    await alvoFoco.click();
  } else {
    await tabelaRetencao.click({ position: { x: 200, y: 40 } });
  }
  await page.waitForTimeout(1000);

  // 3. Clica nos 3 pontinhos (...) mais à direita visíveis na tela
  console.log('[LOG] Clicando nos 3 pontinhos (...) da tabela...');
  const botoesMenu = pbiFrame.locator(
    'button[aria-label*="Mais opções" i]:visible, button[title*="Mais opções" i]:visible, button.vcMenuBtn:visible, [data-testid="visual-more-options-btn"]:visible'
  );
  const totalBotoes = await botoesMenu.count();

  let melhorBotao = null;
  let maiorX = -1;
  for (let i = 0; i < totalBotoes; i++) {
    const b = botoesMenu.nth(i);
    const bBox = await b.boundingBox();
    if (bBox && bBox.x > maiorX) {
      maiorX = bBox.x;
      melhorBotao = b;
    }
  }

  if (melhorBotao) {
    await melhorBotao.click({ force: true });
  } else {
    throw new Error('Nenhum botão de 3 pontinhos (...) visível encontrado na tabela de Retenção.');
  }
  await page.waitForTimeout(1200);

  // 4. Clica em "Exportar dados" -> "Exportar"
  console.log('[LOG] Clicando em "Exportar dados"...');
  const btnExportarMenu = pbiFrame
    .locator('button[title*="Exportar dados" i], div[role="menuitem"]:has-text("Exportar dados"), span:has-text("Exportar dados")')
    .first();
  await btnExportarMenu.waitFor({ state: 'visible', timeout: 10000 });
  await btnExportarMenu.click();
  await page.waitForTimeout(1500);

  console.log('[LOG] Confirmando exportação e aguardando download...');
  const btnConfirmarExport = pbiFrame.locator('button:has-text("Exportar")').last();
  await btnConfirmarExport.waitFor({ state: 'visible', timeout: 10000 });

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    btnConfirmarExport.click(),
  ]);

  const caminhoFinal = path.join(DOWNLOAD_DIR, 'retencao.xlsx');
  await download.saveAs(caminhoFinal);
  console.log(`[LOG] Planilha de Retenção baixada em: ${caminhoFinal}`);
  return caminhoFinal;
}


module.exports = {
  abrirTimRetencao,
  irParaSubRelatorioRetencaoOperacional,
  selecionarSupervisorRetencao,
  rolarEExportarTabelaRetencao,
};