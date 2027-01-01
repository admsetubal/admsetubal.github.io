/**
 * Fecha dados com uma chave pública. Quem os fecha já não os consegue abrir:
 * só a base da secretaria tem a chave privada.
 */
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
const b64 = (bytes) => {
  let t = '';
  for (const b of new Uint8Array(bytes)) t += String.fromCharCode(b);
  return btoa(t);
};
const deB64 = (texto) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));

export async function criarPar() {
  const par = await crypto.subtle.generateKey(
    { ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
  const [publica, privada] = await Promise.all([par.publicKey, par.privateKey].map((c) => crypto.subtle.exportKey('jwk', c)));
  return { publica, privada };
}

export async function fechar(publica, dados) {
  const rsa = await crypto.subtle.importKey('jwk', publica, RSA, false, ['encrypt']);
  const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const conteudo = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(JSON.stringify(dados)));
  const chave = await crypto.subtle.encrypt(RSA, rsa, await crypto.subtle.exportKey('raw', aes));
  return new TextEncoder().encode(JSON.stringify({ versao: 1, chave: b64(chave), iv: b64(iv), conteudo: b64(conteudo) }));
}

export async function abrir(privada, bytes) {
  const e = JSON.parse(new TextDecoder().decode(bytes));
  if (e.versao !== 1) throw new Error('versão desconhecida');
  const rsa = await crypto.subtle.importKey('jwk', privada, RSA, false, ['decrypt']);
  const aes = await crypto.subtle.importKey('raw', await crypto.subtle.decrypt(RSA, rsa, deB64(e.chave)), 'AES-GCM', false, ['decrypt']);
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(e.iv) }, aes, deB64(e.conteudo));
  return JSON.parse(new TextDecoder().decode(claro));
}
