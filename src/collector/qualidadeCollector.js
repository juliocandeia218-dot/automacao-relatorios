const fs = require('fs');
const path = require('path');

const DOWNLOAD_DIR = path.resolve('./tmp/downloads');
const URL_DASH_QUALIDADE =
  'https://contactcenter6.aec.com.br/Orbi/modulo-relatorios/visualizar/operacional-tim-dashboard-qualidade-powerbi';

function obterFramePowerBI(page) {
  return page
    .frames()
    .find((f) => f.url().includes('app.powerbi.com/reportEmbed'));
}

async function abrirDashboardQualidade(page) {
  console.log('[LOG] Abrindo o relatório TIM - Dashboard Qualidade...');
  await page.goto(URL_DASH_QUALIDADE, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });

  console.log('[LOG] Aguardando iframe do Power BI (Qualidade) aparecer...');
  await page.waitForSelector('iframe[src*="reportEmbed"]', { timeout: 40000 });
  await page.waitForTimeout(6000);
}

async function selecionarSupervisorQualidade(page, nomeSupervisor) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI (Dashboard Qualidade) não encontrado.');
  }

  await pbiFrame
    .locator('div.visualContainer, div.visual-slicer')
    .first()
    .waitFor({ state: 'visible', timeout: 30000 })
    .catch(() => {});

  // 1. Clica no botão "+ Filtros" (no Dashboard Qualidade ele é uma imagem/shape no canto superior direito)
  console.log('[LOG] Abrindo painel "+ Filtros"...');
  const iframeEl = await page.locator('iframe[src*="reportEmbed"]').first();
  const frameBox = await iframeEl.boundingBox();

  const btnFiltrosSemTexto = pbiFrame
    .locator('div.visual-actionButton, div.visual-image')
    .filter({ hasText: /Filtros/i })
    .first();

  if ((await btnFiltrosSemTexto.count()) > 0 && (await btnFiltrosSemTexto.isVisible())) {
    await btnFiltrosSemTexto.click({ force: true });
  } else if (frameBox) {
    // Coordenada relativa exata do botão "+ Filtros" no canto superior direito do iframe
    const x = frameBox.x + frameBox.width * 0.94;
    const y = frameBox.y + frameBox.height * 0.085;
    console.log(`[LOG] Clicando no "+ Filtros" por coordenada relativa (${Math.round(x)}, ${Math.round(y)})...`);
    await page.mouse.click(x, y);
  }
  await page.waitForTimeout(2000);

  // 2. Localiza e abre o dropdown de Supervisor
  console.log(`[LOG] Selecionando supervisor em Qualidade: ${nomeSupervisor}`);
  const slicerSupervisor = pbiFrame
    .locator('div.slicer-container, div.visual-slicer')
    .filter({ hasText: /Supervisor/i })
    .first();

  const dropdownBtn = slicerSupervisor
    .locator('div.slicer-restatement, div.slicer-dropdown-menu, i.dropdown-chevron')
    .first();

  if ((await dropdownBtn.count()) > 0) {
    await dropdownBtn.click({ force: true });
  } else {
    await slicerSupervisor.click({ force: true });
  }
  await page.waitForTimeout(1500);

  // 3. Pesquisa no popup visível e clica no nome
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
    await page.waitForTimeout(2000);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1000);
  } else {
    throw new Error(`Supervisor "${nomeSupervisor}" não encontrado em Dashboard Qualidade.`);
  }

  // 4. Fecha o painel de filtros (clica em CLOSE ou na coordenada relativa abaixo à direita)
  const btnClose = pbiFrame.getByText(/^\s*CLOSE\s*$/i).first();
  if ((await btnClose.count()) > 0 && (await btnClose.isVisible())) {
    console.log('[LOG] Fechando painel de filtros (CLOSE)...');
    await btnClose.click();
    await page.waitForTimeout(1500);
  } else if (frameBox) {
    const xClose = frameBox.x + frameBox.width * 0.94;
    const yClose = frameBox.y + frameBox.height * 0.285;
    await page.mouse.click(xClose, yClose);
    await page.waitForTimeout(1500);
  }
}

