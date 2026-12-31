import * as base from '../dados/base.js';
import * as drive from '../dados/google_drive.js';
import * as pasta from '../dados/pasta_backup.js';
import { obterIgreja } from '../dados/repositorio_igreja.js';
import { maioridadeTratada, resumoInicio, tornarAtivo } from '../dados/repositorio_inicio.js';
import { dataCurta, idade } from '../nucleo/datas.js';
import { avisar, el } from '../nucleo/dom.js';
import { podeGerir } from '../nucleo/sessao.js';
import * as servico from './backup_servico.js';
import { abrirFicha } from './cadastro.js';

const linha = (nome, estado, bom, explicacao) => el('li', {},
  el('span', { class: 'nome' }, nome),
  el('span', { class: `estado ${bom ? 'bom' : 'atencao'}` }, estado),
  el('span', { class: 'leve' }, explicacao));

const numero = (n, nome, nota) => el('div', {},
  el('span', { class: 'valor' }, String(n)), el('span', { class: 'nome' }, nome), el('span', { class: 'leve' }, nota));

function linhaDrive(semDrive) {
  if (!drive.conta()) return linha('Google Drive', 'Por ligar', false, 'Sem esta cópia, uma avaria no computador pode levar os dados. Liga-se em Backup.');
  if (!semDrive) return linha('Google Drive', 'Em dia', true, `A cópia mais recente está na conta ${drive.conta()}.`);
  return drive.ligado()
    ? linha('Google Drive', 'Cópia em breve', false, 'Há alterações novas. A app envia uma cópia, no máximo, de 10 em 10 minutos.')
    : linha('Google Drive', 'Por guardar', false, 'O acesso à Google dura cerca de uma hora. É preciso um clique para o renovar.');
}

/** Batizado ou batizada, conforme a ficha; sem essa indicação, batizado(a). */
const fim = (p) => ({ M: 'o', F: 'a' }[p.sexo] ?? 'o(a)');

export async function ecraInicio(irPara) {
  const [igreja, { semBackup, semDrive }, autorizada, permanente, r] = await Promise.all([
    obterIgreja(), base.situacao(), pasta.autorizada(), navigator.storage.persisted(), resumoInicio(),
  ]);

  const ficha = (p) => el('button', {
    type: 'button', class: 'pequeno', 'aria-label': `Abrir a ficha de ${p.nome}`,
    onclick: () => { abrirFicha(p.id); irPara('cadastro'); },
  }, 'Abrir ficha');
  const acao = (nome, p, fazer) => podeGerir() && el('button', {
    type: 'button', class: 'pequeno',
    onclick: async () => {
      try { await fazer(p.id); await irPara('inicio'); } catch (e) { avisar(e.message, true); }
    },
  }, nome);
  const aviso = (titulo, texto, ...botoes) => el('li', {},
    el('span', { class: 'nome' }, titulo), el('span', { class: 'acoes' }, botoes), el('span', { class: 'leve' }, texto));

  const avisos = [
    ...r.maioridades.map((p) => aviso(
      p.passou ? `${p.nome} fez 18 anos a ${dataCurta(p.dia)}` : `${p.nome} faz 18 anos a ${dataCurta(p.dia)}`,
      `${p.batismo_aguas ? `É batizad${fim(p)}.` : p.status === 'congregando' ? `Não é batizad${fim(p)}: fica como Congregando, já adult${fim(p)}.` : `Não é batizad${fim(p)}: confirme o estado na ficha.`} Confirme os dados e a autorização com a própria pessoa.`,
      ficha(p), p.passou && acao('Já tratei', p, maioridadeTratada))),
    ...r.batizados.map((p) => aviso(`${p.nome} já é batizad${fim(p)}`,
      `Tem ${idade(p.data_nascimento)} anos e o estado ainda é Congregando. Pode passar a Ativo.`,
      ficha(p), acao('Passar a Ativo', p, tornarAtivo))),
  ];

  const guardarNoDrive = async (ev) => {
    ev.target.disabled = true;
    try {
      await servico.ligarDrive();
      await servico.noDrive('manual');
      avisar('Cópia guardada no Google Drive.');
      await irPara('inicio');
    } catch (e) {
      ev.target.disabled = false;
      avisar(e.message, true);
    }
  };

  return [
    el('h1', {}, 'Início'),
    podeGerir() && drive.conta() && semDrive && !drive.ligado() && el('div', { class: 'faixa' },
      el('span', {}, 'Há alterações que ainda não estão no Google Drive.'),
      el('button', { onclick: guardarNoDrive }, 'Guardar no Drive')),
    !igreja && podeGerir() && el('div', { class: 'faixa' },
      el('span', {}, 'Comece por escrever os dados da igreja.'),
      el('button', { onclick: () => irPara('configuracoes') }, 'Preencher dados')),
    el('div', { class: 'numeros' },
      numero(r.ativos, 'Membros ativos', 'Com o estado Ativo'),
      numero(r.congregados, 'Congregados', 'Com o estado Congregando'),
      numero(r.visitantes, 'Visitantes', `Neste mês, em ${r.visitas} ${r.visitas === 1 ? 'visita' : 'visitas'}`),
      numero(r.criancas, 'Crianças', '0 a 12 anos'),
      numero(r.adolescentes, 'Adolescentes / Jovens', '13 a 17 anos'),
      numero(r.batismos, 'Batismos', 'Neste ano, com data registada')),
    avisos.length > 0 && el('section', {},
      el('h2', {}, 'A precisar da sua atenção'), el('ul', { class: 'linhas lista' }, avisos)),
    el('section', {},
      el('h2', {}, 'Onde estão os seus dados'),
      el('ul', { class: 'linhas' },
        linha('Este navegador', permanente ? 'Protegido' : 'Por proteger', permanente, permanente
          ? 'O navegador não apaga os dados sozinho. Limpar os dados do site continua a apagá-los.'
          : 'O navegador ainda pode apagar os dados se faltar espaço. Instalar a app ajuda a protegê-los.'),
        linha('Pasta neste computador',
          !autorizada ? 'Por ligar' : semBackup ? 'Backup em breve' : 'Em dia',
          autorizada && !semBackup,
          !autorizada ? 'Sem esta pasta não há backup automático.'
            : semBackup ? 'Há alterações novas. O backup é feito 30 segundos depois da última.'
              : `Todas as alterações estão guardadas em “${pasta.nome()}”.`),
        linhaDrive(semDrive)),
      podeGerir() && el('div', { class: 'acoes' }, el('button', { onclick: () => irPara('backup') }, 'Ver backups'))),
  ];
}
