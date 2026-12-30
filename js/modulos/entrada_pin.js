import * as base from '../dados/base.js';
import { el } from '../nucleo/dom.js';
import { NOMES_PERFIL } from '../nucleo/sessao.js';
import { campoSenha, capa, formulario } from './acesso.js';

export const campoPin = (id, nome) => el('div', {},
  el('label', { for: id }, nome),
  el('input', {
    id, class: 'pin', type: 'password', inputmode: 'numeric', maxlength: '6', autocomplete: 'off',
    oninput: (e) => { e.target.value = e.target.value.replace(/\D/g, ''); },
  }));

export function pinRepetido(form) {
  const pin = form.querySelector('#pin').value;
  if (pin.length !== 6) throw new Error('O PIN tem de ter 6 números.');
  if (pin !== form.querySelector('#pin2').value) throw new Error('Os dois PIN não são iguais.');
  return pin;
}

export function ecraPrimeiraPessoa(aoEntrar) {
  return capa(
    el('h2', {}, 'Quem é o Secretário?'),
    el('p', {}, 'O Secretário altera os dados e dá acesso às outras pessoas. O PIN pede-se sempre que a app fica parada.'),
    formulario([
      el('div', {}, el('label', { for: 'nome' }, 'O seu nome'),
        el('input', { id: 'nome', type: 'text', autocomplete: 'off' })),
      campoPin('pin', 'PIN de 6 números'),
      campoPin('pin2', 'Repetir PIN'),
    ], 'Guardar e entrar', async (f) => {
      const nome = f.querySelector('#nome').value;
      if (!nome.trim()) throw new Error('Escreva o seu nome.');
      await aoEntrar(await base.criarPrimeiraPessoa(nome, pinRepetido(f)));
    }));
}

/** Escolher o nome e escrever o PIN. */
export async function ecraPin(aoEntrar, { sugerida, aoSair } = {}) {
  const pessoas = await base.pessoas();
  const zona = el('div', { class: 'zona' });

  const escolher = () => zona.replaceChildren(capa(
    el('h2', {}, 'Quem está a usar a app?'),
    el('div', { class: 'pessoas' }, pessoas.map((p) => el('button', { type: 'button', onclick: () => pedirPin(p) },
      el('span', {}, p.nome), el('span', { class: 'leve' }, NOMES_PERFIL[p.perfil])))),
    aoSair && el('button', { type: 'button', class: 'ligacao', onclick: aoSair }, 'Fechar os dados')));

  const pedirPin = (p) => {
    zona.replaceChildren(capa(
      el('h2', {}, p.nome),
      formulario([campoPin('pin', 'PIN')], 'Entrar', async (f) => {
        const campo = f.querySelector('#pin');
        try {
          await aoEntrar(await base.entrar(p.id, campo.value));
        } catch (e) {
          campo.value = '';
          campo.focus();
          throw e;
        }
      }),
      el('div', { class: 'acoes' },
        el('button', { type: 'button', class: 'ligacao', onclick: escolher }, 'Não é esta pessoa'),
        el('button', { type: 'button', class: 'ligacao', onclick: () => esqueci(p) }, 'Esqueci o PIN'))));
    zona.querySelector('input').focus();
  };

  const esqueci = (p) => {
    zona.replaceChildren(capa(
      el('h2', {}, 'Criar um PIN novo'),
      p.perfil === 'admin'
        ? formulario([
          campoSenha('senha', 'Palavra-passe dos dados'),
          campoPin('pin', 'PIN novo de 6 números'),
          campoPin('pin2', 'Repetir PIN novo'),
        ], 'Guardar PIN e entrar', async (f) => {
          await aoEntrar(await base.recuperarPin(p.id, f.querySelector('#senha').value, pinRepetido(f)));
        })
        : el('p', {}, 'Peça ao Secretário um PIN novo. Ele cria-o em Configurações, Pessoas.'),
      el('button', { type: 'button', class: 'ligacao', onclick: () => pedirPin(p) }, 'Voltar')));
  };

  const conhecida = pessoas.find((p) => p.id === sugerida) ?? (pessoas.length === 1 ? pessoas[0] : null);
  if (conhecida) setTimeout(() => pedirPin(conhecida)); else escolher();
  return zona;
}
