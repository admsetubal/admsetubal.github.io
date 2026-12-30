import * as base from '../dados/base.js';
import { avisar, el } from '../nucleo/dom.js';
import * as sessao from '../nucleo/sessao.js';
import { formulario } from './acesso.js';
import { campoPin, pinRepetido } from './entrada_pin.js';

const EXPLICACAO = {
  admin: 'Altera tudo: dados, listas, documentos e backups.',
  lideranca: 'Para o Pastor, a liderança e o Vice-Secretário. Consulta e partilha, sem alterar.',
};

const escolhaPerfil = (atual) => el('fieldset', {},
  el('legend', {}, 'Perfil'),
  Object.entries(sessao.NOMES_PERFIL).map(([valor, nome]) => el('label', { class: 'opcao' },
    el('input', { type: 'radio', name: 'perfil', value: valor, checked: valor === atual }),
    el('span', {}, nome, el('span', { class: 'leve' }, EXPLICACAO[valor])))));

/** Pessoas com acesso à app, os seus perfis e PIN. */
export async function seccaoPessoas(aoMudarSessao) {
  const zona = el('section');

  async function guardar(dados, mensagem) {
    sessao.definir(await base.guardarPessoa(dados));
    avisar(mensagem);
    aoMudarSessao();
    if (sessao.podeGerir()) await listar();
  }

  function ficha(pessoa) {
    const nome = el('input', { id: 'nome', type: 'text', value: pessoa?.nome ?? '', autocomplete: 'off' });
    const form = formulario([
      el('div', {}, el('label', { for: 'nome' }, 'Nome'), nome),
      escolhaPerfil(pessoa?.perfil ?? 'lideranca'),
      campoPin('pin', pessoa ? 'PIN novo (deixe vazio para manter o atual)' : 'PIN de 6 números'),
      campoPin('pin2', 'Repetir PIN'),
    ], pessoa ? 'Guardar alterações' : 'Adicionar pessoa', async (f) => {
      const trocaPin = !pessoa || f.querySelector('#pin').value || f.querySelector('#pin2').value;
      await guardar({
        id: pessoa?.id,
        nome: nome.value,
        perfil: f.querySelector('[name=perfil]:checked').value,
        ativo: pessoa?.ativo ?? 1,
        pin: trocaPin ? pinRepetido(f) : undefined,
      }, pessoa ? 'Alterações guardadas.' : 'Pessoa adicionada.');
    });
    form.querySelector('.acoes').append(el('button', { type: 'button', onclick: listar }, 'Cancelar'));
    zona.replaceChildren(el('h2', {}, pessoa ? pessoa.nome : 'Adicionar pessoa'), form);
    nome.focus();
  }

  async function listar() {
    const pessoas = await base.consultar(
      'SELECT id, nome, perfil, ativo FROM utilizadores ORDER BY ativo DESC, perfil, nome COLLATE NOCASE');
    zona.replaceChildren(
      el('h2', {}, 'Pessoas'),
      el('p', {}, 'Quem pode entrar na app. O PIN separa o que cada um faz; a proteção dos dados é a palavra-passe.'),
      el('ul', { class: 'linhas lista' }, pessoas.map((p) => el('li', { class: p.ativo ? null : 'desativado' },
        el('span', { class: 'nome' }, p.nome),
        el('span', { class: 'acoes' },
          el('button', { type: 'button', class: 'pequeno', onclick: () => ficha(p) }, 'Alterar'),
          el('button', {
            type: 'button',
            class: 'pequeno',
            onclick: () => guardar({ ...p, ativo: !p.ativo }, p.ativo ? 'Acesso retirado.' : 'Acesso reposto.')
              .catch((e) => avisar(e.message, true)),
          }, p.ativo ? 'Retirar acesso' : 'Repor acesso')),
        el('span', { class: 'leve' }, `${sessao.NOMES_PERFIL[p.perfil] ?? p.perfil}${p.ativo ? '' : ', sem acesso'}`)))),
      el('div', { class: 'acoes' }, el('button', { type: 'button', class: 'principal', onclick: () => ficha(null) }, 'Adicionar pessoa')));
  }

  await listar();
  return zona;
}
