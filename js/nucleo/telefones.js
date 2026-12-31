const PAIS = '351';

/**
 * Guarda os números só com algarismos e indicativo, como o WhatsApp precisa.
 * Sem indicativo, assume Portugal. Devolve null se estiver vazio.
 */
export function normalizar(texto) {
  const t = texto.trim();
  if (!t) return null;
  let n = t.replace(/\D/g, '');
  if (!t.startsWith('+')) {
    if (n.startsWith('00')) n = n.slice(2);
    else if (n.length === 9) n = PAIS + n;
    else if (!(n.startsWith(PAIS) && n.length === 12)) {
      throw new Error('O telefone deve ter 9 números. Se for de outro país, comece por + e o indicativo.');
    }
  }
  if (n.startsWith(PAIS) ? n.length !== 12 : n.length < 8 || n.length > 15) {
    throw new Error('Confirme o telefone: não tem o número certo de algarismos.');
  }
  return n;
}

export function mostrar(n) {
  if (!n) return '';
  if (n.startsWith(PAIS) && n.length === 12) return `+351 ${n.slice(3, 6)} ${n.slice(6, 9)} ${n.slice(9)}`;
  return `+${n}`;
}

export const ligacaoWhatsApp = (numero, texto) =>
  `https://wa.me/${numero ?? ''}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
