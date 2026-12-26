const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CACHE_SUPERVISORES = path.resolve('./tmp/supervisores.json');
const DOWNLOAD_DIR = path.resolve('./tmp/downloads');
const URL_RELATORIO_OPERACIONAL =
  'https://contactcenter6.aec.com.br/Orbi/modulo-relatorios/visualizar/operacional-tim-operacional-powerbi';

function carregarSupervisoresCache() {
  if (!fs.existsSync(CACHE_SUPERVISORES)) return null;
  const dados = JSON.parse(fs.readFileSync(CACHE_SUPERVISORES, 'utf-8'));
  return dados.supervisores || [];
}

function salvarSupervisoresCache(lista) {
  const dir = path.dirname(CACHE_SUPERVISORES);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    CACHE_SUPERVISORES,
    JSON.stringify({ atualizadoEm: new Date().toISOString(), supervisores: lista }, null, 2),
    'utf-8'
  );
  console.log(`[LOG] ${lista.length} supervisor(es) salvo(s) em: ${CACHE_SUPERVISORES}`);
}

async function iniciarSessao() {
  const url = process.env.PORTAL_URL;
  const user = process.env.PORTAL_USER;
  const pass = process.env.PORTAL_PASS;
  const headless = process.env.HEADLESS === 'true';

  if (!url || !user || !pass) {
    throw new Error('Preencha PORTAL_URL, PORTAL_USER e PORTAL_PASS no arquivo .env');
  }

  console.log('[LOG] Iniciando Google Chrome maximizado...');
  const browser = await chromium.launch({
    channel: 'chrome',
    headless,
    args: ['--start-maximized'],
  });

  const context = await browser.newContext({
    viewport: null,
    acceptDownloads: true,
  });

  const page = await context.newPage();

  console.log(`[LOG] Acessando: ${url}`);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

  console.log('[LOG] Realizando login no Orbi...');
  await page.fill('#Login', user);
  await page.fill('#Password', pass);
  await page.click('button[type="submit"]');

  await page.waitForURL((u) => !u.href.includes('/Account/Login'), { timeout: 30000 }).catch(() => {});
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(2000);

  return { browser, page };
}

async function abrirRelatorioOperacional(page) {
  console.log('[LOG] Abrindo o relatório TIM - Operacional...');
  await page.goto(URL_RELATORIO_OPERACIONAL, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });

  console.log('[LOG] Aguardando iframe do Power BI aparecer...');
  await page.waitForSelector('iframe[src*="reportEmbed"]', { timeout: 40000 });
  await page.waitForTimeout(6000); // Aguarda os visuais/slicers carregarem dentro do iframe
}

function obterFramePowerBI(page) {
  return page
    .frames()
    .find((f) => f.url().includes('app.powerbi.com/reportEmbed'));
}

async function abrirDropdownSupervisor(pbiFrame) {
  await pbiFrame
    .locator('div.slicer-container, div.visual-slicer')
    .first()
    .waitFor({ state: 'visible', timeout: 25000 });

  const slicerContainer = pbiFrame
    .locator('div.slicer-container, div.visual-slicer', { hasText: /Supervisor/i })
    .first();

  const dropdownBtn = slicerContainer
    .locator('div.slicer-restatement, div.slicer-dropdown-menu, i.dropdown-chevron')
    .first();

  if ((await dropdownBtn.count()) > 0) {
    await dropdownBtn.click();
  } else {
    await slicerContainer.click();
  }
  await pbiFrame.waitForTimeout(1500);
}

