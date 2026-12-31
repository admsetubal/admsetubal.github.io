import { MAX_ANUNCIOS, apagarVisitante, entraNoAnuncio, guardarVisitante, obterAnuncio, visitasAnteriores, visitasDoMes } from '../dados/repositorio_visitantes.js';
import { dataCurta, hoje, nomeMes } from '../nucleo/datas.js';
import { avisar, el, perguntar } from '../nucleo/dom.js';
import { podeSair, vigiar } from '../nucleo/rascunho.js';
import { podeGerir } from '../nucleo/sessao.js';
import { ligacaoWhatsApp, mostrar as mostrarTelefone, normalizar } from '../nucleo/telefones.js';
import { arrumar, arrumarNome } from '../nucleo/texto.js';
import { formulario } from './acesso.js';

let mes = null;

/** Só leva o nome e quem convidou, de quem aceitou e ainda não veio três vezes. */
export function textoAnuncio(corpo, dia, visitas) {
  const lista = visitas.filter(entraNoAnuncio)
    .map((v) => `• ${v.nome}${v.convidado_por ? ` (convite de ${v.convidado_por})` : ''}`).join('\n');
  return corpo.replaceAll('{data}', () => dataCurta(dia)).replaceAll('{lista}', () => lista);
}

async function abrirAnuncio(dia, visitas) {
  const { corpo, telefone } = await obterAnuncio();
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

export async function ecraVisitantes(ir) {
  mes ??= hoje().slice(0, 7);
  const zonaFicha = el('div');
  const zonaMes = el('div', { class: 'mes' });

  function ficha(v) {
    const campo = (id, nome, tipo = 'text', valor = v?.[id]) => el('div', {},
      el('label', { for: id }, nome), el('input', { id, type: tipo, value: valor ?? '', autocomplete: 'off' }));
    const aceita = el('input', { type: 'checkbox', id: 'autoriza_anuncio', checked: !!v?.autoriza_anuncio });
    const observacoes = el('textarea', { id: 'observacoes', rows: '3' });
    observacoes.value = v?.observacoes ?? '';
    const jaVeio = el('p', { class: 'nota', role: 'status', hidden: true });
    const form = formulario([
      el('div', { class: 'par' }, campo('nome', 'Nome'), campo('telefone', 'WhatsApp (opcional)', 'tel', mostrarTelefone(v?.telefone))),
      jaVeio,
      el('div', { class: 'par' }, campo('data_visita', 'Data da visita', 'date', v?.data_visita ?? hoje()), campo('convidado_por', 'Quem convidou (opcional)')),
      el('div', {}, el('label', { for: 'observacoes' }, 'Observações ou pedidos de oração (opcional)'), observacoes),
      el('label', { class: 'opcao' }, aceita, el('span', {}, 'Aceita ser anunciado no culto',
        el('span', { class: 'leve' }, 'O anúncio leva só o nome e quem convidou.'))),
    ], v ? 'Guardar visitante' : 'Registar visitante', async (f) => {
      const valor = (id) => arrumar(f.querySelector(`#${id}`).value);
      const dados = {
        id: v?.id,
        nome: arrumarNome(valor('nome')),
        telefone: null,
        data_visita: f.querySelector('#data_visita').value,
        convidado_por: arrumarNome(valor('convidado_por')) || null,
        observacoes: observacoes.value.trim() || null,
        autoriza_anuncio: aceita.checked ? 1 : 0,
      };
      if (!dados.nome) throw new Error('Escreva o nome do visitante.');
      dados.telefone = normalizar(f.querySelector('#telefone').value);
      if (!dados.data_visita) throw new Error('Escreva a data da visita.');
      if (dados.data_visita > hoje()) throw new Error('A data da visita está no futuro.');
      await guardarVisitante(dados);
      avisar(v ? 'Visitante guardado.' : 'Visitante registado.');
      delete f.dataset.mexido;
      mes = dados.data_visita.slice(0, 7);
      // A seguir costuma vir outro visitante do mesmo culto.
      ficha(null);
      if (!v) {
        zonaFicha.querySelector('#data_visita').value = dados.data_visita;
        zonaFicha.querySelector('#nome').focus();
      }
      await desenharMes();
    });
    if (v) {
      form.querySelector(':scope > .acoes:last-child').append(el('button', {
        type: 'button', onclick: async () => { if (await podeSair()) ficha(null); },
      }, 'Cancelar'));
    }
    for (const id of ['nome', 'convidado_por']) {
      const no = form.querySelector(`#${id}`);
      no.addEventListener('change', () => { no.value = arrumarNome(no.value); });
    }
    let consulta = 0;
    form.addEventListener('input', async (e) => {
      if (!['nome', 'telefone', 'data_visita'].includes(e.target.id)) return;
      const esta = ++consulta;
      let telefone = null;
      try { telefone = normalizar(form.querySelector('#telefone').value); } catch { /* ainda a escrever */ }
      const nome = arrumar(form.querySelector('#nome').value);
      const dia = form.querySelector('#data_visita').value;
      const antes = (telefone || nome.includes(' ')) && dia
        ? await visitasAnteriores({ id: v?.id, nome, telefone, data_visita: dia }).catch(() => []) : [];
      if (esta !== consulta) return;
      const vez = antes.length + 1;
      jaVeio.hidden = !antes.length;
      jaVeio.textContent = antes.length ? `Já esteve cá ${antes.length} ${antes.length === 1 ? 'vez' : 'vezes'} nos últimos 90 dias, a última a ${dataCurta(antes[0].data_visita)}. Esta é a ${vez}.ª visita${vez > MAX_ANUNCIOS ? ' e já não entra no anúncio' : ''}.` : '';
    });
    vigiar(form);
    zonaFicha.replaceChildren(el('section', {}, el('h2', {}, v ? `Alterar ${v.nome}` : 'Registar visitante'), form));
    if (v) { form.querySelector('#nome').focus(); zonaFicha.scrollIntoView({ block: 'start' }); }
  }

  const linha = (v) => el('li', {},
    el('span', { class: 'nome' }, v.nome),
    podeGerir() && el('span', { class: 'acoes' },
      v.membro_id
        ? el('button', { type: 'button', class: 'pequeno', onclick: async () => { if (await podeSair()) await ir.ver(v.membro_id); } }, 'Ver ficha de membro')
        : el('button', { type: 'button', class: 'pequeno', onclick: async () => { if (await podeSair()) await ir.converter(v); } }, 'Converter em membro'),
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
      `${v.vez}.ª visita em 90 dias`,
      v.convidado_por && `convite de ${v.convidado_por}`,
      v.membro_id && 'já é membro',
    ].filter(Boolean).join(', ')),
    el('span', { class: `leve ${entraNoAnuncio(v) ? '' : 'atencao'}` }, entraNoAnuncio(v) ? 'Entra no anúncio.'
      : v.autoriza_anuncio ? 'Fora do anúncio: já veio três vezes ou mais.' : 'Fora do anúncio: não aceitou.'),
    v.observacoes && el('span', { class: 'leve observacao' }, v.observacoes));

  async function desenharMes() {
    const { visitas, pessoas, membros } = await visitasDoMes(mes);
    const dias = [...new Set(visitas.map((v) => v.data_visita))];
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
      const doDia = visitas.filter((v) => v.data_visita === dia);
      return el('section', {},
        el('div', { class: 'cabeca-dia' },
          el('h3', {}, dataCurta(dia)),
          doDia.some(entraNoAnuncio)
            ? el('button', { type: 'button', onclick: () => abrirAnuncio(dia, [...doDia].reverse()).catch((e) => avisar(e.message, true)) }, 'Enviar para anúncio')
            : el('span', { class: 'leve' }, 'Ninguém para anunciar')),
        el('ul', { class: 'linhas lista' }, doDia.map(linha)));
    }));
  }

  if (podeGerir()) ficha(null);
  await desenharMes();
  return [podeGerir() && zonaFicha, zonaMes];
}
