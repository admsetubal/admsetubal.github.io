/** Para comparar e pesquisar sem ligar a acentos nem a maiúsculas. */
export const simplificar = (t) => (t ?? '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLocaleLowerCase('pt-PT').replace(/\s+/g, ' ').trim();

export const arrumar = (t) => (t ?? '').replace(/\s+/g, ' ').trim();
