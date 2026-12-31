import { simplificar } from '../nucleo/texto.js';
import { alterar, consultar } from './base.js';

const CAMPOS = ['nome', 'telefone', 'data_visita', 'convidado_por', 'observacoes', 'autoriza_anuncio'];

/** A mesma pessoa reconhece-se pelo telefone; sem ele, pelo nome. */
const chave = (v) => (v.telefone ? `t:${v.telefone}` : `n:${simplificar(v.nome)}`);

const JANELA = 90;
export const MAX_ANUNCIOS = 2;

const recuar = (iso, dias) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
};

/** Quantas visitas a pessoa fez nos 90 dias até cada visita, contando com ela. */
function contarVezes(visitas) {
  const datas = new Map();
  for (const v of visitas) {
    const anteriores = (datas.get(chave(v)) ?? []).filter((d) => d > recuar(v.data_visita, JANELA));
    anteriores.push(v.data_visita);
    datas.set(chave(v), anteriores);
    v.vez = anteriores.length;
  }
}

export const entraNoAnuncio = (v) => !!v.autoriza_anuncio && v.vez <= MAX_ANUNCIOS;

export async function visitasDoMes(anoMes) {
  const todas = await consultar(`SELECT * FROM visitantes WHERE data_visita > ? AND data_visita < ?
    ORDER BY data_visita, criado_em, rowid`, [recuar(`${anoMes}-01`, JANELA), `${anoMes}-99`]);
  contarVezes(todas);
  const visitas = todas.filter((v) => v.data_visita.startsWith(anoMes)).reverse();
  return {
    visitas,
    pessoas: new Set(visitas.map(chave)).size,
    membros: new Set(visitas.filter((v) => v.membro_id).map(chave)).size,
  };
}

/** Visitas da mesma pessoa nos 90 dias antes desta data, da mais recente para a mais antiga. */
export async function visitasAnteriores({ id, nome, telefone, data_visita: dia }) {
  const alvo = chave({ nome, telefone });
  return (await consultar(`SELECT id, nome, telefone, data_visita FROM visitantes
    WHERE data_visita > ? AND data_visita <= ? ORDER BY data_visita DESC`, [recuar(dia, JANELA), dia]))
    .filter((v) => v.id !== id && chave(v) === alvo);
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
