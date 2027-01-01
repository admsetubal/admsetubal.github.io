/**
 * Cópias no Google Drive da igreja. A app só chega aos ficheiros que ela própria criou.
 * O acesso dura cerca de uma hora, fica só em memória e renova-se a partir de um clique.
 */
import { CLIENTE_GOOGLE } from '../config_google.js';
import * as armario from './armario.js';

const BIBLIOTECA = 'https://accounts.google.com/gsi/client';
const API = 'https://www.googleapis.com/drive/v3';
const ENVIO = 'https://www.googleapis.com/upload/drive/v3/files';
const AMBITO = 'https://www.googleapis.com/auth/drive.file';
const PASTA = 'Backups Gestão ADM Setúbal';
const TIPO_PASTA = 'application/vnd.google-apps.folder';

export class ErroDrive extends Error {
  constructor(codigo, texto) { super(texto); this.codigo = codigo; }
}

let email = null;
let acesso = null;
let biblioteca = null;

export const configurado = () => !!CLIENTE_GOOGLE;
export const conta = () => email;
/** Há uma conta escolhida e o acesso ainda é válido. */
export const ligado = () => !!email && !!acesso && Date.now() < acesso.ate;

export async function carregar() {
  email = configurado() ? await armario.ler('drive') : null;
}

/** Carrega a biblioteca da Google com antecedência, para a janela abrir logo no clique. */
export function preparar() {
  if (!configurado()) return Promise.resolve();
  biblioteca ??= new Promise((resolver, rejeitar) => {
    const s = document.createElement('script');
    s.src = BIBLIOTECA;
    s.onload = resolver;
    s.onerror = () => {
      s.remove();
      biblioteca = null;
      rejeitar(new ErroDrive('rede', 'Não foi possível falar com a Google. Confirme a ligação à internet.'));
    };
    document.head.append(s);
  });
  return biblioteca;
}

const pedirAcesso = (sugerida) => new Promise((resolver, rejeitar) => {
  const falhar = (codigo, texto) => rejeitar(new ErroDrive(codigo, texto));
  window.google.accounts.oauth2.initTokenClient({
    client_id: CLIENTE_GOOGLE,
    scope: AMBITO,
    include_granted_scopes: false,
    prompt: sugerida ? '' : 'select_account',
    ...(sugerida ? { login_hint: sugerida } : {}),
    callback: (r) => {
      if (r.error) return falhar('recusado', 'A Google não autorizou a ligação ao Drive.');
      if (!(r.scope ?? '').split(' ').includes(AMBITO)) {
        return falhar('recusado', 'Falta autorizar o acesso aos ficheiros da app no Google Drive. Ligue de novo e marque essa opção.');
      }
      return resolver({ chave: r.access_token, ate: Date.now() + (Number(r.expires_in) - 60) * 1000 });
    },
    error_callback: (e) => falhar(e.type, e.type === 'popup_failed_to_open'
      ? 'O navegador bloqueou a janela da Google. Permita janelas pop-up para esta app e tente de novo.'
      : 'A entrada na Google não chegou ao fim.'),
  }).requestAccessToken();
});

async function entrar(outraConta) {
  await preparar();
  const novo = await pedirAcesso(outraConta ? null : email);
  const { user } = await pedir(`${API}/about?fields=user(emailAddress)`, {}, novo);
  if (email && !outraConta && user.emailAddress !== email) {
    throw new ErroDrive('conta', `Entrou com ${user.emailAddress}, mas as cópias estão em ${email}. Tente de novo com essa conta, ou use “Mudar de conta”.`);
  }
  acesso = novo;
  email = user.emailAddress;
  await armario.guardar('drive', email);
}

/** Pede ou renova o acesso. Tem de ser chamada a partir de um clique. */
export async function ligar({ outraConta = false } = {}) {
  if (outraConta || !ligado()) await entrar(outraConta);
}

/** Esquece o acesso, mas lembra-se da conta. */
export const largarAcesso = () => { acesso = null; };

export async function desligar() {
  acesso = null;
  email = null;
  await armario.apagar('drive');
}

async function pedir(endereco, opcoes = {}, com = acesso, limite = 30_000) {
  if (!com || Date.now() >= com.ate) throw new ErroDrive('acesso', 'O acesso ao Google Drive terminou. Ligue de novo.');
  let r;
  try {
    r = await fetch(endereco, {
      ...opcoes,
      headers: { ...opcoes.headers, Authorization: `Bearer ${com.chave}` },
      signal: AbortSignal.timeout(limite),
    });
  } catch {
    throw new ErroDrive('rede', 'Não foi possível falar com o Google Drive. Confirme a ligação à internet.');
  }
  if (!r.ok) await explicar(r);
  if (opcoes.bruto) return r;
  try { return await r.json(); } catch { throw new ErroDrive('rede', 'A resposta do Google Drive chegou incompleta.'); }
}

