require('dotenv').config();
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { iniciarSessao } = require('../src/collector/operacionalCollector');

const RELATORIOS = {
  '1': {
    nome: 'Operacional',
    url: 'https://contactcenter6.aec.com.br/Orbi/modulo-relatorios/visualizar/operacional-tim-operacional-powerbi',
  },
  '2': {
    nome: 'Dashboard Qualidade',
    url: 'https://contactcenter6.aec.com.br/Orbi/modulo-relatorios/visualizar/operacional-tim-dashboard-qualidade-powerbi',
  },
  '3': {
    nome: 'Tim Retenção / Roteiro Indevido',
    url: 'https://contactcenter6.aec.com.br/Orbi/modulo-relatorios/visualizar/empresarial-qualidade-tim-tim-retencao-powerbi',
  },
};

function perguntar(texto) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(texto, (resp) => {
      rl.close();
      resolve(resp.trim());
    });
  });
}

async function inspecionarFrame(contexto, label) {
  const dados = await contexto.evaluate(() => {
    const limpar = (t) => (t || '').replace(/\s+/g, ' ').trim();

    // 1. Botões e elementos de ação (com coordenadas x, y, w, h)
    const botoes = Array.from(
      document.querySelectorAll('button, [role="button"], div.visual-actionButton, a')
    )
      .filter((el) => el.offsetParent !== null)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          texto: limpar(el.innerText || el.textContent).slice(0, 50) || '-',
          ariaLabel: el.getAttribute('aria-label') || '-',
          title: el.getAttribute('title') || '-',
          classe: (el.className || '').toString().slice(0, 40) || '-',
          pos: `x=${Math.round(r.x)}, y=${Math.round(r.y)}, w=${Math.round(r.width)}, h=${Math.round(r.height)}`,
        };
      })
      .filter((b) => b.texto !== '-' || b.ariaLabel !== '-' || b.title !== '-');

    // 2. Filtros / Slicers
    const slicers = Array.from(
      document.querySelectorAll('div.slicer-container, div.visual-slicer, select')
    ).map((el, i) => ({
      idx: i,
      tag: el.tagName,
      id: el.id || '-',
      texto: limpar(el.innerText || el.textContent).slice(0, 80) || '-',
    }));

    // 3. Inputs visíveis
    const inputs = Array.from(document.querySelectorAll('input'))
      .filter((el) => el.offsetParent !== null)
      .map((el, i) => ({
        idx: i,
        type: el.type || 'text',
        id: el.id || '-',
        name: el.name || '-',
        placeholder: el.placeholder || '-',
        ariaLabel: el.getAttribute('aria-label') || '-',
      }));

    // 4. Tabelas / Matrizes do Power BI
    const tabelas = Array.from(
      document.querySelectorAll('div.visual-tableEx, div.visual-pivotTable, table')
    ).map((el, i) => ({
      idx: i,
      classe: (el.className || '').toString().slice(0, 35) || '-',
      resumo: limpar(el.innerText || el.textContent).slice(0, 90) || '-',
    }));

    return { botoes, slicers, inputs, tabelas };
  });

  const linhasLog = [];
  linhasLog.push(`\n==================== [${label}] ====================`);
  linhasLog.push(`URL: ${contexto.url()}`);

  linhasLog.push(`\n--- BOTÕES / AÇÕES (${dados.botoes.length}) ---`);
  dados.botoes.forEach((b, i) => {
    linhasLog.push(
      `[${i}] <${b.tag}> texto="${b.texto}" | aria="${b.ariaLabel}" | title="${b.title}" | ${b.pos} | class="${b.classe}"`
    );
  });

  linhasLog.push(`\n--- FILTROS / SLICERS (${dados.slicers.length}) ---`);
  dados.slicers.forEach((s) => {
    linhasLog.push(`[${s.idx}] <${s.tag}> id="${s.id}" | texto="${s.texto}"`);
  });

  linhasLog.push(`\n--- INPUTS VISÍVEIS (${dados.inputs.length}) ---`);
  dados.inputs.forEach((inp) => {
    linhasLog.push(
      `[${inp.idx}] type="${inp.type}" | id="${inp.id}" | placeholder="${inp.placeholder}" | aria="${inp.ariaLabel}"`
    );
  });

  linhasLog.push(`\n--- TABELAS / MATRIZES (${dados.tabelas.length}) ---`);
  dados.tabelas.forEach((t) => {
    linhasLog.push(`[${t.idx}] class="${t.classe}" | resumo="${t.resumo}"`);
  });

  return linhasLog.join('\n');
}

async function main() {
  console.log('\n======================================================');
  console.log('   INSPETOR DE ELEMENTOS (ORBI / POWER BI)');
  console.log('======================================================');
  console.log('  [1] Operacional');
  console.log('  [2] Dashboard Qualidade');
  console.log('  [3] Tim Retenção / Roteiro Indevido');
  console.log('  [4] Digitar outra URL');
  console.log('======================================================\n');

  const opcao = await perguntar('Qual relatório deseja inspecionar? ');
  let urlAlvo = RELATORIOS[opcao]?.url;

  if (!urlAlvo) {
    urlAlvo = await perguntar('Cole a URL completa do relatório: ');
  }

  const { browser, page } = await iniciarSessao();

  try {
    console.log(`[LOG] Acessando: ${urlAlvo}`);
    await page.goto(urlAlvo, { waitUntil: 'domcontentloaded', timeout: 60000 });

    console.log('[LOG] Aguardando possível iframe do Power BI...');
    await page.waitForSelector('iframe[src*="reportEmbed"]', { timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(7000);

    await perguntar(
      '\n>>> Se quiser, clique manualmente em algum botão/filtro no Chrome agora.\n>>> Quando a tela estiver pronta para leitura, pressione ENTER aqui no terminal...'
    );

    const saidas = [];
    saidas.push(await inspecionarFrame(page, 'PÁGINA PRINCIPAL'));

    const pbiFrame = page
      .frames()
      .find((f) => f.url().includes('app.powerbi.com/reportEmbed'));

    if (pbiFrame) {
      saidas.push(await inspecionarFrame(pbiFrame, 'IFRAME POWER BI (reportEmbed)'));
    } else {
      saidas.push('\n[AVISO] Nenhum iframe app.powerbi.com/reportEmbed encontrado.');
    }

    const relatorioCompleto = saidas.join('\n\n');
    console.log(relatorioCompleto);

    const pastaTmp = path.resolve('./tmp');
    if (!fs.existsSync(pastaTmp)) fs.mkdirSync(pastaTmp, { recursive: true });
    const caminhoTxt = path.join(pastaTmp, 'inspecao.txt');
    fs.writeFileSync(caminhoTxt, relatorioCompleto, 'utf-8');

    console.log(`\n[LOG] Inspeção completa salva em: ${caminhoTxt}`);
  } finally {
    await browser.close();
    console.log('[LOG] Navegador encerrado.');
  }
}

main().catch((err) => {
  console.error('[ERRO]:', err.message);
  process.exit(1);
});