import * as base from '../dados/base.js';
import * as drive from '../dados/google_drive.js';
import { obterAnuncio } from '../dados/repositorio_visitantes.js';
import { avisar, el } from '../nucleo/dom.js';
import * as servico from './backup_servico.js';

/** Deixa no Drive o que o tablet precisa: a chave pública e a mensagem do anúncio. */
async function preparar() {
  await servico.ligarDrive();
  const [chave, { corpo, telefone }, [anterior]] = [await base.chaveRececao(), await obterAnuncio(), await drive.listar('rececao')];
  const bytes = new TextEncoder().encode(JSON.stringify({ versao: 1, chave, corpo, telefone }));
  await drive.enviar('tablet_rececao.json', bytes, { tipo: 'rececao', substituir: anterior?.id });
  // Sem esta cópia, um computador novo não abriria os envios feitos com a chave.
  await servico.noDrive('manual');
}

export async function seccaoTablet() {
  if (!drive.conta()) {
    return el('section', {}, el('h2', {}, 'Tablet da receção'),
      el('p', {}, 'Ligue primeiro o Google Drive, em Backup. É por lá que os visitantes chegam do tablet.'));
  }
  const [pronta] = await base.consultar('SELECT criada_em FROM chave_rececao WHERE id = 1');
  const botao = el('button', {
    class: 'principal',
    onclick: async () => {
      botao.disabled = true;
      try {
        await preparar();
        botao.textContent = 'Atualizar o tablet';
        avisar('Tablet preparado. Siga os passos no tablet.');
      } catch (e) { avisar(e.message, true); }
      botao.disabled = false;
    },
  }, pronta ? 'Atualizar o tablet' : 'Preparar o tablet');
  return el('section', {},
    el('h2', {}, 'Tablet da receção'),
    el('p', {}, 'O tablet abre sem palavra-passe, só para registar visitantes. Não tem fichas de membros.'),
    el('div', { class: 'acoes' }, botao),
    el('p', {}, 'Depois, no tablet:'),
    el('ol', { class: 'passos' },
      el('li', {}, 'Ligue o bloqueio de ecrã com código.'),
      el('li', {}, `Abra ${location.host} no Chrome e escolha “Este é o tablet da receção”.`),
      el('li', {}, `Entre com a conta ${drive.conta()}.`)),
    el('p', { class: 'leve' }, 'Se mudar a mensagem ou o número do anúncio, carregue em “Atualizar o tablet”. A mudança chega lá no envio seguinte.'));
}
