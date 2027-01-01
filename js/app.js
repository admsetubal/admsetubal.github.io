import * as base from './dados/base.js';
import * as drive from './dados/google_drive.js';
import * as pasta from './dados/pasta_backup.js';
import * as rececao from './dados/rececao.js';
import { ecraAbrir, ecraBloqueado, ecraPrimeiraVez } from './modulos/acesso.js';
import { ecraBackup } from './modulos/backup.js';
import * as servico from './modulos/backup_servico.js';
import { ecraCadastro } from './modulos/cadastro.js';
import { ecraConfiguracoes } from './modulos/configuracoes.js';
import { ecraInicio } from './modulos/inicio.js';
import { ecraEntrar, ecraPrimeiraPessoa } from './modulos/entrada.js';
import { ecraAtivarRececao, ecraRececao } from './modulos/rececao.js';
import { avisar, el, perguntar } from './nucleo/dom.js';
import { haRascunho, largar, podeSair } from './nucleo/rascunho.js';
import * as sessao from './nucleo/sessao.js';

const raiz = document.getElementById('app');
const mostrar = (...nos) => raiz.replaceChildren(...nos);

const emBreve = (titulo, texto) => () => [el('h1', {}, titulo), el('p', {}, texto)];

const SECCOES = {
  inicio: { nome: 'Início', ecra: ecraInicio },
  cadastro: { nome: 'Cadastro', ecra: ecraCadastro },
  consultas: { nome: 'Consultas', ecra: emBreve('Consultas', 'Os aniversariantes e os filtros chegam na etapa 6.') },
  agenda: { nome: 'Agenda', ecra: emBreve('Agenda', 'O calendário chega na etapa 7.') },
  documentos: { nome: 'Documentos', gestao: true, ecra: emBreve('Documentos', 'As cartas e a carteirinha chegam na etapa 8.') },
  backup: { nome: 'Backup', gestao: true, ecra: (ir) => ecraBackup(ir, identificar) },
  configuracoes: {
    nome: 'Configurações',
    gestao: true,
    ecra: (ir) => ecraConfiguracoes(ir, { aoMudarSessao: desenharMenu }),
  },
};

const PARADA = 10 * 60_000;

let atual = null;
let folha;
let menu;
let pedido = 0;
let cortina = null;
let ultimoUso = Date.now();

function desenharMenu() {
  const visiveis = Object.entries(SECCOES).filter(([, s]) => !s.gestao || sessao.podeGerir());
  menu.replaceChildren(
    el('img', { src: 'icones/logo.png', alt: '', width: '567', height: '900' }),
    el('strong', {}, 'Gestão ADM Setúbal'),
    ...visiveis.map(([chave, s]) => el('button', {
      type: 'button', 'data-seccao': chave, 'aria-current': chave === atual ? 'page' : null, onclick: async () => { if (await podeSair()) irPara(chave); },
    }, s.nome)),
    el('div', { class: 'quem' },
      el('span', {}, sessao.atual().nome),
      el('button', { type: 'button', onclick: async () => { if (await podeSair()) bloquear(true); } }, 'Trocar de utilizador'),
      el('button', { type: 'button', onclick: sair }, 'Sair')));
  if (atual && SECCOES[atual].gestao && !sessao.podeGerir()) irPara('inicio');
}

