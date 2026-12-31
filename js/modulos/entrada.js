import * as base from '../dados/base.js';
import * as pasta from '../dados/pasta_backup.js';
import { el } from '../nucleo/dom.js';
import { campoSenha, capa, formulario } from './acesso.js';

const MINIMO = 10;
const valor = (f, id) => f.querySelector(`#${id}`).value;

/** Lê uma palavra-passe nova escrita duas vezes. */
export function senhaRepetida(form) {
  const senha = valor(form, 'senha');
  if (senha.length < MINIMO) throw new Error(`Use pelo menos ${MINIMO} caracteres.`);
  if (senha !== valor(form, 'senha2')) throw new Error('As duas palavras-passe não são iguais.');
  return senha;
}

export const camposSenhaNova = (nome = 'A sua palavra-passe') => [
  campoSenha('senha', nome, true),
  campoSenha('senha2', 'Repetir palavra-passe', true),
];

const escolhaPessoa = (pessoas, sugerida) => el('div', {},
  el('label', { for: 'quem' }, 'Utilizador'),
  el('select', { id: 'quem' }, pessoas.map((p) => el('option', { value: p.id, selected: p.id === sugerida }, p.nome))));

export function ecraPrimeiraPessoa(aoEntrar) {
  return capa(
    el('h2', {}, 'Quem é o Secretário?'),
    el('p', {}, 'Escreva o seu nome e crie a palavra-passe do dia a dia. Tem de ser diferente da dos backups.'),
    formulario([
      el('div', {}, el('label', { for: 'nome' }, 'O seu nome'),
        el('input', { id: 'nome', type: 'text', autocomplete: 'off' })),
      camposSenhaNova(),
    ].flat(), 'Guardar e entrar', async (f) => {
      if (!valor(f, 'nome').trim()) throw new Error('Escreva o seu nome.');
      await aoEntrar(await base.criarPrimeiraPessoa(valor(f, 'nome'), senhaRepetida(f)));
    }));
}

/** Prova com a palavra-passe dos backups e cria a palavra-passe pessoal. */
function ecraSenhaNova(admins, aoEntrar, { titulo, texto, baseAberta, voltar }) {
  return capa(
    el('h2', {}, titulo),
    el('p', {}, texto),
    formulario([
      escolhaPessoa(admins),
      campoSenha('mestra', 'Palavra-passe dos backups'),
      camposSenhaNova('A sua palavra-passe nova'),
    ].flat(), 'Guardar e entrar', async (f) => {
      const senha = senhaRepetida(f);
      if (!baseAberta) await pasta.pedirAutorizacao().catch(() => {});
      await aoEntrar(await base.recuperarSenha(valor(f, 'quem'), valor(f, 'mestra'), senha));
    }),
    voltar && el('button', { type: 'button', class: 'ligacao', onclick: voltar }, 'Voltar'));
}

/** Escolher o utilizador e escrever a palavra-passe, num só ecrã. */
export async function ecraEntrar(aoEntrar, { sugerida, baseAberta = false } = {}) {
  const todas = await base.pessoas();
  const pessoas = todas.filter((p) => p.temSenha);
  const admins = todas.filter((p) => p.perfil === 'admin');
  const zona = el('div', { class: 'zona' });

  const entrar = () => {
    zona.replaceChildren(capa(
      el('h2', {}, 'Entrar'),
      formulario([escolhaPessoa(pessoas, sugerida), campoSenha('senha', 'Palavra-passe')], 'Entrar', async (f) => {
        const campo = f.querySelector('#senha');
        // O pedido de acesso à pasta tem de vir logo a seguir ao clique.
        if (!baseAberta && !(await pasta.autorizada())) await pasta.pedirAutorizacao().catch(() => {});
        try {
          await aoEntrar(await base.entrar(valor(f, 'quem'), campo.value));
        } catch (e) {
          campo.value = '';
          campo.focus();
          throw e;
        }
      }),
      el('button', { type: 'button', class: 'ligacao', onclick: esqueci }, 'Esqueci a palavra-passe')));
    setTimeout(() => zona.querySelector('#senha')?.focus());
  };

  const esqueci = () => zona.replaceChildren(ecraSenhaNova(admins, aoEntrar, {
    titulo: 'Criar uma palavra-passe nova',
    texto: 'Só para o Secretário, com a palavra-passe dos backups. As outras pessoas pedem uma nova ao Secretário.',
    baseAberta,
    voltar: entrar,
  }));

  if (pessoas.some((p) => p.perfil === 'admin')) entrar();
  else {
    zona.replaceChildren(ecraSenhaNova(admins, aoEntrar, {
      titulo: 'Crie a sua palavra-passe',
      texto: 'A partir de agora, cada pessoa entra com a sua. A palavra-passe que usava até aqui fica só para os backups.',
      baseAberta,
    }));
  }
  return zona;
}
