require('dotenv').config();
const readline = require('readline');
const { iniciarSessao } = require('../src/collector/operacionalCollector');
const { abrirDashboardQualidade } = require('../src/collector/qualidadeCollector');

function perguntar(texto) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(texto, (r) => { rl.close(); resolve(r.trim()); }));
}

async function main() {
  const { browser, page } = await iniciarSessao();
  try {
    await abrirDashboardQualidade(page);
    await perguntar(
      '\n>>> No Chrome: abra "+ Filtros", selecione o supervisor, feche o filtro,\n' +
      '>>> role até a matriz com o "+" ao lado do supervisor e passe o mouse nela para aparecerem os 3 pontinhos (...).\n' +
      '>>> Quando estiver assim na tela, pressione ENTER aqui no terminal...'
    );

    const pbiFrame = page.frames().find((f) => f.url().includes('app.powerbi.com/reportEmbed'));
    if (!pbiFrame) {
      console.log('[ERRO] Iframe reportEmbed não encontrado.');
      return;
    }

    const info = await pbiFrame.evaluate(() => {
      // 1. Inspeciona a linha do supervisor (onde fica o "+")
      const celulas = Array.from(document.querySelectorAll('[role="rowheader"], [role="gridcell"], div.pivotTableCellWrap'));
      const linhaSup = celulas.find((el) => /JULIO|HEBERTH|Total/i.test(el.textContent || ''));
      const htmlLinha = linhaSup ? linhaSup.parentElement?.outerHTML?.slice(0, 1500) : 'não achou';

      // 2. Procura qualquer ícone de expansão / "+" na matriz
      const iconesMais = Array.from(
        document.querySelectorAll('button, i, span, svg')
      )
        .filter((el) => {
          const cls = (el.className || '').toString();
          const aria = el.getAttribute('aria-label') || '';
          const title = el.getAttribute('title') || '';
          return /expand|plus|chevron|glyph|vcMenu|Mais op/i.test(cls + ' ' + aria + ' ' + title);
        })
        .map((el) => ({
          tag: el.tagName,
          class: (el.className || '').toString().slice(0, 60),
          aria: el.getAttribute('aria-label') || '-',
          title: el.getAttribute('title') || '-',
        }))
        .slice(0, 30);

      // 3. Lista as matrizes/tabelas com suas coordenadas (x, y, width, height)
      const matrizes = Array.from(document.querySelectorAll('div.visual-pivotTable, div.visual-tableEx')).map((el, i) => {
        const r = el.getBoundingClientRect();
        return {
          idx: i,
          x: Math.round(r.x),
          y: Math.round(r.y),
          w: Math.round(r.width),
          h: Math.round(r.height),
          texto: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 80),
        };
      });

      return { htmlLinha, iconesMais, matrizes };
    });

    console.log('\n--- MATRIZES ENCONTRADAS ---');
    console.table(info.matrizes);
    console.log('\n--- ÍCONES (+ / EXPANDIR / MENU) ---');
    console.table(info.iconesMais);
    console.log('\n--- HTML DA LINHA DO SUPERVISOR ---');
    console.log(info.htmlLinha);
  } finally {
    await browser.close();
  }
}

main().catch((err) => console.error('[ERRO]:', err.message));