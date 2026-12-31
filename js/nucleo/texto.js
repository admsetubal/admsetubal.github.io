/** Para comparar e pesquisar sem ligar a acentos nem a maiúsculas. */
export const simplificar = (t) => (t ?? '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLocaleLowerCase('pt-PT').replace(/\s+/g, ' ').trim();

export const arrumar = (t) => (t ?? '').replace(/\s+/g, ' ').trim();

const PEQUENAS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

/** MARIA DA SILVA ou maria da silva passam a Maria da Silva. */
export function arrumarNome(texto) {
  return arrumar(texto).toLocaleLowerCase('pt-PT').split(' ').map((palavra, i) => {
    if (i > 0 && PEQUENAS.has(palavra)) return palavra;
    if (i > 0 && /^(ii|iii|iv)$/.test(palavra)) return palavra.toUpperCase();
    return palavra.replace(/(^|[-'’(.])(\p{L})/gu, (_, antes, letra) => antes + letra.toLocaleUpperCase('pt-PT'));
  }).join(' ');
}
