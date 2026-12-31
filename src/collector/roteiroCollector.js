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
async function fecharBannerCookies(page) {
  const btnCookies = page
    .locator('button:has-text("Aceitar"), button:has-text("Rejeitar"), [aria-label*="Fechar banner" i], [aria-label*="cookie" i]')
    .first();

  if (await btnCookies.isVisible().catch(() => false)) {
    console.log('[LOG] Fechando banner de cookies que cobria o menu lateral...');
    await btnCookies.click({ force: true }).catch(() => {});
    await page.waitForTimeout(1000);
  }
}
async function abrirPainelRoteiro(page) {
  console.log('[LOG] Abrindo painel TIM - Retenção para acessar Roteiro Indevido...');
  await page.goto(URL_TIM_RETENCAO, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });

  console.log('[LOG] Aguardando iframe do Power BI aparecer...');
  await page.waitForSelector('iframe[src*="reportEmbed"]', { timeout: 40000 });
  await page.waitForTimeout(6000);
}

async function fecharBannerCookies(page) {
  const btnCookie = page
    .locator('span[aria-label="Fechar banner de cookies"], span.cc-btn.cc-dismiss, span.cc-close')
    .first();

  if (await btnCookie.isVisible().catch(() => false)) {
    console.log('[LOG] Fechando banner de cookies na página principal...');
    await btnCookie.click({ force: true });
    await page.waitForTimeout(800);
  }
}

async function aguardarFramePowerBI(page, timeoutMs = 30000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const framePbi = page
      .frames()
      .find((f) => f.url().includes('app.powerbi.com/reportEmbed'));
    if (framePbi) return framePbi;
    await page.waitForTimeout(500);
  }
  return null;
}

async function irParaRoteiroOperacional(page) {
  // 1. Fecha o banner de cookies (fora do iframe) para liberar o menu lateral
  await fecharBannerCookies(page);

  // 2. Aguarda o iframe real do Power BI (reportEmbed) aparecer
  const pbiFrame = await aguardarFramePowerBI(page, 30000);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI não encontrado.');
  }

  console.log('[LOG] Entrando em "Roteiro Indevido - Visão Operacional"...');

  const btnSub = pbiFrame
    .locator('div.small-multiples-grid-cell-content')
    .filter({ hasText: /Roteiro Indevido\s*-\s*Visão Operacional/i })
    .first();

  await btnSub.waitFor({ state: 'visible', timeout: 25000 });
  await btnSub.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);

  // Garante que o banner não reapareceu antes do clique
  await fecharBannerCookies(page);

  await btnSub.click({ force: true });
  await page.waitForTimeout(4500); // Aguarda o subrelatório renderizar completamente

  console.log('[LOG] Subrelatório "Roteiro Indevido - Visão Operacional" aberto! Seguindo para o filtro de supervisor...');
}

async function selecionarSupervisorRoteiro(page, nomeSupervisor) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI não encontrado.');
  }

  console.log(`[LOG] Selecionando supervisor em Roteiro Indevido: ${nomeSupervisor}`);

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

  const campoBusca = popup.locator('input.searchInput:visible').first();
  if ((await campoBusca.count()) > 0) {
    await campoBusca.click();
    await campoBusca.fill('');
    await campoBusca.pressSequentially(nomeSupervisor, { delay: 30 });
    await page.waitForTimeout(1500);
  } else {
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

  console.log(`[AVISO] Supervisor "${nomeSupervisor}" não encontrado no filtro de Roteiro Indevido.`);
  return false;
}

async function exportarTabelaRoteiro(page) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI não encontrado.');
  }

  if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
  }

  console.log('[LOG] Rolando até a tabela de Roteiro Indevido...');
  const tabelaRoteiro = pbiFrame
    .locator('div.visual, [role="grid"], [role="treegrid"]')
    .filter({ hasText: /Volume Speech/i })
    .filter({ hasText: /SUPERVISOR/i })
    .first();

  await tabelaRoteiro.waitFor({ state: 'visible', timeout: 25000 });
  await tabelaRoteiro.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);

  // 1. Verifica se está recolhido (+) e expande se precisar
  console.log('[LOG] Verificando se a lista de colaboradores está expandida...');
  const btnExpandir = tabelaRoteiro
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

  // 2. Dá um clique na tabela para habilitar os 3 pontinhos (...)
  console.log('[LOG] Clicando na tabela para habilitar os 3 pontinhos (...)...');
  const alvoFoco = tabelaRoteiro.locator('[role="columnheader"], [role="rowheader"]').first();
  if ((await alvoFoco.count()) > 0 && (await alvoFoco.isVisible().catch(() => false))) {
    await alvoFoco.click();
  } else {
    await tabelaRoteiro.click({ position: { x: 200, y: 40 } });
  }
  await page.waitForTimeout(1000);

  // 3. Clica nos 3 pontinhos (...) mais à direita visíveis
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
    throw new Error('Nenhum botão de 3 pontinhos (...) visível encontrado na tabela de Roteiro Indevido.');
  }
  await page.waitForTimeout(1200);

  // 4. Exporta e salva como roteiro.xlsx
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

  const caminhoFinal = path.join(DOWNLOAD_DIR, 'roteiro.xlsx');
  await download.saveAs(caminhoFinal);
  console.log(`[LOG] Planilha de Roteiro Indevido baixada em: ${caminhoFinal}`);
  return caminhoFinal;
}

module.exports = {
  abrirPainelRoteiro,
  irParaRoteiroOperacional,
  selecionarSupervisorRoteiro,
  exportarTabelaRoteiro,
};