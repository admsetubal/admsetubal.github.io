import * as drive from '../dados/google_drive.js';
import { MAX_ANUNCIOS, apagarVisitante, entraNoAnuncio, guardarVisitantes, obterAnuncio, visitasAnteriores, visitasDoMes } from '../dados/repositorio_visitantes.js';
import { dataCurta, hoje, nomeMes } from '../nucleo/datas.js';
import { avisar, el, perguntar } from '../nucleo/dom.js';
import { podeSair, vigiar } from '../nucleo/rascunho.js';
import { podeGerir } from '../nucleo/sessao.js';
import { mostrar as mostrarTelefone } from '../nucleo/telefones.js';
import { abrirAnuncio } from './anuncio.js';
import { dizerGuardado, fichaVisitante } from './ficha_visitante.js';
import { receberVisitantes } from './receber.js';

let mes = null;

export async function ecraVisitantes(ir) {
  mes ??= hoje().slice(0, 7);
  const zonaFicha = el('div');
  const zonaMes = el('div', { class: 'mes' });

  /** Lembra a secretaria de quem já veio, enquanto escreve. */
  async function avisoDe(p) {
    if (!p.data_visita || !(p.telefone ? p.nome : p.nome.includes(' '))) return '';
    const antes = await visitasAnteriores(p);
    if (!antes.length) return '';
    const vez = antes.length + 1;
    return `Já esteve cá ${antes.length} ${antes.length === 1 ? 'vez' : 'vezes'} nos últimos 90 dias, a última a ${dataCurta(antes[0].data_visita)}. Esta é a ${vez}.ª visita${vez > MAX_ANUNCIOS ? ' e já não entra no anúncio' : ''}.`;
  }

  function ficha(v) {
    const form = fichaVisitante({
      v,
      comData: true,
      avisoDe,
      cancelar: v && (async () => { if (await podeSair()) ficha(null); }),
      guardar: async (registos) => {
        await guardarVisitantes(registos);
        avisar(dizerGuardado(registos, !!v));
        delete form.dataset.mexido;
        const dia = registos[0].data_visita;
        mes = dia.slice(0, 7);
        // A seguir costuma vir outro visitante do mesmo culto.
        ficha(null);
        if (!v) {
          zonaFicha.querySelector('#data_visita').value = dia;
          zonaFicha.querySelector('#nome').focus();
        }
        await desenharMes();
      },
    });
    vigiar(form);
    zonaFicha.replaceChildren(el('section', {}, el('h2', {}, v ? `Alterar ${v.nome}` : 'Registar visitante'), form));
    if (v) { form.querySelector('input').focus(); zonaFicha.scrollIntoView({ block: 'start' }); }
  }

  const linha = (v) => el('li', {},
    el('span', { class: 'nome' }, v.nome),
    podeGerir() && el('span', { class: 'acoes' },
      v.tipo !== 'igreja' && (v.membro_id
        ? el('button', { type: 'button', class: 'pequeno', onclick: async () => { if (await podeSair()) await ir.ver(v.membro_id); } }, 'Ver ficha de membro')
        : el('button', { type: 'button', class: 'pequeno', onclick: async () => { if (await podeSair()) await ir.converter(v); } }, 'Converter em membro')),
      el('button', { type: 'button', class: 'pequeno', onclick: async () => { if (await podeSair()) ficha(v); } }, 'Alterar'),
      el('button', {
        type: 'button',
        class: 'pequeno',
        onclick: async () => {
          const r = await perguntar({
            titulo: `Apagar a visita de ${v.nome}?`,
            texto: `Visita de ${dataCurta(v.data_visita)}. Não se pode desfazer.`,
            opcoes: [{ nome: 'Cancelar', valor: '', principal: true }, { nome: 'Apagar visita', valor: 'sim' }],
          });
          if (r !== 'sim') return;
          try { await apagarVisitante(v.id); await desenharMes(); } catch (e) { avisar(e.message, true); }
        },
      }, 'Apagar')),
    el('span', { class: 'leve' }, [
      v.telefone ? mostrarTelefone(v.telefone) : 'Sem telefone',
      v.tipo === 'igreja' ? v.representante && `representada por ${v.representante}` : `${v.vez}.ª visita em 90 dias`,
      v.convidado_por && `a convite de ${v.convidado_por}`,
      v.membro_id && 'já é membro',
    ].filter(Boolean).join(', ')),
    el('span', { class: `leve ${entraNoAnuncio(v) ? '' : 'atencao'}` }, entraNoAnuncio(v) ? 'Entra no anúncio.'
      : v.autoriza_anuncio ? 'Fora do anúncio: já veio três vezes ou mais.' : 'Fora do anúncio: não aceitou.'),
    v.observacoes && el('span', { class: 'leve observacao' }, v.observacoes));

  async function desenharMes() {
    const { visitas, igrejas, pessoas, membros } = await visitasDoMes(mes);
    const dias = [...new Set([...igrejas, ...visitas].map((v) => v.data_visita))].sort().reverse();
    zonaMes.replaceChildren(el('section', {},
      el('h2', {}, `Visitas de ${nomeMes(mes)}`),
      el('div', { class: 'escolha-mes' }, el('label', { for: 'mes' }, 'Mês'),
        el('input', {
          id: 'mes', type: 'month', value: mes, max: hoje().slice(0, 7),
          onchange: (e) => { if (e.target.value) { mes = e.target.value; desenharMes().catch((x) => avisar(x.message, true)); } },
        })),
      el('dl', { class: 'resumo' },
        el('dt', {}, 'Visitas'), el('dd', {}, String(visitas.length)),
        el('dt', {}, 'Pessoas diferentes'), el('dd', {}, String(pessoas)),
        el('dt', {}, 'Já são membros'), el('dd', {}, String(membros))),
      !dias.length && el('p', { class: 'leve' }, 'Não há visitas registadas neste mês.')),
    ...dias.map((dia) => {
      const doDia = [...igrejas, ...visitas].filter((v) => v.data_visita === dia);
      return el('section', {},
        el('div', { class: 'cabeca-dia' },
          el('h3', {}, dataCurta(dia)),
          doDia.some(entraNoAnuncio)
            ? el('button', { type: 'button', onclick: () => obterAnuncio().then((a) => abrirAnuncio(a, dia, [...doDia].reverse())).catch((e) => avisar(e.message, true)) }, 'Enviar para anúncio')
            : el('span', { class: 'leve' }, 'Ninguém para anunciar')),
        el('ul', { class: 'linhas lista' }, doDia.map(linha)));
    }));
  }

  const receber = async (ev) => {
    const botao = ev.target;
    botao.disabled = true;
    try {
      const { novos, falhas, mes: ultimo } = await receberVisitantes();
      if (ultimo) mes = ultimo;
      await desenharMes();
      avisar(falhas ? `${novos} recebidos. ${falhas} ${falhas === 1 ? 'envio não abriu' : 'envios não abriram'}: foram feitos para outra base.`
        : novos ? `${novos} ${novos === 1 ? 'visitante recebido' : 'visitantes recebidos'} do tablet.` : 'Não há visitantes novos no tablet.', falhas > 0);
    } catch (e) { avisar(e.message, true); }
    botao.disabled = false;
  };

  if (podeGerir()) ficha(null);
  await desenharMes();
  return [
    podeGerir() && drive.conta() && el('div', { class: 'acoes' }, el('button', { type: 'button', onclick: receber }, 'Receber visitantes do tablet')),
    podeGerir() && zonaFicha, zonaMes,
  ];
}
