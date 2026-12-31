import * as base from '../dados/base.js';
import * as drive from '../dados/google_drive.js';
import * as pasta from '../dados/pasta_backup.js';
import { carimbo } from '../nucleo/datas.js';

const ESPERA = 30_000;
/** Para não encher o Drive, os envios automáticos têm pelo menos este intervalo. */
const INTERVALO_DRIVE = 10 * 60_000;

let temporizador = null;
let temporizadorDrive = null;
let porGuardar = false;
let porEnviar = false;
let ultimoEnvio = 0;
let geracao = 0;
let emCurso = Promise.resolve();
let envioEmCurso = Promise.resolve();
const ouvintes = new Set();

const notificar = (erro) => { for (const f of ouvintes) f(erro); };
export const aoMudar = (f) => { ouvintes.add(f); return () => ouvintes.delete(f); };
export const haPorGuardar = () => porGuardar;
/** Só conta para quem já ligou uma conta do Drive. */
export const haPorEnviar = () => porEnviar && !!drive.conta();

export async function iniciar() {
  parar();
  const s = await base.situacao();
  porGuardar = s.semBackup;
  porEnviar = s.semDrive;
  if (porGuardar) agendar();
  agendarDrive();
}

export function parar() {
  clearTimeout(temporizador);
  clearTimeout(temporizadorDrive);
  temporizador = temporizadorDrive = null;
  porGuardar = porEnviar = false;
}

function agendar() {
  clearTimeout(temporizador);
  temporizador = setTimeout(async () => {
    if (!(await pasta.autorizada())) return;
    try { await naPasta('automatico'); } catch (e) { notificar(e); }
  }, ESPERA);
}

function agendarDrive() {
  clearTimeout(temporizadorDrive);
  if (!haPorEnviar()) return;
  temporizadorDrive = setTimeout(async () => {
    if (!haPorEnviar()) return;
    // Sem acesso, o Início pede um clique; a Google não deixa renovar sozinha.
    if (!drive.ligado()) { notificar(); return; }
    try { await noDrive('automatico'); } catch (e) {
      ultimoEnvio = Date.now();
      agendarDrive();
      notificar(e);
    }
  }, Math.max(ESPERA, ultimoEnvio + INTERVALO_DRIVE - Date.now()));
}

/** Pede o acesso ao Drive a seguir a um clique e envia o que faltar. */
export async function ligarDrive(opcoes) {
  const antes = drive.conta();
  await drive.ligar(opcoes);
  if (antes !== drive.conta()) {
    await base.esquecerDrive();
    porEnviar = true;
  }
  agendarDrive();
}

window.addEventListener('online', () => { if (haPorEnviar()) agendarDrive(); });

base.aoAlterar(() => {
  geracao++;
  porGuardar = porEnviar = true;
  agendar();
  agendarDrive();
  notificar();
});

// Um backup de cada vez.
const emFila = (acao) => {
  const novo = emCurso.then(acao);
  emCurso = novo.catch(() => {});
  return novo;
};

async function concluir(ficheiro, tipo, destino, antes) {
  // Se algo mudou durante a cópia, essa alteração continua por guardar.
  const completo = antes === geracao;
  await base.registarBackup({ ficheiro, tipo, destino, completo });
  if (completo && destino === 'drive') { porEnviar = false; clearTimeout(temporizadorDrive); }
  else if (completo) { porGuardar = false; clearTimeout(temporizador); }
  notificar();
  return ficheiro;
}

export const naPasta = (tipo) => emFila(async () => {
  const antes = geracao;
  const bytes = await base.exportar();
  const ficheiro = await pasta.gravar(`backup_igreja_${carimbo()}`, bytes);
  return concluir(ficheiro, tipo, 'pasta', antes);
});

export const descarregar = (tipo) => emFila(async () => {
  const antes = geracao;
  const bytes = await base.exportar();
  const ficheiro = `backup_igreja_${carimbo()}.db`;
  const endereco = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const ligacao = document.createElement('a');
  ligacao.href = endereco;
  ligacao.download = ficheiro;
  ligacao.click();
  setTimeout(() => URL.revokeObjectURL(endereco), 60_000);
  return concluir(ficheiro, tipo, 'descarga', antes);
});

/** O envio corre à parte, para uma internet lenta não atrasar o backup na pasta. */
export function noDrive(tipo) {
  const novo = envioEmCurso.then(async () => {
    const antes = geracao;
    const bytes = await emFila(() => base.exportar());
    const ficheiro = await drive.enviar(`backup_igreja_${carimbo()}.db`, bytes);
    ultimoEnvio = Date.now();
    await concluir(ficheiro, tipo, 'drive', antes);
    agendarDrive();
    return ficheiro;
  });
  envioEmCurso = novo.catch(() => {});
  return novo;
}

/** Usa a pasta se estiver autorizada; senão, descarrega o ficheiro. */
export async function fazer(tipo) {
  if ((await pasta.autorizada()) || (await pasta.pedirAutorizacao())) return naPasta(tipo);
  return descarregar(tipo);
}
