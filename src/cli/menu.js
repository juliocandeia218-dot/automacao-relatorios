const readline = require('readline');

function perguntar(texto) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(texto, (resposta) => {
      rl.close();
      resolve(resposta.trim());
    });
  });
}

async function escolherSupervisor(supervisores) {
  console.log('\n======================================================');
  console.log('   SUPERVISORES DISPONÍVEIS (MODO ADM)');
  console.log('======================================================');

  supervisores.forEach((sup, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    console.log(`  [${num}] ${sup}`);
  });

  console.log('------------------------------------------------------');
  console.log('  [00] Atualizar lista de supervisores no portal');
  console.log('======================================================\n');

  while (true) {
    const escolha = await perguntar('Digite o número do supervisor desejado: ');

    if (escolha === '0' || escolha === '00') {
      return { acao: 'atualizar' };
    }

    const index = Number(escolha) - 1;
    if (!Number.isNaN(index) && index >= 0 && index < supervisores.length) {
      return { acao: 'selecionar', nome: supervisores[index] };
    }

    console.log('Opção inválida. Tente novamente.\n');
  }
}
async function escolherRelatorio() {
  console.log('\n======================================================');
  console.log('   QUAL RELATÓRIO VOCÊ DESEJA ATUALIZAR?');
  console.log('======================================================');
  console.log('  [1] Operacional (TMO, Rechamada, Disp., Pausas, Logado)');
  console.log('  [2] Dashboard Qualidade (NPS, Transf., Desconexão)');
  console.log('  [3] Orby - Retenção');
  console.log('  [4] Orby - Roteiro Indevido');
  console.log('  [5] Orby - Aderência Agente de Contas');
  console.log('  [6] Orby - Não Finalizadas');
  console.log('  [7] TODOS os relatórios');
  console.log('======================================================\n');

  while (true) {
    const escolha = await perguntar('Digite a opção desejada (1 a 7): ');
    if (escolha === '1') return 'operacional';
    if (escolha === '2') return 'qualidade';
    if (escolha === '3') return 'retencao';
    if (escolha === '4') return 'roteiro';
    if (escolha === '5') return 'aderencia';
    if (escolha === '6') return 'naoFinalizadas';
    if (escolha === '7') return 'todos';
    console.log('Opção inválida. Digite de 1 a 7.\n');
  }
}

module.exports = { escolherSupervisor, escolherRelatorio };