async function extrairListaSupervisores(page) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    console.log('[AVISO] Iframe do Power BI (reportEmbed) não encontrado.');
    return [];
  }

  console.log('[LOG] Abrindo dropdown de Supervisor para atualizar o cache...');
  await abrirDropdownSupervisor(pbiFrame);

  const popup = pbiFrame.locator('div.slicer-dropdown-popup:visible').last();
  await popup.waitFor({ state: 'visible', timeout: 10000 });

  // Posiciona o mouse no centro da lista (não no campo de pesquisa)
  const box = await popup.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height * 0.65, box.height - 20));
  }

  const supervisoresSet = new Set();
  const regexIgnorar = /^(selecionar tudo|select all|todos|\(em branco\)|\(blank\)|atendidas|tmo|pausa|tempo disponível|rechamada)/i;

  let ultimoTotal = 0;
  let rodadasSemNovidade = 0;

  for (let tentativa = 0; tentativa < 200; tentativa++) {
    // 1. Coleta todos os nomes visíveis agora
    const nomesVisiveis = await popup.evaluate((el) => {
      const spans = Array.from(el.querySelectorAll('div.slicerItemContainer span.slicerText'));
      return spans.map((s) => (s.getAttribute('title') || s.textContent || '').trim());
    });

    nomesVisiveis.forEach((nome) => {
      if (
        nome &&
        !regexIgnorar.test(nome) &&
        !nome.includes('%') &&
        nome.length > 3 &&
        nome !== nome.slice(0, nome.length / 2).repeat(2)
      ) {
        supervisoresSet.add(nome);
      }
    });

    if (supervisoresSet.size > ultimoTotal) {
      ultimoTotal = supervisoresSet.size;
      rodadasSemNovidade = 0;
    } else {
      rodadasSemNovidade++;
    }

    // Só para quando ficar 10 rolagens seguidas sem aparecer nenhum nome novo
    if (rodadasSemNovidade >= 10) {
      break;
    }

    // 2. Encontra o elemento que REALMENTE tem barra de rolagem (scrollHeight > clientHeight)
    const rolou = await popup.evaluate((el) => {
      const candidatos = [el, ...el.querySelectorAll('*')];
      const scrollavel = candidatos.find((node) => node.scrollHeight > node.clientHeight + 5);
      if (scrollavel) {
        const antes = scrollavel.scrollTop;
        scrollavel.scrollTop += 120;
        return scrollavel.scrollTop > antes;
      }
      return false;
    });

    // 3. Fallback: se não conseguiu mover via scrollTop, usa a rodinha do mouse devagar (120px)
    if (!rolou) {
      await page.mouse.wheel(0, 120);
    }

    await page.waitForTimeout(250);
  }

  const supervisores = Array.from(supervisoresSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  if (supervisores.length > 0) {
    salvarSupervisoresCache(supervisores);
  } else {
    console.log('[AVISO] Nenhum supervisor capturado dentro do popup visível.');
  }

  return supervisores;
}