async function explicar(r) {
  const motivo = (await r.json().catch(() => null))?.error?.errors?.[0]?.reason;
  if (r.status === 401) {
    acesso = null;
    throw new ErroDrive('acesso', 'O acesso ao Google Drive terminou. Ligue de novo.');
  }
  if (motivo === 'storageQuotaExceeded') throw new ErroDrive('cheio', 'O Google Drive da igreja está cheio. Liberte espaço e tente de novo.');
  if (motivo === 'accessNotConfigured') throw new ErroDrive('registo', 'Falta ativar a Google Drive API no registo da app.');
  if (r.status === 404) throw new ErroDrive('falta', 'Esta cópia já não está no Google Drive.');
  throw new ErroDrive('drive', `O Google Drive respondeu com o erro ${r.status}. Tente mais tarde.`);
}

const procurar = (q, campos, extra = '') => pedir(
  `${API}/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent(campos)}${extra}`);

async function pastaDaApp() {
  const { files } = await procurar(
    `mimeType='${TIPO_PASTA}' and trashed=false and appProperties has { key='gestao' and value='pasta' }`,
    'files(id)', '&orderBy=createdTime');
  if (files.length) return files[0].id;
  const nova = await pedir(`${API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: PASTA, mimeType: TIPO_PASTA, appProperties: { gestao: 'pasta' } }),
  });
  return nova.id;
}

const impressao = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
  .map((b) => b.toString(16).padStart(2, '0')).join('');

/** Envia o ficheiro e só o dá como guardado se o Drive confirmar que chegou igual. */
export async function enviar(nome, bytes, { tipo = 'backup', substituir = null } = {}) {
  const pasta = await pastaDaApp();
  const inicio = await pedir(`${ENVIO}${substituir ? `/${substituir}` : ''}?uploadType=resumable&fields=id,sha256Checksum`, {
    method: substituir ? 'PATCH' : 'POST',
    bruto: true,
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': 'application/octet-stream',
      'X-Upload-Content-Length': String(bytes.length),
    },
    body: JSON.stringify(substituir ? { name: nome } : { name: nome, parents: [pasta], appProperties: { gestao: tipo } }),
  });
  const destino = inicio.headers.get('Location');
  if (!destino?.startsWith('https://www.googleapis.com/')) throw new ErroDrive('drive', 'O Google Drive não aceitou o envio.');
  const { id, sha256Checksum } = await pedir(destino, {
    method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes,
  }, acesso, 10 * 60_000);
  if (sha256Checksum !== await impressao(bytes)) {
    if (!substituir) await pedir(`${API}/files/${id}`, { method: 'DELETE', bruto: true }).catch(() => {});
    throw new ErroDrive('drive', 'A cópia no Google Drive não chegou igual. Tente de novo.');
  }
  return nome;
}

/** Os ficheiros da app de um tipo, do mais recente para o mais antigo. */
export async function listar(tipo = 'backup') {
  const todos = [];
  let pagina = '';
  do {
    const r = await procurar(
      `trashed=false and appProperties has { key='gestao' and value='${tipo}' }`,
      'nextPageToken,files(id,name,size,createdTime,sha256Checksum)',
      `&orderBy=createdTime%20desc&pageSize=100${pagina && `&pageToken=${encodeURIComponent(pagina)}`}`);
    todos.push(...r.files);
    // Para recuperar um backup, cem cópias chegam.
    pagina = tipo === 'backup' ? '' : r.nextPageToken ?? '';
  } while (pagina);
  return todos.map((f) => ({ id: f.id, nome: f.name, tamanho: Number(f.size), criado: f.createdTime, sha256: f.sha256Checksum }));
}

export async function descarregar(copia) {
  const r = await pedir(`${API}/files/${encodeURIComponent(copia.id)}?alt=media`, { bruto: true }, acesso, 10 * 60_000);
  let bytes;
  try { bytes = new Uint8Array(await r.arrayBuffer()); } catch {
    throw new ErroDrive('rede', 'A cópia não chegou inteira. Confirme a ligação à internet.');
  }
  if (await impressao(bytes) !== copia.sha256) throw new ErroDrive('drive', 'A cópia não chegou inteira. Tente de novo.');
  return bytes;
}
