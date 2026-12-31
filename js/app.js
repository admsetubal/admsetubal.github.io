import * as base from './dados/base.js';
import * as pasta from './dados/pasta_backup.js';
import { obterIgreja } from './dados/repositorio_igreja.js';
import { ecraAbrir, ecraBloqueado, ecraPrimeiraVez } from './modulos/acesso.js';
import { ecraBackup } from './modulos/backup.js';
import * as servico from './modulos/backup_servico.js';
import { ecraCadastro } from './modulos/cadastro.js';
import { ecraConfiguracoes } from './modulos/configuracoes.js';
import { ecraInicio } from './modulos/inicio.js';
import { ecraPin, ecraPrimeiraPessoa } from './modulos/entrada_pin.js';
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
    ecra: (ir) => ecraConfiguracoes(ir, { aoGuardarIgreja: atualizarNome, aoMudarSessao: desenharMenu }),
  },
};

const PARADA = 10 * 60_000;

let atual = null;
let folha;
let menu;
let pedido = 0;
let cortina = null;
let ultimoUso = Date.now();

async function atualizarNome() {
  menu.querySelector('strong').textContent = (await obterIgreja())?.nome ?? 'Gestão da Igreja';
}

function desenharMenu() {
  const visiveis = Object.entries(SECCOES).filter(([, s]) => !s.gestao || sessao.podeGerir());
  const nome = menu.querySelector('strong') ?? el('strong');
  menu.replaceChildren(nome,
    ...visiveis.map(([chave, s]) => el('button', {
      type: 'button', 'data-seccao': chave, 'aria-current': chave === atual ? 'page' : null, onclick: async () => { if (await podeSair()) irPara(chave); },
    }, s.nome)),
    el('div', { class: 'quem' },
      el('span', {}, sessao.atual().nome),
      el('button', { type: 'button', onclick: async () => { if (await podeSair()) bloquear(true); } }, 'Trocar de pessoa'),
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

/** Tapa o ecrã até alguém escrever o PIN. O trabalho por acabar fica à espera. */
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
    cortina.append(await ecraPin(async (pessoa) => {
      abrirCortina();
      if (pessoa.id === anterior.id) {
        sessao.definir(pessoa);
        if (atual === 'inicio') await irPara('inicio');
      } else {
        await entrar(pessoa);
      }
    }, { sugerida: trocar ? null : anterior.id, aoSair: sair }));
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
  if (servico.haPorGuardar()) {
    escolha = await perguntar({
      titulo: 'Fazer backup antes de sair?',
      texto: 'Há alterações que ainda só existem neste navegador.',
      opcoes: [
        { nome: 'Fazer backup agora', valor: 'com', principal: true },
        { nome: 'Sair sem backup', valor: 'sem' },
        { nome: 'Cancelar', valor: '' },
      ],
    });
  }
  if (!escolha) return;
  try {
    if (escolha === 'com') avisar(`Backup guardado: ${await servico.fazer('ao_sair')}`);
  } catch (e) {
    avisar(`O backup falhou e a app continua aberta. ${e.message}`, true);
    return;
  }
  servico.parar();
  await base.fechar();
  sessao.definir(null);
  abrirCortina();
  atual = null;
  mostrar(ecraAbrir(identificar));
}

/** A base já está aberta: falta saber quem é a pessoa. */
async function identificar() {
  sessao.definir(null);
  atual = null;
  await servico.iniciar();
  const pessoas = await base.pessoas();
  mostrar(pessoas.length ? await ecraPin(entrar, { aoSair: sair }) : ecraPrimeiraPessoa(entrar));
}

async function entrar(pessoa) {
  largar();
  sessao.definir(pessoa);
  ultimoUso = Date.now();
  atual = null;
  menu = el('nav', { class: 'menu', 'aria-label': 'Secções' });
  folha = el('main', { tabindex: '-1' });
  desenharMenu();
  mostrar(el('div', { class: 'estrutura' }, menu, folha));
  await atualizarNome();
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
  base.iniciar();
  await pasta.carregar();
  const { existe } = await base.estado();
  mostrar(existe ? ecraAbrir(identificar) : ecraPrimeiraVez(identificar));
}

arrancar().catch((e) => {
  mostrar(ecraBloqueado('Não foi possível abrir a app', e.message));
});