async function rolarEMarcarIndicador(page, slicerIndicadores, nomeInd) {
  const regex = new RegExp(`^\\s*${nomeInd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');

  // 1. Tenta localizar sem rolar (caso já esteja visível)
  let item = slicerIndicadores.locator('div.slicerItemContainer').filter({ hasText: regex }).first();
  if ((await item.count()) > 0 && (await item.isVisible())) {
    await item.scrollIntoViewIfNeeded();
    await item.click();
    await page.waitForTimeout(500);
    console.log(`  [+] Marcado: ${nomeInd}`);
    return true;
  }

  // 2. Posiciona o mouse sobre o slicer para o scroll agir nele
  const box = await slicerIndicadores.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  }

  // 3. Rola para baixo em passos curtos até encontrar o indicador
  for (let tentativa = 0; tentativa < 25; tentativa++) {
    const rolou = await slicerIndicadores.evaluate((el) => {
      const candidatos = [el, ...el.querySelectorAll('*')];
      const scrollavel = candidatos.find((node) => node.scrollHeight > node.clientHeight + 5);
      if (scrollavel) {
        scrollavel.scrollTop += 150;
        return true;
      }
      return false;
    });

    if (!rolou) {
      await page.mouse.wheel(0, 150);
    }
    await page.waitForTimeout(300);

    item = slicerIndicadores.locator('div.slicerItemContainer').filter({ hasText: regex }).first();
    if ((await item.count()) > 0 && (await item.isVisible())) {
      await item.click();
      await page.waitForTimeout(500);
      console.log(`  [+] Marcado (após rolar): ${nomeInd}`);
      return true;
    }
  }

  console.log(`  [!] Não encontrado mesmo após rolar: ${nomeInd}`);
  return false;
}

async function selecionarIndicadoresEExportarQualidade(page) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI (Dashboard Qualidade) não encontrado.');
  }

  if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
  }

  const indicadoresAlvo = ['NPS', 'Transf. Pesq. Sem Expurgo', 'Desconexão'];
  console.log('[LOG] Localizando slicer "Seleção Indicadores:"...');

  const slicerIndicadores = pbiFrame
    .locator('div.slicer-container, div.visual-slicer')
    .filter({ hasText: /Seleção Indicadores/i })
    .first();

  await slicerIndicadores.waitFor({ state: 'visible', timeout: 25000 });
  await slicerIndicadores.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1000);

  // 1. Limpa seleções padrão: volta ao topo e clica em "Selecionar tudo" 2x
  await slicerIndicadores.evaluate((el) => {
    const candidatos = [el, ...el.querySelectorAll('*')];
    const scrollavel = candidatos.find((node) => node.scrollHeight > node.clientHeight + 5);
    if (scrollavel) scrollavel.scrollTop = 0;
  }).catch(() => {});
  await page.waitForTimeout(400);

  const itemSelecionarTudo = slicerIndicadores
    .locator('div.slicerItemContainer')
    .filter({ hasText: /Selecionar tudo|Select all/i })
    .first();

  if ((await itemSelecionarTudo.count()) > 0) {
    console.log('[LOG] Limpando seleções padrão ("Selecionar tudo" 2x)...');
    await itemSelecionarTudo.scrollIntoViewIfNeeded();
    await itemSelecionarTudo.click();
    await page.waitForTimeout(800);
    await itemSelecionarTudo.click();
    await page.waitForTimeout(1000);
  }

  // 2. Marca os 3 indicadores segurando CTRL (rolando se necessário para achar Desconexão)
  console.log('[LOG] Selecionando indicadores com Ctrl pressionado...');
  await page.keyboard.down('Control');
  try {
    for (const nomeInd of indicadoresAlvo) {
      await rolarEMarcarIndicador(page, slicerIndicadores, nomeInd);
    }
  } finally {
    await page.keyboard.up('Control');
  }

  await page.waitForTimeout(3000);

  // 3. Localiza a matriz principal (Supervisor / NPS / Transf. / Desconexão)
  console.log('[LOG] Localizando a matriz principal de Qualidade...');
  const tabelaQualidade = pbiFrame
    .locator('div.visual-pivotTable, div.visual-tableEx')
    .filter({ hasText: /Supervisor/i })
    .last();

  await tabelaQualidade.waitFor({ state: 'visible', timeout: 20000 });
  await tabelaQualidade.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);

  // 4. Clica no botão "+" pequeninho exato revelado pelo inspetor (aria-label="Recolhido")
  console.log('[LOG] Expandindo a equipe do supervisor (clicando no "+" recolhido)...');
  const btnExpandir = tabelaQualidade
    .locator('i[aria-label="Recolhido"], i.pbi-glyph-explore-content-single')
    .first();

  if ((await btnExpandir.count()) > 0 && (await btnExpandir.isVisible())) {
    await btnExpandir.click({ force: true });
    await page.waitForTimeout(2500); // Aguarda todos os operadores da equipe aparecerem
    console.log('[LOG] Equipe expandida com sucesso!');
  } else {
    console.log('[AVISO] Ícone "+" (Recolhido) não encontrado — a equipe pode já estar expandida.');
  }

 // 5. Move o mouse para o canto superior direito da matriz principal (para aparecer a barra de ícones da 2ª imagem)
  console.log('[LOG] Passando o mouse na matriz principal para exibir os 3 pontinhos (...)...');
  const box = await tabelaQualidade.boundingBox();
  if (!box) {
    throw new Error('Não foi possível obter a posição da matriz principal de Qualidade.');
  }

  // Passa o mouse no centro da matriz primeiro (para tirar o foco do slicer "Seleção Indicadores")
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.waitForTimeout(600);
  // Depois leva o mouse para o canto superior direito da matriz (onde ficam ↑ ↓ ↓↓ ⑂ ≡ ... )
  await page.mouse.move(box.x + box.width - 20, box.y + 12);
  await page.waitForTimeout(1200);

  // 6. Clica EXATAMENTE nos 3 pontinhos (...) que estão MAIS À DIREITA na tela (maior coordenada X)
  console.log('[LOG] Clicando nos 3 pontinhos (...) da matriz principal (canto direito)...');
  const botoesMenu = pbiFrame.locator(
    'button[aria-label*="Mais opções" i]:visible, button[title*="Mais opções" i]:visible, button.vcMenuBtn:visible'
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
    console.log(`[LOG] Botão "..." mais à direita encontrado em X=${Math.round(maiorX)}. Clicando...`);
    await melhorBotao.click({ force: true });
  } else {
    throw new Error('Nenhum botão de 3 pontinhos (...) visível encontrado na matriz.');
  }
  await page.waitForTimeout(1200);

  // 7. Clica em "Exportar dados" -> "Exportar"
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

  const caminhoFinal = path.join(DOWNLOAD_DIR, 'qualidade.xlsx');
  await download.saveAs(caminhoFinal);
  console.log(`[LOG] Planilha de Qualidade baixada em: ${caminhoFinal}`);
  return caminhoFinal;
}

module.exports = {
  abrirDashboardQualidade,
  selecionarSupervisorQualidade,
  selecionarIndicadoresEExportarQualidade,
};