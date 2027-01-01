import * as drive from '../dados/google_drive.js';
import * as rececao from '../dados/rececao.js';
import { entraNoAnuncio } from '../dados/repositorio_visitantes.js';
import { dataCurta, hoje } from '../nucleo/datas.js';
import { avisar, el, perguntar } from '../nucleo/dom.js';
import { capa, formulario } from './acesso.js';
import { abrirAnuncio } from './anuncio.js';
import { dizerGuardado, fichaVisitante } from './ficha_visitante.js';

/** Transforma este aparelho no tablet da receção. */
export function ecraAtivarRececao(aoAtivar, voltar) {
  drive.preparar().catch(() => {});
  return capa(
    el('h2', {}, 'Tablet da receção'),
    el('p', {}, 'Este aparelho passa a abrir sem palavra-passe, só para registar visitantes. Entre com a conta Google ligada na app da secretaria.'),
    el('p', {}, 'O tablet precisa de ter bloqueio de ecrã, porque a conta fica aberta nele.'),
    formulario([], 'Entrar na conta Google', async () => {
      await drive.ligar({ outraConta: true });
      await rececao.ativar();
      aoAtivar();
    }),
    el('button', { type: 'button', class: 'ligacao', onclick: voltar }, 'Voltar'));
}

export function ecraRececao() {
  if (navigator.onLine) drive.preparar().catch(() => {});
  navigator.storage.persist();
  const zonaFicha = el('section');
  const zonaLista = el('section');
  let dia = hoje();

  function ficha(v) {
    const form = fichaVisitante({
      v,
      cancelar: v && (() => ficha(null)),
      guardar: async (registos) => {
        await rececao.guardar(registos);
        avisar(dizerGuardado(registos, !!v));
        ficha(null);
        await lista();
        zonaFicha.querySelector('#nome').focus();
      },
    });
    zonaFicha.replaceChildren(el('h1', {}, v ? `Alterar ${v.nome}` : 'Registar visitante'), form);
    if (v) zonaFicha.scrollIntoView({ block: 'start' });
  }

  const linha = (v) => el('li', {},
    el('span', { class: 'nome' }, v.nome),
    v.enviada ? el('span', { class: 'estado bom' }, 'Enviado') : el('span', { class: 'acoes' },
      el('button', { type: 'button', class: 'pequeno', 'aria-label': `Alterar ${v.nome}`, onclick: () => ficha(v) }, 'Alterar'),
      el('button', {
        type: 'button',
        class: 'pequeno',
        'aria-label': `Apagar ${v.nome}`,
        onclick: async () => {
          const r = await perguntar({
            titulo: `Apagar ${v.nome}?`,
            texto: 'O registo sai deste tablet e não chega à secretaria.',
            opcoes: [{ nome: 'Cancelar', valor: '', principal: true }, { nome: v.tipo === 'igreja' ? 'Apagar igreja' : 'Apagar visitante', valor: 'sim' }],
          });
          if (r !== 'sim') return;
          try { await rececao.apagar(v.id); ficha(null); await lista(); } catch (e) { avisar(e.message, true); }
        },
      }, 'Apagar')),
    el('span', { class: 'leve' }, v.representante && `Representada por ${v.representante}. `, entraNoAnuncio(v) ? 'Entra no anúncio.'
      : v.autoriza_anuncio ? 'Fora do anúncio: já veio três vezes ou mais.' : 'Fora do anúncio: não aceitou.'));

  async function enviar(ev) {
    const botao = ev.target;
    botao.disabled = true;
    botao.textContent = 'A enviar…';
    try {
      const n = await rececao.enviar();
      avisar(`${n} ${n === 1 ? 'registo enviado' : 'registos enviados'} à secretaria.`);
    } catch (e) {
      avisar(`${e.message} Os registos continuam guardados neste tablet.`, true);
    }
    await lista();
  }

  async function lista() {
    const visitas = await rececao.deHoje();
    const igrejas = visitas.filter((v) => v.tipo === 'igreja');
    const pessoas = visitas.filter((v) => v.tipo !== 'igreja');
    const grupo = (nome, lista) => lista.length > 0 && [
      igrejas.length > 0 && el('h3', {}, `${nome} (${lista.length})`), el('ul', { class: 'linhas lista' }, lista.map(linha))];
    const faltam = rececao.porEnviar().length;
    const antigas = rececao.deAntes().length;
    zonaLista.replaceChildren(...[
      el('h2', {}, `Hoje, ${dataCurta(hoje())}`),
      antigas > 0 && el('p', { class: 'nota' }, `Há ${antigas} ${antigas === 1 ? 'registo' : 'registos'} de outro dia por enviar.`),
      !visitas.length && el('p', { class: 'leve' }, 'Ainda não há visitantes registados hoje.'),
      grupo('Igrejas', igrejas), grupo('Pessoas', pessoas),
      el('div', { class: 'acoes' },
        visitas.some(entraNoAnuncio) && el('button', {
          type: 'button', onclick: () => abrirAnuncio(rececao.anuncio(), hoje(), visitas),
        }, 'Enviar para anúncio'),
        faltam > 0 && el('button', { type: 'button', class: 'principal', onclick: enviar }, `Enviar à secretaria (${faltam})`)),
    ].flat().filter(Boolean));
  }

  // Se o tablet passar a noite ligado, a lista tem de mudar de dia.
  setInterval(() => {
    if (dia === hoje()) return;
    dia = hoje();
    lista();
  }, 30_000);

  const sair = async () => {
    const r = await perguntar({
      titulo: 'Deixar de usar como tablet?',
      texto: 'Os registos deste tablet são apagados e a conta Google é desligada da app. Para o usar de novo, é preciso repetir a preparação.',
      opcoes: [{ nome: 'Cancelar', valor: '', principal: true }, { nome: 'Deixar de usar', valor: 'sim' }],
    });
    if (r !== 'sim') return;
    try { await rececao.desativar(); location.reload(); } catch (e) { avisar(e.message, true); }
  };

  ficha(null);
  lista().catch((e) => avisar(e.message, true));
  return el('div', { class: 'rececao' },
    el('header', {}, el('img', { src: 'icones/logo.png', alt: '', width: '567', height: '900' }), el('strong', {}, 'Receção')),
    el('main', {}, zonaFicha, zonaLista,
      el('button', { type: 'button', class: 'ligacao leve', onclick: sair }, 'Deixar de usar como tablet')));
}