async function selecionarSupervisor(page, nomeSupervisor) {
  const pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI (reportEmbed) não encontrado.');
  }

  console.log(`[LOG] Selecionando supervisor no filtro: ${nomeSupervisor}`);
  await abrirDropdownSupervisor(pbiFrame);

  // Mira apenas no popup VISÍVEL que acabou de abrir
  const popup = pbiFrame.locator('div.slicer-dropdown-popup:visible').last();
  await popup.waitFor({ state: 'visible', timeout: 10000 });

  // 1. Tenta usar a barra de pesquisa interna (se visível)
  const campoBusca = popup.locator('input.searchInput:visible').first();
  if ((await campoBusca.count()) > 0) {
    console.log('[LOG] Digitando no campo de pesquisa do filtro...');
    await campoBusca.click();
    await campoBusca.fill('');
    await campoBusca.pressSequentially(nomeSupervisor, { delay: 30 });
    await page.waitForTimeout(2000); // Aguarda o Power BI filtrar a lista
  }

  // 2. Procura a opção de forma case-insensitive e pelo texto exato ou parcial
  let opcao = popup
    .locator('div.slicerItemContainer')
    .filter({ hasText: new RegExp(nomeSupervisor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') })
    .first();

  if ((await opcao.count()) > 0 && (await opcao.isVisible())) {
    await opcao.click();
    await page.waitForTimeout(2500);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1000);
    console.log(`[LOG] Supervisor "${nomeSupervisor}" selecionado com sucesso!`);
    return true;
  }

  // 3. Fallback: se a pesquisa não filtrou, limpa e rola o dropdown até encontrar
  console.log('[LOG] Opção não apareceu direto após busca. Tentando localizar via scroll...');
  if ((await campoBusca.count()) > 0) {
    await campoBusca.fill('');
    await page.waitForTimeout(1000);
  }

  const box = await popup.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  }

  for (let tentativa = 0; tentativa < 60; tentativa++) {
    opcao = popup
      .locator('div.slicerItemContainer')
      .filter({ hasText: new RegExp(nomeSupervisor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') })
      .first();

    if ((await opcao.count()) > 0 && (await opcao.isVisible())) {
      await opcao.click();
      await page.waitForTimeout(2500);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(1000);
      console.log(`[LOG] Supervisor "${nomeSupervisor}" selecionado via scroll!`);
      return true;
    }

    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(300);
  }

  // Log de debug caso realmente não encontre
  const visiveis = await popup.evaluate((el) =>
    Array.from(el.querySelectorAll('span.slicerText')).map((s) => s.textContent.trim()).slice(0, 10)
  );
  console.log('[DEBUG] Primeiros itens visíveis no popup agora:', visiveis);
  console.log(`[AVISO] Supervisor "${nomeSupervisor}" não encontrado no dropdown.`);
  return false;
}

async function irParaHierarquiaEBaixarOperacional(page) {
  let pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI (reportEmbed) não encontrado.');
  }

  if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
  }

  // 1. Clica na aba "Hierarquia" no menu superior do Power BI
  console.log('[LOG] Navegando para a aba "Hierarquia"...');
  const btnHierarquia = pbiFrame.getByText('Hierarquia', { exact: true }).first();
  await btnHierarquia.click();
  await page.waitForTimeout(5000); // Aguarda a aba Hierarquia carregar

  // Reobtém o frame caso o Power BI tenha atualizado o iframe na troca de aba
  pbiFrame = obterFramePowerBI(page);
  if (!pbiFrame) {
    throw new Error('Iframe do Power BI foi recarregado e não foi encontrado.');
  }

  // 2. Localiza ESPECIFICAMENTE a tabela de colaboradores (que tem o cabeçalho "Operador")
  console.log('[LOG] Descendo até a tabela de colaboradores ("Operador")...');
  const tabelaOperadores = pbiFrame
    .locator('div.visual-tableEx, div.visual-pivotTable')
    .filter({ hasText: /Operador/i })
    .last();

  await tabelaOperadores.waitFor({ state: 'visible', timeout: 25000 });
  await tabelaOperadores.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1000);

  // Move o mouse para o topo direito da tabela de colaboradores para exibir os 3 pontinhos (...)
  const box = await tabelaOperadores.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width - 25, box.y + 15);
    await page.waitForTimeout(1200);
  }

  // 3. Clica nos 3 pontinhos (Mais opções) DENTRO da tabela de colaboradores
  const btnMaisOpcoes = tabelaOperadores
    .locator('button[aria-label*="Mais opções" i], button[title*="Mais opções" i], button.vcMenuBtn')
    .first();

  // Fallback caso o botão fique no container pai do visual
  const alvoMenu = (await btnMaisOpcoes.count()) > 0
    ? btnMaisOpcoes
    : pbiFrame
        .locator('button[aria-label*="Mais opções" i], button[title*="Mais opções" i], button.vcMenuBtn')
        .last();

  console.log('[LOG] Clicando nos 3 pontinhos (...) da tabela de colaboradores...');
  await alvoMenu.click();
  await page.waitForTimeout(1200);

  // 4. Clica em "Exportar dados"
  console.log('[LOG] Clicando em "Exportar dados"...');
  const btnExportarMenu = pbiFrame
    .locator('button[title*="Exportar dados" i], div[role="menuitem"]:has-text("Exportar dados"), span:has-text("Exportar dados")')
    .first();
  await btnExportarMenu.waitFor({ state: 'visible', timeout: 10000 });
  await btnExportarMenu.click();
  await page.waitForTimeout(1500);

  // 5. Confirma no modal "Exportar" e captura o download
  console.log('[LOG] Confirmando exportação e aguardando download...');
  const btnConfirmarExport = pbiFrame
    .locator('button:has-text("Exportar")')
    .last();
  await btnConfirmarExport.waitFor({ state: 'visible', timeout: 10000 });

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    btnConfirmarExport.click(),
  ]);

  const caminhoFinal = path.join(DOWNLOAD_DIR, 'operacional.xlsx');
  await download.saveAs(caminhoFinal);
  console.log(`[LOG] Planilha baixada e renomeada com sucesso para: ${caminhoFinal}`);
  return caminhoFinal;
}

module.exports = {
  carregarSupervisoresCache,
  salvarSupervisoresCache,
  iniciarSessao,
  abrirRelatorioOperacional,
  extrairListaSupervisores,
  selecionarSupervisor,
  irParaHierarquiaEBaixarOperacional,
  DOWNLOAD_DIR,
};