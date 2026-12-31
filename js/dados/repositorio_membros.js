import { simplificar } from '../nucleo/texto.js';
import { alterar, consultar } from './base.js';

export const ESTADOS = {
  ativo: 'Ativo', inativo: 'Inativo / Ausente', congregando: 'Congregando', experiencia: 'Em Experiência',
  transito: 'Em Trânsito', disciplina: 'Em Disciplina', transferido: 'Transferido', desligado: 'Desligado',
  excluido: 'Excluído', falecido: 'Falecido',
};
export const nomeEstado = (e) => ESTADOS[e] ?? (e === 'visitante' ? 'Visitante' : e);
export const SAIRAM = ['transferido', 'desligado', 'excluido', 'falecido'];

export const CIVIS = { solteiro: 'Solteiro(a)', casado: 'Casado(a)', viuvo: 'Viúvo(a)', divorciado: 'Divorciado(a)' };
export const SEXOS = { M: 'Masculino', F: 'Feminino' };
export const VINCULOS = { pai: 'Pai', mae: 'Mãe', conjuge: 'Cônjuge' };

export const listarMembros = () => consultar(`
  SELECT m.id, m.matricula, m.nome, m.telefone, m.status, m.data_nascimento, m.sexo,
    (SELECT group_concat(nome, ', ') FROM (SELECT c.nome FROM membro_cargos mc JOIN cargos c ON c.id = mc.cargo_id
      WHERE mc.membro_id = m.id ORDER BY mc.principal DESC, c.ordem)) AS cargos
  FROM membros m`).then((l) => l.sort((a, b) => a.nome.localeCompare(b.nome, 'pt')));

export async function obterMembro(id) {
  const [[membro], cargos, departamentos, ministerios, extras, [foto], historico, vinculos, inversos] = await Promise.all([
    consultar(`SELECT m.*, g.nome AS grupo, c.nome AS congregacao FROM membros m LEFT JOIN grupos g ON g.id = m.grupo_id
      LEFT JOIN congregacoes c ON c.id = m.congregacao_id WHERE m.id = ?`, [id]),
    consultar(`SELECT c.id, c.nome, mc.principal FROM membro_cargos mc JOIN cargos c ON c.id = mc.cargo_id
      WHERE mc.membro_id = ? ORDER BY mc.principal DESC, c.ordem`, [id]),
    consultar(`SELECT d.id, d.nome FROM membro_departamentos md JOIN departamentos d ON d.id = md.departamento_id
      WHERE md.membro_id = ? ORDER BY d.ordem`, [id]),
    consultar(`SELECT t.id, t.nome FROM membro_ministerios mm JOIN ministerios t ON t.id = mm.ministerio_id
      WHERE mm.membro_id = ? ORDER BY t.ordem`, [id]),
    consultar('SELECT rotulo, valor FROM membro_campos_extras WHERE membro_id = ? ORDER BY rowid', [id]),
    consultar('SELECT imagem FROM membro_fotos WHERE membro_id = ?', [id]),
    consultar(`SELECT status_anterior, status_novo, alterado_em FROM historico_status
      WHERE membro_id = ? ORDER BY alterado_em DESC, rowid DESC`, [id]),
    consultar(`SELECT v.tipo, p.id, p.nome, p.matricula FROM vinculos v JOIN membros p ON p.id = v.parente_id
      WHERE v.membro_id = ? ORDER BY v.tipo DESC`, [id]),
    consultar(`SELECT v.tipo, p.id, p.nome, p.matricula, p.sexo FROM vinculos v JOIN membros p ON p.id = v.membro_id
      WHERE v.parente_id = ? ORDER BY p.data_nascimento`, [id]),
  ]);
  if (!membro) throw new Error('Esta ficha já não existe.');
  return { ...membro, cargos, departamentos, ministerios, extras, foto: foto?.imagem ?? null, historico, vinculos, inversos };
}

export const rotulosUsados = () => consultar('SELECT DISTINCT rotulo FROM membro_campos_extras ORDER BY rotulo')
  .then((l) => l.map((x) => x.rotulo));

/** Pessoas com o mesmo nome ou o mesmo telefone. */
export async function procurarParecidos({ id, nome, telefone }) {
  const alvo = simplificar(nome);
  return (await listarMembros()).filter((m) => m.id !== id
    && ((telefone && m.telefone === telefone) || simplificar(m.nome) === alvo));
}

