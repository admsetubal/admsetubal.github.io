/** Lembra-se da pasta de backups escolhida neste navegador. */
import * as armario from './armario.js';

let pasta = null;

export const suportada = () => 'showDirectoryPicker' in window;
export const nome = () => pasta?.name ?? null;

export async function carregar() {
  pasta = suportada() ? await armario.ler('pasta') : null;
}

export async function escolher() {
  pasta = await window.showDirectoryPicker({ id: 'backups', mode: 'readwrite', startIn: 'documents' });
  await armario.guardar('pasta', pasta);
}

export async function autorizada() {
  return !!pasta && (await pasta.queryPermission({ mode: 'readwrite' })) === 'granted';
}

/** Tem de ser chamada a partir de um clique. */
export async function pedirAutorizacao() {
  return !!pasta && (await pasta.requestPermission({ mode: 'readwrite' })) === 'granted';
}

const existe = async (ficheiro) => {
  try {
    await pasta.getFileHandle(ficheiro);
    return true;
  } catch (e) {
    if (e.name === 'NotFoundError') return false;
    throw e;
  }
};

/** Grava sem nunca substituir um backup anterior e relê para confirmar. */
export async function gravar(nomeBase, bytes) {
  let ficheiro = `${nomeBase}.db`;
  for (let n = 2; await existe(ficheiro); n++) ficheiro = `${nomeBase}_${n}.db`;
  const destino = await pasta.getFileHandle(ficheiro, { create: true });
  const escrita = await destino.createWritable();
  await escrita.write(bytes);
  await escrita.close();
  const lido = new Uint8Array(await (await destino.getFile()).arrayBuffer());
  if (lido.length !== bytes.length || lido.some((b, i) => b !== bytes[i])) {
    throw new Error('O ficheiro gravado não ficou igual à base.');
  }
  return ficheiro;
}
