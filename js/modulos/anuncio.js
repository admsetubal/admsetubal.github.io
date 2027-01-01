import { entraNoAnuncio } from '../dados/repositorio_visitantes.js';
import { dataCurta } from '../nucleo/datas.js';
import { el } from '../nucleo/dom.js';
import { ligacaoWhatsApp, mostrar as mostrarTelefone } from '../nucleo/telefones.js';

/** Só leva o nome e quem convidou, de quem aceitou e ainda não veio três vezes. */
export function textoAnuncio(corpo, dia, visitas) {
  const lista = visitas.filter(entraNoAnuncio)
    .map((v) => `• ${v.nome}${v.convidado_por ? ` (convite de ${v.convidado_por})` : ''}`).join('\n');
  return corpo.replaceAll('{data}', () => dataCurta(dia)).replaceAll('{lista}', () => lista);
}

/** Mostra a mensagem do dia, para conferir e enviar pelo WhatsApp. */
export function abrirAnuncio({ corpo, telefone }, dia, visitas) {
  const texto = el('textarea', { id: 'texto-anuncio', rows: '9' });
  texto.value = textoAnuncio(corpo, dia, visitas);
  const recusaram = visitas.filter((v) => !v.autoriza_anuncio).length;
  const repetidos = visitas.filter((v) => v.autoriza_anuncio && !entraNoAnuncio(v)).length;
  const enviar = (numero, nome, principal) => el('a', {
    class: principal ? 'botao principal' : 'botao',
    target: '_blank',
    rel: 'noopener noreferrer',
    href: ligacaoWhatsApp(numero, texto.value),
    onclick: (e) => { e.currentTarget.href = ligacaoWhatsApp(numero, texto.value); },
  }, nome);
  const caixa = el('dialog', { 'aria-labelledby': 'dlg-anuncio' },
    el('h2', { id: 'dlg-anuncio' }, `Anúncio de ${dataCurta(dia)}`),
    (recusaram > 0 || repetidos > 0) && el('p', { class: 'leve' }, 'Ficaram de fora: ', [
      recusaram > 0 && `${recusaram} por não aceitar ser anunciado`,
      repetidos > 0 && `${repetidos} por já ter vindo três vezes ou mais`,
    ].filter(Boolean).join(' e '), '.'),
    el('div', {}, el('label', { for: 'texto-anuncio' }, 'Mensagem'), texto),
    el('div', { class: 'acoes' },
      telefone && enviar(telefone, `Enviar para ${mostrarTelefone(telefone)}`, true),
      enviar(null, 'Escolher contacto ou grupo', !telefone),
      el('button', { type: 'button', onclick: () => caixa.close() }, 'Fechar')));
  caixa.addEventListener('close', () => caixa.remove());
  document.body.append(caixa);
  caixa.showModal();
}
