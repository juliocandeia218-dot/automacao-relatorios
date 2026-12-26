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

module.exports = { escolherSupervisor };