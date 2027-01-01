import * as drive from '../dados/google_drive.js';
import * as rececao from '../dados/rececao.js';
import { entraNoAnuncio } from '../dados/repositorio_visitantes.js';
import { dataCurta, hoje } from '../nucleo/datas.js';
import { avisar, el, perguntar } from '../nucleo/dom.js';
import { mostrar as mostrarTelefone, normalizar } from '../nucleo/telefones.js';
import { arrumar, arrumarNome } from '../nucleo/texto.js';
import { capa, formulario } from './acesso.js';
import { abrirAnuncio } from './anuncio.js';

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
    const campo = (id, nome, tipo = 'text', valor = v?.[id]) => el('div', {},
      el('label', { for: id }, nome), el('input', { id, type: tipo, value: valor ?? '', autocomplete: 'off' }));
    const aceita = el('input', { type: 'checkbox', id: 'autoriza_anuncio', checked: !!v?.autoriza_anuncio });
    const observacoes = el('textarea', { id: 'observacoes', rows: '3' });
    observacoes.value = v?.observacoes ?? '';
    const form = formulario([
      campo('nome', 'Nome'),
      campo('telefone', 'WhatsApp (opcional)', 'tel', mostrarTelefone(v?.telefone)),
      campo('convidado_por', 'Quem convidou (opcional)'),
      el('div', {}, el('label', { for: 'observacoes' }, 'Pedido de oração ou observações (opcional)'), observacoes),
      el('label', { class: 'opcao' }, aceita, el('span', {}, 'Aceita ser anunciado no culto',
        el('span', { class: 'leve' }, 'O anúncio leva só o nome e quem convidou.'))),
    ], v ? 'Guardar visitante' : 'Registar visitante', async (f) => {
      const nome = arrumarNome(f.querySelector('#nome').value);
      if (!nome) throw new Error('Escreva o nome do visitante.');
      await rececao.guardar({
        id: v?.id,
        nome,
        telefone: normalizar(f.querySelector('#telefone').value),
        convidado_por: arrumarNome(f.querySelector('#convidado_por').value) || null,
        observacoes: arrumar(observacoes.value) ? observacoes.value.trim() : null,
        autoriza_anuncio: aceita.checked ? 1 : 0,
      });
      avisar(v ? 'Visitante guardado.' : `${nome} ficou registado.`);
      ficha(null);
      await lista();
      zonaFicha.querySelector('#nome').focus();
    });
    if (v) form.querySelector(':scope > .acoes:last-child').append(el('button', { type: 'button', onclick: () => ficha(null) }, 'Cancelar'));
    for (const id of ['nome', 'convidado_por']) {
      const no = form.querySelector(`#${id}`);
      no.addEventListener('change', () => { no.value = arrumarNome(no.value); });
    }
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
            opcoes: [{ nome: 'Cancelar', valor: '', principal: true }, { nome: 'Apagar visitante', valor: 'sim' }],
          });
          if (r !== 'sim') return;
          try { await rececao.apagar(v.id); ficha(null); await lista(); } catch (e) { avisar(e.message, true); }
        },
      }, 'Apagar')),
    el('span', { class: 'leve' }, entraNoAnuncio(v) ? 'Entra no anúncio.'
      : v.autoriza_anuncio ? 'Fora do anúncio: já veio três vezes ou mais.' : 'Fora do anúncio: não aceitou.'));

  async function enviar(ev) {
    const botao = ev.target;
    botao.disabled = true;
    botao.textContent = 'A enviar…';
    try {
      const n = await rececao.enviar();
      avisar(`${n} ${n === 1 ? 'visitante enviado' : 'visitantes enviados'} à secretaria.`);
    } catch (e) {
      avisar(`${e.message} Os registos continuam guardados neste tablet.`, true);
    }
    await lista();
  }

  async function lista() {
    const visitas = await rececao.deHoje();
    const faltam = rececao.porEnviar().length;
    const antigas = rececao.deAntes().length;
    zonaLista.replaceChildren(...[
      el('h2', {}, `Hoje, ${dataCurta(hoje())}`),
      antigas > 0 && el('p', { class: 'nota' }, `Há ${antigas} ${antigas === 1 ? 'visitante' : 'visitantes'} de outro dia por enviar.`),
      visitas.length ? el('ul', { class: 'linhas lista' }, visitas.map(linha)) : el('p', { class: 'leve' }, 'Ainda não há visitantes registados hoje.'),
      el('div', { class: 'acoes' },
        visitas.some(entraNoAnuncio) && el('button', {
          type: 'button', onclick: () => abrirAnuncio(rececao.anuncio(), hoje(), visitas),
        }, 'Enviar para anúncio'),
        faltam > 0 && el('button', { type: 'button', class: 'principal', onclick: enviar }, `Enviar à secretaria (${faltam})`)),
    ].filter(Boolean));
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