async function irPara(chave) {
  const este = ++pedido;
  const mudou = atual !== chave;
  atual = chave;
  for (const b of menu.querySelectorAll('[data-seccao]')) {
    if (b.dataset.seccao === chave) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  try {
    const nos = await SECCOES[chave].ecra(irPara);
    if (este !== pedido) return;
    folha.replaceChildren(...nos.filter(Boolean));
    if (mudou) folha.scrollTop = 0;
  } catch (e) {
    if (e.codigo !== 'sessao') avisar(e.message, true);
  }
}

/** Tapa o ecrã até alguém escrever a palavra-passe. O trabalho por acabar fica à espera. */
async function bloquear(trocar = false) {
  if (cortina || !sessao.atual()) return;
  const anterior = sessao.atual();
  cortina = el('div', { class: 'cortina' });
  document.body.append(cortina);
  avisar('');
  raiz.inert = true;
  for (const d of document.querySelectorAll('dialog[open]:not(.nova-versao)')) d.close('');
  try {
    await base.bloquear();
    cortina.append(await ecraEntrar(async (pessoa) => {
      abrirCortina();
      if (pessoa.id === anterior.id) {
        sessao.definir(pessoa);
        renovarDrive();
        if (atual === 'inicio') await irPara('inicio');
      } else {
        await entrar(pessoa);
      }
    }, { sugerida: trocar ? null : anterior.id, baseAberta: true }));
  } catch (e) {
    cortina.append(ecraBloqueado('Não foi possível bloquear a app', e.message));
  }
}

function abrirCortina() {
  cortina?.remove();
  cortina = null;
  raiz.inert = false;
  ultimoUso = Date.now();
}

async function sair() {
  if (!(await podeSair())) return;
  let escolha = 'sem';
  if (servico.haPorGuardar() || (sessao.podeGerir() && servico.haPorEnviar())) {
    escolha = await perguntar({
      titulo: 'Fazer backup antes de sair?',
      texto: servico.haPorGuardar()
        ? 'Há alterações que ainda só existem neste navegador.'
        : 'Há alterações que ainda não estão no Google Drive.',
      opcoes: [
        { nome: 'Fazer backup agora', valor: 'com', principal: true },
        { nome: 'Sair sem backup', valor: 'sem' },
        { nome: 'Cancelar', valor: '' },
      ],
    });
  }
  if (!escolha) return;
  try {
    if (escolha === 'com' && servico.haPorGuardar()) avisar(`Backup guardado: ${await servico.fazer('ao_sair')}`);
  } catch (e) {
    avisar(`O backup falhou e a app continua aberta. ${e.message}`, true);
    return;
  }
  if (escolha === 'com' && sessao.podeGerir() && servico.haPorEnviar()) {
    avisar('A guardar no Google Drive…');
    try {
      await servico.ligarDrive();
      await servico.noDrive('ao_sair');
      avisar('Backup guardado, também no Google Drive.');
    } catch (e) {
      const mesmoAssim = await perguntar({
        titulo: 'A cópia no Google Drive falhou',
        texto: `${e.message} O backup neste computador ficou feito.`,
        opcoes: [{ nome: 'Ficar na app', valor: '', principal: true }, { nome: 'Sair mesmo assim', valor: 'sair' }],
      });
      if (!mesmoAssim) return;
    }
  }
  servico.parar();
  drive.largarAcesso();
  await base.fechar();
  sessao.definir(null);
  abrirCortina();
  atual = null;
  mostrar(await ecraEntrar(entrar));
}

/** Aproveita o clique em Entrar para renovar o acesso. Se não der, o Início explica o que falta. */
async function renovarDrive() {
  if (!sessao.podeGerir() || !drive.conta() || drive.ligado() || !navigator.onLine) return;
  try {
    await servico.ligarDrive();
    if (atual === 'inicio' && !cortina) irPara('inicio');
  } catch { /* fica por ligar */ }
}

/** A base já está aberta: falta saber quem é a pessoa. */
async function identificar() {
  sessao.definir(null);
  atual = null;
  await servico.iniciar();
  const pessoas = await base.pessoas();
  mostrar(pessoas.length ? await ecraEntrar(entrar, { baseAberta: true }) : ecraPrimeiraPessoa(entrar));
}

async function entrar(pessoa) {
  largar();
  sessao.definir(pessoa);
  ultimoUso = Date.now();
  atual = null;
  await servico.iniciar();
  renovarDrive();
  menu = el('nav', { class: 'menu', 'aria-label': 'Secções' });
  folha = el('main', { tabindex: '-1' });
  desenharMenu();
  mostrar(el('div', { class: 'estrutura' }, menu, folha));
  navigator.storage.persist().then(() => { if (atual === 'inicio' && !cortina) irPara('inicio'); });
  await irPara('inicio');
}

for (const evento of ['pointerdown', 'pointermove', 'keydown', 'wheel']) {
  window.addEventListener(evento, () => {
    // Se o computador acordou depois da pausa, o primeiro toque não a pode apagar.
    if (Date.now() - ultimoUso < PARADA) ultimoUso = Date.now();
    else bloquear();
  }, { passive: true, capture: true });
}
setInterval(() => { if (Date.now() - ultimoUso >= PARADA) bloquear(); }, 5000);

servico.aoMudar((erro) => {
  if (erro) avisar(`O backup automático falhou. ${erro.message}`, true);
  if (atual === 'inicio' && !cortina) irPara('inicio');
});

window.addEventListener('beforeunload', (ev) => {
  if (servico.haPorGuardar() || haRascunho()) ev.preventDefault();
});

function prepararOffline() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((registo) => {
    const propor = () => {
      if (!registo.waiting || !navigator.serviceWorker.controller || document.querySelector('.nova-versao')) return;
      document.body.append(el('dialog', { class: 'nova-versao', open: true },
        el('p', {}, 'Há uma versão nova da app.'),
        el('div', { class: 'acoes' },
          el('button', { class: 'principal', onclick: () => registo.waiting.postMessage('ativar') }, 'Atualizar app'),
          el('button', { onclick: (e) => e.target.closest('dialog').remove() }, 'Mais tarde'))));
    };
    propor();
    registo.addEventListener('updatefound', () => {
      registo.installing?.addEventListener('statechange', propor);
    });
  }).catch(() => avisar('A app ainda não consegue abrir sem internet.', true));
  let tinhaControlo = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (tinhaControlo) location.reload();
    tinhaControlo = true;
  });
}

/** Duas janelas a escrever na mesma base podiam estragá-la: só uma pode abrir. */
function unicaJanela() {
  return new Promise((resolver) => {
    navigator.locks.request('gestao-igreja', { ifAvailable: true }, (posse) => {
      resolver(!!posse);
      return posse ? new Promise(() => {}) : undefined;
    });
  });
}

async function arrancar() {
  if (!window.isSecureContext || !navigator.storage?.getDirectory || !navigator.locks) {
    mostrar(ecraBloqueado('Navegador não suportado', 'Abra a app no Chrome ou no Edge, num endereço que comece por https.'));
    return;
  }
  prepararOffline();
  if (!(await unicaJanela())) {
    mostrar(ecraBloqueado('A app já está aberta', 'Feche a outra janela ou separador e tente de novo.'));
    return;
  }
  await drive.carregar();
  if (await rececao.carregar()) {
    mostrar(ecraRececao());
    return;
  }
  base.iniciar();
  await pasta.carregar();
  if (drive.conta() && navigator.onLine) drive.preparar().catch(() => {});
  const { existe } = await base.estado();
  const primeiraVez = () => mostrar(ecraPrimeiraVez(identificar,
    () => mostrar(ecraAtivarRececao(() => mostrar(ecraRececao()), primeiraVez))));
  if (!existe) primeiraVez();
  else if ((await base.pessoas()).length) mostrar(await ecraEntrar(entrar));
  else mostrar(ecraAbrir(identificar));
}

arrancar().catch((e) => {
  mostrar(ecraBloqueado('Não foi possível abrir a app', e.message));
});
