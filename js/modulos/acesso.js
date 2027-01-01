import * as base from '../dados/base.js';
import * as drive from '../dados/google_drive.js';
import * as pasta from '../dados/pasta_backup.js';
import { el } from '../nucleo/dom.js';
import { ecraCopiasDrive } from './copias_drive.js';
import { confirmarBackup } from './resumo_backup.js';

const MINIMO = 12;

export const capa = (...conteudo) => el('div', { class: 'capa' },
  el('div', { class: 'capa-pano' },
    el('img', { src: 'icones/logo.png', alt: 'Logótipo da ADM Setúbal', width: '567', height: '900' }),
    el('h1', {}, 'Gestão', el('br'), 'ADM Setúbal')),
  el('div', { class: 'capa-folha' }, el('div', {}, conteudo)));

export const campoSenha = (id, nome, novo) => el('div', {},
  el('label', { for: id }, nome),
  el('input', { id, type: 'password', required: true, autocomplete: novo ? 'new-password' : 'current-password' }));

/** Liga um formulário a uma ação, com erros visíveis e sem cliques repetidos. */
function formulario(campos, botao, acao) {
  const erro = el('p', { class: 'erro', role: 'alert', hidden: true });
  const enviar = el('button', { class: 'principal' }, botao);
  let nome = botao;
  const form = el('form', { novalidate: true }, campos, erro, el('div', { class: 'acoes' }, enviar));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (enviar.disabled) return;
    erro.hidden = true;
    enviar.disabled = true;
    enviar.textContent = 'A trabalhar…';
    try {
      await acao(form);
    } catch (e) {
      erro.textContent = e.message;
      erro.hidden = false;
      if (e.codigo === 'incompleta') setTimeout(() => location.reload(), 2500);
    } finally {
      enviar.disabled = false;
      enviar.textContent = nome;
    }
  });
  /** Muda o texto do botão principal. */
  form.nomear = (novo) => { nome = novo; if (!enviar.disabled) enviar.textContent = novo; };
  return form;
}

export function ecraAbrir(aoEntrar) {
  const ecra = capa(
    el('h2', {}, 'Abrir os dados'),
    el('p', {}, 'Escreva a palavra-passe dos backups. Só é preciso uma vez neste computador.'),
    formulario([campoSenha('senha', 'Palavra-passe dos backups')], 'Abrir', async (f) => {
      // O pedido de acesso à pasta tem de vir logo a seguir ao clique.
      if (!(await pasta.autorizada())) await pasta.pedirAutorizacao().catch(() => {});
      await base.abrir(f.senha.value);
      await aoEntrar();
    }));
  setTimeout(() => ecra.querySelector('input').focus());
  return ecra;
}

export function ecraPrimeiraVez(aoEntrar, aoEscolherTablet) {
  const zona = el('div');

  const mostrarCriar = () => zona.replaceChildren(capa(
    el('h2', {}, 'Criar a base da igreja'),
    el('p', {}, 'Esta palavra-passe protege os dados e todos os backups. Se a perder, ninguém os consegue recuperar. Guarde-a em dois lugares seguros. A do dia a dia cria-se a seguir.'),
    formulario([
      campoSenha('senha', 'Palavra-passe dos backups', true),
      campoSenha('repetir', 'Repetir palavra-passe', true),
    ], 'Criar base', async (f) => {
      if (f.senha.value.length < MINIMO) throw new Error(`Use pelo menos ${MINIMO} caracteres.`);
      if (f.senha.value !== f.repetir.value) throw new Error('As duas palavras-passe não são iguais.');
      await base.criar(f.senha.value);
      await aoEntrar();
    }),
    el('button', { type: 'button', class: 'ligacao', onclick: mostrarRecuperar }, 'Já tenho um backup para recuperar'),
    drive.configurado() && el('button', { type: 'button', class: 'ligacao', onclick: aoEscolherTablet }, 'Este é o tablet da receção')));

  const mostrarDrive = () => {
    const cartao = el('div', { class: 'copias' });
    const erro = el('p', { class: 'erro', role: 'alert', hidden: true });
    drive.preparar().catch(() => {});
    const entrar = async (ev) => {
      const botao = ev.target;
      botao.disabled = true;
      erro.hidden = true;
      try {
        await drive.ligar({ outraConta: true });
        cartao.replaceChildren(await ecraCopiasDrive('Recuperar estes dados?', async (bytes, senha) => {
          await base.restaurar(bytes, senha);
          await aoEntrar();
        }));
        botao.textContent = 'Usar outra conta';
        botao.className = '';
      } catch (e) {
        erro.textContent = e.message;
        erro.hidden = false;
      }
      botao.disabled = false;
    };
    zona.replaceChildren(capa(
      el('h2', {}, 'Recuperar do Google Drive'),
      el('p', {}, 'Entre com a conta Google da igreja. Depois escolha a cópia e escreva a palavra-passe dos backups.'),
      cartao, erro,
      el('div', { class: 'acoes' }, el('button', { type: 'button', class: 'principal', onclick: entrar }, 'Entrar na conta Google')),
      el('button', { type: 'button', class: 'ligacao', onclick: mostrarRecuperar }, 'Usar um ficheiro deste computador')));
  };

  const mostrarRecuperar = () => zona.replaceChildren(capa(
    el('h2', {}, 'Recuperar de um backup'),
    el('p', {}, 'Escolha o ficheiro mais recente e escreva a palavra-passe usada quando ele foi feito.'),
    formulario([
      el('div', {}, el('label', { for: 'ficheiro' }, 'Ficheiro de backup'),
        el('input', { id: 'ficheiro', type: 'file', accept: '.db' })),
      campoSenha('senha', 'Palavra-passe do backup'),
    ], 'Recuperar dados', async (f) => {
      const [ficheiro] = f.ficheiro.files;
      if (!ficheiro) throw new Error('Escolha o ficheiro de backup.');
      const bytes = new Uint8Array(await ficheiro.arrayBuffer());
      if (!(await confirmarBackup(ficheiro, bytes, f.senha.value, 'Recuperar estes dados?'))) return;
      await base.restaurar(bytes, f.senha.value);
      await aoEntrar();
    }),
    drive.configurado() && el('button', { type: 'button', class: 'ligacao', onclick: mostrarDrive }, 'Recuperar do Google Drive'),
    el('button', { type: 'button', class: 'ligacao', onclick: mostrarCriar }, 'Criar uma base nova')));

  mostrarCriar();
  zona.style.height = '100%';
  return zona;
}

export const ecraBloqueado = (titulo, texto) => capa(
  el('h2', {}, titulo),
  el('p', {}, texto),
  el('div', { class: 'acoes' },
    el('button', { class: 'principal', onclick: () => location.reload() }, 'Tentar de novo')));

export { formulario };