const CAMPOS = ['nome', 'data_nascimento', 'sexo', 'estado_civil', 'morada', 'telefone', 'email', 'batismo_aguas', 'data_batismo',
  'status', 'congregacao_id', 'grupo_id', 'responsavel_externo', 'data_consentimento', 'data_cadastro'];

/** Grava a ficha inteira de uma vez: ou entra tudo, ou não entra nada. */
export async function guardarMembro(dados) {
  const id = dados.id ?? crypto.randomUUID();
  const valores = CAMPOS.map((c) => dados[c] ?? null);
  const passos = dados.id
    ? [{
      sql: `UPDATE membros SET ${CAMPOS.map((c) => `${c} = ?`).join(', ')}, atualizado_em = datetime('now') WHERE id = ?`,
      valores: [...valores, id],
    }]
    : [
      { sql: `UPDATE contadores SET valor = max(valor, (SELECT coalesce(max(matricula), 0) FROM membros)) + 1
          WHERE nome = 'matricula'` },
      {
        sql: `INSERT INTO membros(id, matricula, ${CAMPOS.join(', ')})
          VALUES (?, (SELECT valor FROM contadores WHERE nome = 'matricula'), ${CAMPOS.map(() => '?').join(', ')})`,
        valores: [id, ...valores],
      },
    ];
  for (const t of ['membro_cargos', 'membro_departamentos', 'membro_ministerios', 'membro_campos_extras']) {
    passos.push({ sql: `DELETE FROM ${t} WHERE membro_id = ?`, valores: [id] });
  }
  for (const cargo of dados.cargos) {
    passos.push({ sql: 'INSERT INTO membro_cargos VALUES (?, ?, ?)', valores: [id, cargo, cargo === dados.principal ? 1 : 0] });
  }
  for (const d of dados.departamentos) passos.push({ sql: 'INSERT INTO membro_departamentos VALUES (?, ?)', valores: [id, d] });
  for (const m of dados.ministerios) passos.push({ sql: 'INSERT INTO membro_ministerios VALUES (?, ?)', valores: [id, m] });
  for (const e of dados.extras) {
    passos.push({
      sql: 'INSERT INTO membro_campos_extras(id, membro_id, rotulo, valor) VALUES (?, ?, ?, ?)',
      valores: [crypto.randomUUID(), id, e.rotulo, e.valor],
    });
  }
  passos.push({ sql: 'DELETE FROM vinculos WHERE membro_id = ?', valores: [id] });
  // O casal liga-se uma só vez: a ligação antiga, de um lado ou do outro, sai primeiro.
  passos.push({ sql: "DELETE FROM vinculos WHERE tipo = 'conjuge' AND parente_id = ?", valores: [id] });
  for (const [tipo, parente] of Object.entries(dados.vinculos)) {
    if (!parente) continue;
    if (tipo === 'conjuge') {
      passos.push({ sql: "DELETE FROM vinculos WHERE tipo = 'conjuge' AND (membro_id = ? OR parente_id = ?)", valores: [parente, parente] });
      passos.push({ sql: "UPDATE membros SET estado_civil = 'casado' WHERE id = ?", valores: [parente] });
    }
    passos.push({
      sql: 'INSERT INTO vinculos(id, membro_id, parente_id, tipo) VALUES (?, ?, ?, ?)',
      valores: [crypto.randomUUID(), id, parente, tipo],
    });
  }
  if (dados.foto === null) passos.push({ sql: 'DELETE FROM membro_fotos WHERE membro_id = ?', valores: [id] });
  else if (dados.foto) passos.push({ sql: 'INSERT OR REPLACE INTO membro_fotos VALUES (?, ?)', valores: [id, dados.foto] });
  if (dados.visitanteId) {
    // As outras visitas da mesma pessoa, pelo telefone, ficam também ligadas à ficha.
    passos.push({
      sql: `UPDATE visitantes SET membro_id = ?, convertido_em = datetime('now')
        WHERE id = ? OR (membro_id IS NULL AND telefone IS NOT NULL AND telefone = (SELECT telefone FROM visitantes WHERE id = ?))`,
      valores: [id, dados.visitanteId, dados.visitanteId],
    });
  }
  await alterar(...passos);
  return id;
}

export const apagarMembro = (id) => alterar({ sql: 'DELETE FROM membros WHERE id = ?', valores: [id] });
