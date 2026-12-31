const dois = (n) => String(n).padStart(2, '0');

/** 2026-12-30_00-04, na hora do computador. */
export function carimbo(d = new Date()) {
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}_${dois(d.getHours())}-${dois(d.getMinutes())}`;
}

export function dataHora(iso) {
  return new Date(iso).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' });
}

/** A data de hoje no computador, como 2026-12-31. */
export const hoje = () => carimbo().slice(0, 10);

/** 2026-12-31 passa a 31/12/2026. */
export const dataCurta = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

export function nomeMes(anoMes) {
  const [ano, mes] = anoMes.split('-').map(Number);
  return new Date(ano, mes - 1, 1).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
}

export function idade(nascimento, em = hoje()) {
  return Number(em.slice(0, 4)) - Number(nascimento.slice(0, 4)) - (em.slice(5) < nascimento.slice(5) ? 1 : 0);
}
