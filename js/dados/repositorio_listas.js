import { simplificar } from '../nucleo/texto.js';
import { alterar, consultar } from './base.js';

/** Cada lista sabe onde é usada, para só deixar apagar o que está livre. */
export const LISTAS = {
  cargos: {
    nome: 'Cargos Ministeriais', novo: 'Novo cargo', adicionar: 'Adicionar cargo',
    usos: ['SELECT count(*) FROM membro_cargos WHERE cargo_id = t.id'],
  },
  departamentos: {
    nome: 'Departamentos', novo: 'Novo departamento', adicionar: 'Adicionar departamento',
    usos: ['SELECT count(*) FROM membro_departamentos WHERE departamento_id = t.id',
      'SELECT count(*) FROM eventos WHERE departamento_id = t.id'],
  },
  congregacoes: {
    nome: 'Congregações', novo: 'Nova congregação', adicionar: 'Adicionar congregação',
    nota: 'O campo só aparece na ficha quando houver mais do que uma congregação ativa.',
    usos: ['SELECT count(*) FROM membros WHERE congregacao_id = t.id'],
  },
  ministerios: {
    opcao: 'usar_ministerios', nome: 'Ministérios', novo: 'Novo ministério', adicionar: 'Adicionar ministério',
    usos: ['SELECT count(*) FROM membro_ministerios WHERE ministerio_id = t.id'],
  },
  grupos: {
    opcao: 'usar_grupos', nome: 'Grupos ou células', novo: 'Novo grupo ou célula', adicionar: 'Adicionar grupo',
    usos: ['SELECT count(*) FROM membros WHERE grupo_id = t.id'],
  },
  categorias_agenda: {
    nome: 'Categorias da agenda', novo: 'Nova categoria', adicionar: 'Adicionar nova categoria',
    usos: ['SELECT count(*) FROM eventos WHERE categoria_id = t.id'],
  },
};

const tabela = (lista) => {
  if (!Object.hasOwn(LISTAS, lista)) throw new Error('Lista desconhecida.');
  return lista;
};

export function obterLista(lista) {
  const usos = LISTAS[tabela(lista)].usos.map((u) => `(${u})`).join(' + ');
  const extra = lista === 'cargos' ? ', exige_departamento' : '';
  return consultar(`SELECT id, nome, ativo${extra}, ${usos} AS usos FROM ${lista} t ORDER BY ordem, nome COLLATE NOCASE`);
}

const igual = (a, b) => a.normalize('NFC').toLocaleLowerCase('pt-PT') === b.normalize('NFC').toLocaleLowerCase('pt-PT');

async function validarNome(lista, nome, id) {
  const limpo = nome.trim().replace(/\s+/g, ' ');
  if (!limpo) throw new Error('Escreva o nome.');
  const repetido = (await obterLista(lista)).find((i) => i.id !== id && igual(i.nome, limpo));
  if (repetido) {
    throw new Error(repetido.ativo
      ? `“${repetido.nome}” já está na lista.`
      : `“${repetido.nome}” já existe, mas está desativado. Reative-o na lista.`);
  }
  return limpo;
}

/** Um cargo de líder pede sempre o departamento, mesmo que seja apagado e criado de novo. */
const marcarLider = (lista, nome) => (lista === 'cargos' && simplificar(nome).startsWith('lider')
  ? [{ sql: 'UPDATE cargos SET exige_departamento = 1 WHERE nome = ?', valores: [nome] }] : []);

export async function adicionarItem(lista, nome) {
  const limpo = await validarNome(lista, nome);
  await alterar({
    sql: `INSERT INTO ${lista}(id, nome, ordem) VALUES (?, ?, (SELECT coalesce(max(ordem), 0) + 1 FROM ${lista}))`,
    valores: [crypto.randomUUID(), limpo],
  }, ...marcarLider(lista, limpo));
}

export async function mudarNome(lista, id, nome) {
  const limpo = await validarNome(lista, nome, id);
  await alterar({ sql: `UPDATE ${tabela(lista)} SET nome = ? WHERE id = ?`, valores: [limpo, id] }, ...marcarLider(lista, limpo));
}

export const mudarEstado = (lista, id, ativo) => alterar({
  sql: `UPDATE ${tabela(lista)} SET ativo = ? WHERE id = ?`, valores: [ativo ? 1 : 0, id],
});

export const exigirDepartamento = (id, exige) => alterar({
  sql: 'UPDATE cargos SET exige_departamento = ? WHERE id = ?', valores: [exige ? 1 : 0, id],
});

export const apagarItem = (lista, id) => alterar({
  sql: `DELETE FROM ${tabela(lista)} WHERE id = ?`, valores: [id],
});

export const guardarOrdem = (lista, ids) => alterar(...ids.map((id, i) => ({
  sql: `UPDATE ${tabela(lista)} SET ordem = ? WHERE id = ?`, valores: [i + 1, id],
})));
