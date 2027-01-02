import { entraNoAnuncio } from '../dados/repositorio_visitantes.js';
import { dataCurta } from '../nucleo/datas.js';
import { avisar, el } from '../nucleo/dom.js';
import { ligacaoWhatsApp, mostrar as mostrarTelefone } from '../nucleo/telefones.js';
import { simplificar } from '../nucleo/texto.js';

const enumerar = (nomes) => (nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : nomes[0]);

/** Quem veio pelo mesmo convite fica na mesma linha; quem veio sem convite, na sua. */
function juntarPorConvite(pessoas) {
  const grupos = new Map();
  for (const p of pessoas) {
    const chave = simplificar(p.convidado_por ?? '') || p.id;
    if (!grupos.has(chave)) grupos.set(chave, { nomes: [], convite: p.convidado_por });
    grupos.get(chave).nomes.push(p.nome);
  }
  return [...grupos.values()];
}

/** As igrejas primeiro, com quem as representa. Das pessoas, só quem aceitou e ainda não veio três vezes. */
export function textoAnuncio(corpo, dia, visitas) {
  const entram = visitas.filter(entraNoAnuncio);
  const igrejas = entram.filter((v) => v.tipo === 'igreja')
    .map((v) => `• ${v.nome}${v.representante ? `, representada por ${v.representante}` : ''}`);
  const pessoas = juntarPorConvite(entram.filter((v) => v.tipo !== 'igreja'))
    .map(({ nomes, convite }) => `• ${enumerar(nomes)}${convite ? `, a convite de ${convite}` : ''}`);
  const lista = [igrejas, pessoas].filter((l) => l.length).map((l) => l.join('\n')).join('\n\n');
  return corpo.replaceAll('{data}', () => dataCurta(dia)).replaceAll('{lista}', () => lista);
}

/** O Telegram não usa os asteriscos do WhatsApp para o negrito. */
const semNegrito = (t) => t.replace(/\*([^*\n]+)\*/g, '$1');

/** Abre a partilha do aparelho, onde se escolhe o Telegram. Sem ela, copia a mensagem. */
async function partilhar(mensagem) {
  const text = semNegrito(mensagem);
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(text);
    avisar('Mensagem copiada. Abra o Telegram e cole-a na conversa.');
  } catch { avisar('Não foi possível partilhar. Selecione a mensagem e copie-a.', true); }
}

/** Mostra a mensagem do dia, para conferir e enviar pelo WhatsApp ou pelo Telegram. */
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
      telefone && enviar(telefone, `WhatsApp para ${mostrarTelefone(telefone)}`, true),
      enviar(null, telefone ? 'Outro contacto ou grupo no WhatsApp' : 'WhatsApp', !telefone),
      el('button', { type: 'button', onclick: () => partilhar(texto.value) }, 'Telegram'),
      el('button', { type: 'button', onclick: () => caixa.close() }, 'Fechar')));
  caixa.addEventListener('close', () => caixa.remove());
  document.body.append(caixa);
  caixa.showModal();
}
