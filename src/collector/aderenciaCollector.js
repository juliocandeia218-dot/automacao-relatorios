const fs = require('fs');
const path = require('path');

const DOWNLOAD_DIR = path.resolve('./tmp/downloads');
const URL_BLUE_SIX =
  'https://contactcenter6.aec.com.br/Orbi/modulo-relatorios/visualizar/empresarial-qualidade-tim-blue-six-powerbi';

function obterFramePowerBI(page) {
  return page
    .frames()
    .find((f) => f.url().includes('app.powerbi.com/reportEmbed'));
}

async function abrirRelatorioBlueSix(page) {
  console.log('[LOG] Abrindo o relatório Qualidade Tim - BLUE SIX...');
  await page.goto(URL_BLUE_SIX, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });

  console.log('[LOG] Aguardando iframe do Power BI (BLUE SIX) aparecer...');
  await page.waitForSelector('iframe[src*="reportEmbed"]', { timeout: 40000 });
  await page.waitForTimeout(5000);
}

async function irParaAderenciaVisaoAeC(page) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI (BLUE SIX) não encontrado.');
  }

  console.log('[LOG] Entrando em "Aderência_IA - Visão AeC"...');

  // Clique nativo direto no DOM do iframe (ignora sobreposição visual)
  const clicouViaDom = await pbiFrame.evaluate(() => {
    const candidatos = Array.from(
      document.querySelectorAll('div.small-multiples-grid-cell-content, [role="button"], button, span')
    );
    const alvo = candidatos.find((el) =>
      /Ader[êe]ncia[\s_]*IA[\s-]*Vis[ãa]o\s*AeC/i.test(
        (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim()
      )
    );
    if (!alvo) return false;
    alvo.scrollIntoView({ block: 'center' });
    alvo.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    alvo.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    alvo.click();
    return true;
  });

  if (!clicouViaDom) {
    const btnSub = pbiFrame
      .locator('div.small-multiples-grid-cell-content, [role="button"]')
      .filter({ hasText: /Ader[êe]ncia[\s_]*IA[\s-]*Vis[ãa]o\s*AeC/i })
      .first();
    await btnSub.waitFor({ state: 'visible', timeout: 25000 });
    await btnSub.scrollIntoViewIfNeeded();
    await btnSub.click({ force: true });
  }

  await page.waitForTimeout(4500);
  console.log('[LOG] Subrelatório "Aderência_IA - Visão AeC" aberto! Seguindo para o filtro...');
}

async function selecionarSupervisorAderencia(page, nomeSupervisor) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI (BLUE SIX) não encontrado.');
  }

  console.log(`[LOG] Selecionando supervisor em Aderência: ${nomeSupervisor}`);

  const slicerSupervisor = pbiFrame
    .locator('div.slicer-container, div.visual-slicer')
    .filter({ hasText: /Supervisor/i })
    .first();

  await slicerSupervisor.waitFor({ state: 'visible', timeout: 30000 });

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

  const campoBusca = popup.locator('input.searchInput:visible').first();
  if ((await campoBusca.count()) > 0) {
    await campoBusca.click();
    await campoBusca.fill('');
    await campoBusca.pressSequentially(nomeSupervisor, { delay: 30 });
    await page.waitForTimeout(2000);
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

  console.log(`[AVISO] Supervisor "${nomeSupervisor}" não encontrado em Aderência.`);
  return false;
}

async function expandirEExportarAderencia(page) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI (BLUE SIX) não encontrado.');
  }

  if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
  }

  console.log('[LOG] Rolando até a tabela da equipe em Aderência...');
  const tabela = pbiFrame
    .locator('div.visual-pivotTable, div.visual-tableEx')
    .filter({ hasText: /Supervisor|Operador|Nome|Ader/i })
    .last();

  await tabela.waitFor({ state: 'visible', timeout: 25000 });
  await tabela.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);

  // Expande a lista (+) caso esteja recolhida
  console.log('[LOG] Verificando se a lista de colaboradores está expandida...');
  const btnExpandir = tabela
    .locator('i.pbi-glyph-plus, [aria-label*="Expandir" i], button.expandButton')
    .first();

  if ((await btnExpandir.count()) > 0 && (await btnExpandir.isVisible().catch(() => false))) {
    console.log('[LOG] Lista recolhida (+) encontrada! Expandindo colaboradores...');
    await btnExpandir.click({ force: true });
    await page.waitForTimeout(2500);
  }

  // Clica na tabela para habilitar os 3 pontinhos (...)
  console.log('[LOG] Clicando na tabela para habilitar os 3 pontinhos (...)...');
  const box = await tabela.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width - 25, box.y + 15);
    await page.waitForTimeout(1000);
  }

  const btnMaisOpcoes = tabela
    .locator('button[aria-label*="Mais opções" i], button[title*="Mais opções" i], button.vcMenuBtn')
    .first();

  const alvoMenu =
    (await btnMaisOpcoes.count()) > 0
      ? btnMaisOpcoes
      : pbiFrame
          .locator('button[aria-label*="Mais opções" i], button[title*="Mais opções" i], button.vcMenuBtn')
          .last();

  console.log('[LOG] Clicando nos 3 pontinhos (...) da tabela...');
  await alvoMenu.click();
  await page.waitForTimeout(1200);

  console.log('[LOG] Clicando em "Exportar dados"...');
  const btnExportarMenu = pbiFrame
    .locator(
      'button[title*="Exportar dados" i], div[role="menuitem"]:has-text("Exportar dados"), span:has-text("Exportar dados")'
    )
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

  const caminhoFinal = path.join(DOWNLOAD_DIR, 'aderencia.xlsx');
  await download.saveAs(caminhoFinal);
  console.log(`[LOG] Planilha de Aderência baixada em: ${caminhoFinal}`);
  return caminhoFinal;
}

module.exports = {
  abrirRelatorioBlueSix,
  irParaAderenciaVisaoAeC,
  selecionarSupervisorAderencia,
  expandirEExportarAderencia,
};