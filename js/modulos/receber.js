import * as base from '../dados/base.js';
import * as drive from '../dados/google_drive.js';
import * as servico from './backup_servico.js';

/** Vai buscar ao Drive os envios do tablet que ainda não estão na base. */
export async function receberVisitantes() {
  await servico.ligarDrive();
  const [envios, recebidos] = await Promise.all([
    drive.listar('visitantes'), base.consultar('SELECT id FROM lotes_visitantes'),
  ]);
  const ja = new Set(recebidos.map((l) => l.id));
  let novos = 0;
  let falhas = 0;
  for (const e of envios.filter((x) => !ja.has(x.id)).reverse()) {
    const bytes = await drive.descarregar(e);
    try { novos += await base.receberLote({ id: e.id, ficheiro: e.nome, bytes }); } catch (x) {
      if (x.codigo !== 'lote') throw x;
      falhas++;
    }
  }
  const [ultima] = novos ? await base.consultar('SELECT max(data_visita) d FROM visitantes WHERE lote_id IS NOT NULL') : [];
  return { novos, falhas, mes: ultima?.d?.slice(0, 7) ?? null };
}
