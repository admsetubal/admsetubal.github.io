import { simplificar } from '../nucleo/texto.js';
import { alterar, consultar } from './base.js';

const CAMPOS = ['nome', 'telefone', 'data_visita', 'culto', 'convidado_por', 'observacoes', 'autoriza_anuncio'];

/** A mesma pessoa reconhece-se pelo telefone; sem ele, pelo nome. */
const chave = (v) => (v.telefone ? `t:${v.telefone}` : `n:${simplificar(v.nome)}`);

export async function visitasDoMes(anoMes) {
  const todas = await consultar('SELECT * FROM visitantes WHERE data_visita < ? ORDER BY data_visita, criado_em, rowid', [`${anoMes}-99`]);
  const vezes = new Map();
  for (const v of todas) {
    v.vez = (vezes.get(chave(v)) ?? 0) + 1;
    vezes.set(chave(v), v.vez);
  }
  const visitas = todas.filter((v) => v.data_visita.startsWith(anoMes)).reverse();
  return {
    visitas,
    pessoas: new Set(visitas.map(chave)).size,
    membros: new Set(visitas.filter((v) => v.membro_id).map(chave)).size,
  };
}

export const obterVisitante = (id) => consultar('SELECT * FROM visitantes WHERE id = ?', [id]).then(([v]) => v);

export function guardarVisitante(dados) {
  const valores = CAMPOS.map((c) => dados[c] ?? null);
  return alterar(dados.id
    ? { sql: `UPDATE visitantes SET ${CAMPOS.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, valores: [...valores, dados.id] }
    : {
      sql: `INSERT INTO visitantes(id, ${CAMPOS.join(', ')}) VALUES (?, ${CAMPOS.map(() => '?').join(', ')})`,
      valores: [crypto.randomUUID(), ...valores],
    });
}

export const apagarVisitante = (id) => alterar({ sql: 'DELETE FROM visitantes WHERE id = ?', valores: [id] });

export async function obterAnuncio() {
  const [[modelo], [igreja]] = await Promise.all([
    consultar("SELECT corpo FROM modelos_texto WHERE tipo = 'anuncio_visitantes' AND padrao = 1"),
    consultar('SELECT telefone_anuncios FROM igreja WHERE id = 1'),
  ]);
  return { corpo: modelo?.corpo ?? '{lista}', telefone: igreja?.telefone_anuncios ?? null, temIgreja: !!igreja };
}

export const guardarAnuncio = ({ corpo, telefone }) => alterar(
  { sql: "UPDATE modelos_texto SET corpo = ? WHERE tipo = 'anuncio_visitantes' AND padrao = 1", valores: [corpo] },
  { sql: 'UPDATE igreja SET telefone_anuncios = ? WHERE id = 1', valores: [telefone] },
);
