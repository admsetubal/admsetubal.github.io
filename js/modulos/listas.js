import {
  LISTAS, adicionarItem, apagarItem, exigirDepartamento, guardarOrdem, mudarEstado, mudarNome, obterLista,
} from '../dados/repositorio_listas.js';
import { guardarOpcao, obterOpcoes } from '../dados/repositorio_opcoes.js';
import { avisar, el, perguntar } from '../nucleo/dom.js';
import { formulario } from './acesso.js';

/** Uma lista editável: adicionar, mudar nome, ordenar, desativar e apagar. */
export async function seccaoLista(lista) {
  const { nome, novo, adicionar, nota, opcao } = LISTAS[lista];
  const ligada = opcao && (await obterOpcoes())[opcao];
  const linhas = el('ul', { class: 'linhas lista' });
  let editar = null;

  const agir = (foco, acao) => async () => {
    try { await acao(); } catch (e) { avisar(e.message, true); }
    await desenhar(foco);
  };

  function linhaEdicao(item) {
    const campo = el('input', { id: `nome-${item.id}`, type: 'text', value: item.nome, autocomplete: 'off', 'aria-label': `Novo nome de ${item.nome}` });
    const fechar = () => { editar = null; return desenhar(`${item.id}:nome`); };
    const form = formulario([campo], 'Guardar nome', async () => {
      await mudarNome(lista, item.id, campo.value);
      await fechar();
    });
    form.querySelector('.acoes').append(el('button', { type: 'button', onclick: fechar }, 'Cancelar'));
    form.addEventListener('keydown', (e) => { if (e.key === 'Escape') fechar(); });
    return el('li', { class: 'em-edicao' }, form);
  }

  function linha(item, i, itens) {
    if (editar === item.id) return linhaEdicao(item);
    const mover = (passo) => {
      const ids = itens.map((x) => x.id);
      [ids[i], ids[i + passo]] = [ids[i + passo], ids[i]];
      return guardarOrdem(lista, ids);
    };
    const botao = (chave, texto, acao, extra = {}) => el('button', {
      type: 'button', class: 'pequeno', 'data-foco': `${item.id}:${chave}`,
      onclick: agir(`${item.id}:${chave}`, acao), ...extra,
    }, texto);
    return el('li', { class: item.ativo ? null : 'desativado' },
      el('span', { class: 'nome' }, item.nome),
      el('span', { class: 'acoes' },
        botao('subir', '↑', () => mover(-1), { disabled: i === 0, 'aria-label': `Subir ${item.nome}` }),
        botao('descer', '↓', () => mover(1), { disabled: i === itens.length - 1, 'aria-label': `Descer ${item.nome}` }),
        botao('nome', 'Mudar nome', async () => { editar = item.id; }),
        botao('estado', item.ativo ? 'Desativar' : 'Reativar', () => mudarEstado(lista, item.id, !item.ativo)),
        item.usos === 0 && botao('apagar', 'Apagar', async () => {
          const resposta = await perguntar({
            titulo: `Apagar “${item.nome}”?`,
            texto: 'Ninguém o está a usar. Depois de apagado, só volta se o escrever de novo.',
            opcoes: [{ nome: 'Apagar', valor: 'sim', principal: true }, { nome: 'Cancelar', valor: '' }],
          });
          if (resposta === 'sim') await apagarItem(lista, item.id);
        })),
      !item.ativo && el('span', { class: 'leve' }, 'Desativado: não aparece nas escolhas novas.'),
      item.usos > 0 && el('span', { class: 'leve' }, `Em uso ${item.usos} ${item.usos === 1 ? 'vez' : 'vezes'}.`),
      lista === 'cargos' && el('label', { class: 'opcao' },
        el('input', {
          type: 'checkbox', checked: !!item.exige_departamento, 'data-foco': `${item.id}:dep`,
          onchange: (e) => agir(`${item.id}:dep`, () => exigirDepartamento(item.id, e.target.checked))(),
        }), 'Pede o departamento que lidera'));
  }

  async function desenhar(foco) {
    const itens = await obterLista(lista);
    linhas.replaceChildren(...(itens.length
      ? itens.map(linha)
      : [el('li', { class: 'leve' }, 'Esta lista está vazia. Adicione a primeira opção em baixo.')]));
    if (editar) linhas.querySelector('.em-edicao input')?.select();
    else if (foco) linhas.querySelector(`[data-foco="${foco}"]:not(:disabled)`)?.focus();
  }

  await desenhar();
  const campoNovo = el('input', { id: 'novo', type: 'text', autocomplete: 'off' });
  return el('section', {},
    el('h2', {}, nome),
    nota && el('p', { class: 'leve' }, nota),
    opcao && el('label', { class: 'opcao' },
      el('input', {
        type: 'checkbox', role: 'switch', checked: ligada,
        onchange: async (e) => {
          const caixa = e.target;
          try {
            await guardarOpcao(opcao, caixa.checked);
            avisar(caixa.checked ? `${nome}: ligado no cadastro.` : `${nome}: desligado no cadastro.`);
          } catch (erro) { caixa.checked = !caixa.checked; avisar(erro.message, true); }
        },
      }),
      el('span', {}, 'Usar no cadastro', el('span', { class: 'leve' }, 'Desligado, não aparece na ficha. O que já estiver escrito não se perde.'))),
    linhas,
    formulario([el('div', {}, el('label', { for: 'novo' }, novo), campoNovo)], adicionar, async () => {
      await adicionarItem(lista, campoNovo.value);
      campoNovo.value = '';
      await desenhar();
      campoNovo.focus();
    }));
}
