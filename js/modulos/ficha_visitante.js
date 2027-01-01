import { hoje } from '../nucleo/datas.js';
import { el } from '../nucleo/dom.js';
import { mostrar as mostrarTelefone, normalizar } from '../nucleo/telefones.js';
import { arrumar, arrumarNome } from '../nucleo/texto.js';
import { formulario } from './acesso.js';

/**
 * Registo de visitantes, igual no tablet e na secretaria: várias pessoas de uma vez, ou uma igreja.
 * `v` é a visita a alterar. `avisoDe` diz se a pessoa já veio. `guardar` recebe a lista de registos.
 */
export function fichaVisitante({ v, comData = false, avisoDe, guardar, cancelar }) {
  let modo = v?.tipo ?? 'pessoa';
  let contador = 0;
  const campo = (id, nome, valor, tipo = 'text') => el('div', {},
    el('label', { for: id }, nome), el('input', { id, type: tipo, value: valor ?? '', autocomplete: 'off' }));
  const ler = (zona, id) => zona.querySelector(`#${id}`).value;
  const comNomeArrumado = (no) => { no.addEventListener('change', () => { no.value = arrumarNome(no.value); }); return no; };

  // Pessoas
  const linhas = el('div', { class: 'pessoas' });
  const todos = el('input', { type: 'checkbox', id: 'todos' });
  const zonaTodos = el('label', { class: 'opcao' }, todos, el('strong', {}, 'Todos aceitam ser anunciados'));
  const caixas = () => [...linhas.querySelectorAll('.aceita')];

  function pessoa(dados) {
    const n = ++contador;
    const fim = n === 1 ? '' : `-${n}`;
    // Quem usa leitor de ecrã precisa de saber de que pessoa é cada campo.
    const quem = n > 1 && el('span', { class: 'so-leitor' }, ` da pessoa ${n}`);
    const nome = comNomeArrumado(el('input', { id: `nome${fim}`, class: 'p-nome', value: dados?.nome ?? '', autocomplete: 'off' }));
    const telefone = el('input', { id: `telefone${fim}`, class: 'p-telefone', type: 'tel', value: mostrarTelefone(dados?.telefone), autocomplete: 'off' });
    const aceita = el('input', { type: 'checkbox', id: `autoriza_anuncio${fim}`, class: 'aceita', checked: !!dados?.autoriza_anuncio });
    const nota = el('p', { class: 'nota', role: 'status', hidden: true });
    const linha = el('div', { class: 'pessoa' },
      el('div', {}, el('label', { for: nome.id }, 'Nome', quem), nome),
      el('div', {}, el('label', { for: telefone.id }, 'WhatsApp (opcional)', quem && quem.cloneNode(true)), telefone),
      !v && el('button', {
        type: 'button',
        class: 'mais',
        onclick: () => {
          if (linha !== linhas.lastElementChild) { linha.remove(); mudou(); form.dispatchEvent(new Event('input')); return; }
          const nova = pessoa();
          linhas.append(nova);
          mudou();
          nova.querySelector('.p-nome').focus();
        },
      }),
      el('label', { class: 'opcao' }, aceita, el('span', {}, 'Aceita ser anunciado no culto')),
      nota);
    let consulta = 0;
    linha.avisar = async () => {
      if (!avisoDe) return;
      const esta = ++consulta;
      let numero = null;
      try { numero = normalizar(telefone.value); } catch { /* ainda a escrever */ }
      const texto = await avisoDe({ id: v?.id, nome: arrumar(nome.value), telefone: numero, data_visita: dataVisita() }).catch(() => '');
      if (esta !== consulta) return;
      nota.hidden = !texto;
      nota.textContent = texto;
    };
    nome.addEventListener('input', linha.avisar);
    telefone.addEventListener('input', linha.avisar);
    return linha;
  }

  const preenchidas = () => [...linhas.children].filter((l) => l.querySelector('.p-nome').value.trim() || l.querySelector('.p-telefone').value.trim());

  function mudou() {
    const todas = [...linhas.children];
    todas.forEach((l, i) => {
      const botao = l.querySelector('.mais');
      if (!botao) return;
      const ultima = i === todas.length - 1;
      botao.textContent = ultima ? '+' : '×';
      botao.classList.toggle('principal', ultima);
      botao.setAttribute('aria-label', ultima ? 'Acrescentar pessoa' : `Tirar ${l.querySelector('.p-nome').value.trim() || `a linha ${i + 1}`}`);
    });
    zonaTodos.hidden = todas.length < 2;
    const escritas = preenchidas();
    const n = escritas.length;
    const aceites = (n ? escritas : todas).filter((l) => l.querySelector('.aceita').checked).length;
    todos.checked = aceites === (n || todas.length);
    todos.indeterminate = aceites > 0 && !todos.checked;
    nomeDoBotao(v ? 'Guardar visitante' : modo === 'igreja' ? 'Registar igreja' : n > 1 ? `Registar ${n} pessoas` : 'Registar visitante');
  }

  const observacoes = (texto) => {
    const no = el('textarea', { id: 'observacoes', rows: '3' });
    no.value = texto ?? '';
    return no;
  };
  const obsPessoas = observacoes(v?.observacoes);
  const partePessoas = el('div', { class: 'parte' }, linhas, zonaTodos,
    el('p', { class: 'leve' }, 'O anúncio leva só o nome e quem convidou.'),
    campo('convidado_por', 'Quem convidou (opcional)', v?.convidado_por),
    el('div', {}, el('label', { for: 'observacoes' }, 'Pedido de oração ou observações (opcional)'), obsPessoas));
  comNomeArrumado(partePessoas.querySelector('#convidado_por'));
  linhas.append(pessoa(v));
  todos.addEventListener('input', () => { for (const c of caixas()) c.checked = todos.checked; });

  // Igreja. O nome fica como foi escrito, para não estragar siglas.
  const obsIgreja = observacoes(v?.observacoes);
  const parteIgreja = el('div', { class: 'parte' },
    campo('igreja', 'Nome da igreja', v?.nome),
    el('div', { class: 'par' }, campo('representante', 'Nome do representante', v?.representante),
      campo('telefone-igreja', 'WhatsApp (opcional)', mostrarTelefone(v?.telefone), 'tel')),
    el('div', {}, el('label', { for: 'observacoes' }, 'Observações (opcional)'), obsIgreja),
    el('p', { class: 'nota' }, 'As igrejas entram sempre no anúncio.'));
  comNomeArrumado(parteIgreja.querySelector('#representante'));

  const data = comData ? campo('data_visita', 'Data da visita', v?.data_visita ?? hoje(), 'date') : null;
  const dataVisita = () => (data ? data.querySelector('input').value : hoje());
  const zona = el('div', { class: 'parte' });

  const escolher = (novo) => {
    modo = novo;
    zona.replaceChildren(modo === 'igreja' ? parteIgreja : partePessoas);
    for (const b of modos.children) b.setAttribute('aria-pressed', String(b.dataset.modo === modo));
    mudou();
  };
  const modos = el('div', { class: 'modos', role: 'group', 'aria-label': 'Quem nos visita' },
    [['pessoa', 'Pessoas'], ['igreja', 'Igreja']].map(([m, nome]) => el('button', { type: 'button', 'data-modo': m, onclick: () => escolher(m) }, nome)));

  function lerPessoas() {
    const escritas = preenchidas();
    if (!escritas.length) throw new Error('Escreva o nome do visitante.');
    const comuns = {
      tipo: 'pessoa',
      representante: null,
      convidado_por: arrumarNome(ler(partePessoas, 'convidado_por')) || null,
      observacoes: obsPessoas.value.trim() || null,
    };
    return escritas.map((l) => {
      const nome = arrumarNome(l.querySelector('.p-nome').value);
      const onde = escritas.length > 1 ? `Linha ${[...linhas.children].indexOf(l) + 1}: ` : '';
      if (!nome) throw new Error(`${onde}${onde ? 'e' : 'E'}screva o nome do visitante.`);
      let telefone;
      try { telefone = normalizar(l.querySelector('.p-telefone').value); } catch (e) {
        throw new Error(onde ? `${nome}: ${e.message}` : e.message);
      }
      return { ...comuns, nome, telefone, autoriza_anuncio: l.querySelector('.aceita').checked ? 1 : 0 };
    });
  }

  function lerIgreja() {
    const nome = arrumar(ler(parteIgreja, 'igreja'));
    const representante = arrumarNome(ler(parteIgreja, 'representante'));
    if (!nome) throw new Error('Escreva o nome da igreja.');
    if (!representante) throw new Error('Escreva o nome do representante.');
    return [{
      tipo: 'igreja', nome, representante, telefone: normalizar(ler(parteIgreja, 'telefone-igreja')),
      convidado_por: null, observacoes: obsIgreja.value.trim() || null, autoriza_anuncio: 1,
    }];
  }

  const form = formulario([!v && modos, zona, data], 'Registar visitante', async () => {
    const registos = modo === 'igreja' ? lerIgreja() : lerPessoas();
    const dia = dataVisita();
    if (!dia) throw new Error('Escreva a data da visita.');
    if (dia > hoje()) throw new Error('A data da visita está no futuro.');
    await guardar(registos.map((r) => ({ ...r, id: v?.id, ...(comData ? { data_visita: dia } : {}) })));
  });
  const botoes = form.querySelector(':scope > .acoes:last-child');
  function nomeDoBotao(nome) { form.nomear(nome); }
  if (cancelar) botoes.append(el('button', { type: 'button', onclick: cancelar }, 'Cancelar'));
  form.addEventListener('input', mudou);
  data?.querySelector('input').addEventListener('input', () => { for (const l of linhas.children) l.avisar(); });
  escolher(modo);
  return form;
}

/** O que dizer depois de guardar. */
export function dizerGuardado(registos, alterado) {
  const [r] = registos;
  if (alterado) return r.tipo === 'igreja' ? 'Igreja guardada.' : 'Visitante guardado.';
  if (registos.length > 1) return `${registos.length} pessoas registadas.`;
  return r.tipo === 'igreja' ? `${r.nome} ficou registada.` : 'Visitante registado.';
}
