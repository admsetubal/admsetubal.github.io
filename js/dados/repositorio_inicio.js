import { hoje, idade } from '../nucleo/datas.js';
import { alterar, consultar } from './base.js';
import { visitasDoMes } from './repositorio_visitantes.js';

const FORA = "('transferido','desligado','excluido','falecido')";
const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** O dia em que faz 18 anos. Quem nasceu a 29 de fevereiro conta a 1 de março. */
export function dia18(nascimento) {
  const ano = Number(nascimento.slice(0, 4)) + 18;
  const bissexto = new Date(Date.UTC(ano, 1, 29)).getUTCMonth() === 1;
  return `${ano}${nascimento.slice(4) === '-02-29' && !bissexto ? '-03-01' : nascimento.slice(4)}`;
}

export async function resumoInicio() {
  const dia = hoje();
  const [pessoas, [batismos], mes] = await Promise.all([
    consultar(`SELECT id, nome, sexo, data_nascimento, status, batismo_aguas, data_cadastro, maioridade_vista
      FROM membros WHERE status NOT IN ${FORA}`),
    consultar("SELECT count(*) AS n FROM membros WHERE batismo_aguas = 1 AND data_batismo LIKE ?", [`${dia.slice(0, 4)}-%`]),
    visitasDoMes(dia.slice(0, 7)),
  ]);
  const anos = (p) => idade(p.data_nascimento, dia);
  const limite = somarDias(dia, 30);
  return {
    ativos: pessoas.filter((p) => p.status === 'ativo').length,
    congregados: pessoas.filter((p) => p.status === 'congregando').length,
    criancas: pessoas.filter((p) => anos(p) <= 12).length,
    adolescentes: pessoas.filter((p) => anos(p) >= 13 && anos(p) <= 17).length,
    batismos: batismos.n,
    visitas: mes.visitas.length,
    visitantes: mes.pessoas,
    // Só quem ainda era menor quando foi registado: os adultos não precisam de aviso.
    maioridades: pessoas.map((p) => ({ ...p, dia: dia18(p.data_nascimento) }))
      .filter((p) => !p.maioridade_vista && p.dia > p.data_cadastro && p.dia <= limite)
      .map((p) => ({ ...p, passou: p.dia <= dia }))
      .sort((a, b) => a.dia.localeCompare(b.dia)),
    batizados: pessoas.filter((p) => p.batismo_aguas && p.status === 'congregando' && anos(p) < 18),
  };
}

export const maioridadeTratada = (id) => alterar({
  sql: 'UPDATE membros SET maioridade_vista = ? WHERE id = ?', valores: [hoje(), id],
});
export const tornarAtivo = (id) => alterar({
  sql: "UPDATE membros SET status = 'ativo', atualizado_em = datetime('now') WHERE id = ?", valores: [id],
});
