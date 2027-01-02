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

  const btnSub = pbiFrame
    .locator('div.small-multiples-grid-cell-content, [role="button"], button')
    .filter({ hasText: /Ader[êe]ncia[\s_]*IA[\s-]*Vis[ãa]o\s*AeC/i })
    .first();

  await btnSub.waitFor({ state: 'visible', timeout: 25000 });
  await btnSub.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);

  let abriu = false;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const box = await btnSub.boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(200);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    } else {
      await btnSub.click({ force: true });
    }

    await page.waitForTimeout(3500);

    const naTelaErrada = await pbiFrame
      .getByText(/LIGAÇÕES NÃO ATENDIMENTO/i)
      .first()
      .isVisible()
      .catch(() => false);

    if (!naTelaErrada) {
      abriu = true;
      break;
    }

    console.log(`[AVISO] Tentativa ${tentativa} não trocou de tela ainda. Tentando novamente...`);
  }

  if (!abriu) {
    throw new Error(
      'Não foi possível abrir "Aderência_IA - Visão AeC". A tela continuou em "Não Atendidas".'
    );
  }

  await page.waitForTimeout(2000);
  console.log('[LOG] Subrelatório "Aderência_IA - Visão AeC" aberto com sucesso!');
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

  console.log('[LOG] Localizando o título "Matriz Operacional" (h3.preTextWithEllipsis)...');

  // 1. Localiza exatamente o heading "Matriz Operacional"
  const tituloMatriz = pbiFrame
    .locator('h3.preTextWithEllipsis, [role="heading"]')
    .filter({ hasText: /^Matriz Operacional$/i })
    .first();

  await tituloMatriz.waitFor({ state: 'visible', timeout: 25000 });
  await tituloMatriz.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);

  // 2. Sobe diretamente para o container da própria Matriz Operacional
  const visualMatriz = tituloMatriz.locator(
    'xpath=ancestor::div[contains(@class, "visualWrapper") or contains(@class, "visualContainer")][1]'
  );

  await visualMatriz.waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForTimeout(500);

  // 3. Verifica se a equipe está recolhida (+) DENTRO da Matriz Operacional e expande
  console.log('[LOG] Verificando se a equipe está expandida na Matriz Operacional...');
  const btnExpandir = visualMatriz
    .locator(
      'i[aria-label="Recolhido"], [role="button"][aria-label="Recolhido"], i.pbi-glyph-explore-content-single, button.expandCollapseButton[aria-expanded="false"]'
    )
    .first();

  if ((await btnExpandir.count()) > 0 && (await btnExpandir.isVisible().catch(() => false))) {
    console.log('[LOG] Lista recolhida (+) encontrada! Expandindo colaboradores...');
    await btnExpandir.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await btnExpandir.click({ force: true });
    await page.waitForTimeout(2500);
    await tituloMatriz.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    console.log('[LOG] Equipe expandida com sucesso!');
  } else {
    console.log('[LOG] Equipe já está expandida.');
  }

  // 4. Dá um clique simples dentro da Matriz Operacional para focar e exibir os 3 pontinhos (...)
  console.log('[LOG] Clicando na Matriz Operacional para exibir os 3 pontinhos (...)...');
  const alvoFoco = visualMatriz
    .locator('[role="columnheader"], [role="rowheader"], h3.preTextWithEllipsis')
    .first();

  if ((await alvoFoco.count()) > 0 && (await alvoFoco.isVisible().catch(() => false))) {
    await alvoFoco.click();
  } else {
    await visualMatriz.click({ position: { x: 200, y: 40 } });
  }
  await page.waitForTimeout(1000);

  // 5. Procura os 3 pontinhos (...) visíveis na mesma faixa vertical da Matriz Operacional
  const seletorMaisOpcoes =
    '[data-testid="visual-more-options-btn"], button[aria-label*="Mais opções" i], button[title*="Mais opções" i], button.vcMenuBtn';

  const boxTitulo = await tituloMatriz.boundingBox();
  let btnMaisOpcoes = null;

  const candidatoInterno = visualMatriz.locator(seletorMaisOpcoes).first();
  if (await candidatoInterno.isVisible().catch(() => false)) {
    btnMaisOpcoes = candidatoInterno;
  } else if (boxTitulo) {
    const botoesVisiveis = pbiFrame.locator(seletorMaisOpcoes);
    const total = await botoesVisiveis.count();
    let maiorX = 250; // ignora barra lateral / CAPA

    for (let i = 0; i < total; i++) {
      const b = botoesVisiveis.nth(i);
      if (!(await b.isVisible().catch(() => false))) continue;
      const bBox = await b.boundingBox();
      if (
        bBox &&
        bBox.y >= boxTitulo.y - 60 &&
        bBox.y <= boxTitulo.y + 80 &&
        bBox.x > maiorX
      ) {
        maiorX = bBox.x;
        btnMaisOpcoes = b;
      }
    }
  }

  if (!btnMaisOpcoes) {
    throw new Error('Botão de 3 pontinhos (...) não encontrado na faixa da Matriz Operacional.');
  }

  console.log('[LOG] Clicando nos 3 pontinhos (...) da Matriz Operacional...');
  await btnMaisOpcoes.click();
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