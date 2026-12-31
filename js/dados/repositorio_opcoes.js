import { alterar, consultar } from './base.js';

/** Partes do cadastro que se ligam e desligam em Configurações. */
export async function obterOpcoes() {
  const linhas = await consultar('SELECT chave, valor FROM opcoes');
  return Object.fromEntries(linhas.map((l) => [l.chave, l.valor === '1']));
}

export const guardarOpcao = (chave, ligada) => alterar({
  sql: 'INSERT INTO opcoes(chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor',
  valores: [chave, ligada ? '1' : '0'],
});
