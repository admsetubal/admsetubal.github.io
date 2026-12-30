import * as base from '../dados/base.js';
import { perguntar } from '../nucleo/dom.js';

function quando(ficheiro) {
  const m = ficheiro.name.match(/(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]} às ${m[4]}:${m[5]}`;
  return `${new Date(ficheiro.lastModified).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })} (data do ficheiro)`;
}

/** Mostra o que está dentro do ficheiro e pergunta se é mesmo esse. */
export async function confirmarBackup(ficheiro, bytes, senha, titulo) {
  const r = await base.inspecionar(bytes, senha);
  const resposta = await perguntar({
    titulo,
    texto: 'Este backup contém:',
    detalhes: [
      ['Feito em', quando(ficheiro)],
      ['Igreja', r.igreja ?? 'Sem nome'],
      ['Membros', r.membros],
      ['Visitantes', r.visitantes],
      ['Pessoas com PIN', r.pessoas],
    ],
    opcoes: [{ nome: 'Usar este backup', valor: 'sim', principal: true }, { nome: 'Cancelar', valor: '' }],
  });
  return resposta === 'sim';
}
