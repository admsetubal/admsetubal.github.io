import { perguntar } from './dom.js';

/** Evita perder uma ficha a meio quando se muda de ecrã. */
let form = null;

export function vigiar(novo) {
  form = novo;
  novo.addEventListener('input', () => { novo.dataset.mexido = '1'; });
}

export const largar = () => { form = null; };
export const haRascunho = () => !!form?.isConnected && form.dataset.mexido === '1';

export async function podeSair() {
  if (!haRascunho()) return true;
  const resposta = await perguntar({
    titulo: 'Sair sem guardar?',
    texto: 'O que escreveu nesta ficha ainda não foi guardado.',
    opcoes: [{ nome: 'Continuar a escrever', valor: '', principal: true }, { nome: 'Sair sem guardar', valor: 'sair' }],
  });
  if (resposta === 'sair') largar();
  return resposta === 'sair';
}
