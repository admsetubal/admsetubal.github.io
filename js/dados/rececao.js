/**
 * O tablet da receção. Não tem a base da igreja: guarda só os visitantes do dia
 * e os que ainda não chegaram ao Drive.
 */
import { carimbo, hoje } from '../nucleo/datas.js';
import { fechar } from '../nucleo/envelope.js';
import * as armario from './armario.js';
import * as drive from './google_drive.js';
import { chave } from './repositorio_visitantes.js';

const JANELA = 90;

let estado = null;
const gravar = () => armario.guardar('rececao', estado);

/** Verdadeiro se este aparelho é o tablet da receção. */
export async function carregar() {
  estado = await armario.ler('rececao');
  if (estado) await limpar();
  return !!estado;
}

async function lerConfiguracao() {
  const [ficheiro] = await drive.listar('rececao');
  if (!ficheiro) {
    throw new Error('Falta preparar o tablet na app da secretaria, em Configurações > Tablet da receção. Confirme também se entrou na mesma conta Google.');
  }
  const { versao, chave, corpo, telefone } = JSON.parse(new TextDecoder().decode(await drive.descarregar(ficheiro)));
  if (versao !== 1 || !chave) throw new Error('A preparação do tablet é de outra versão. Atualize a app nos dois aparelhos.');
  return { chave, corpo, telefone };
}

export async function ativar() {
  const configuracao = await lerConfiguracao();
  estado = {
    configuracao,
    dispositivo: crypto.randomUUID(),
    visitas: [],
    memoria: [],
    // Esta chave não sai do aparelho; serve para reconhecer quem volta sem guardar o nome.
    marca: await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
  };
  await gravar();
}

export async function desativar() {
  if (porEnviar().length) throw new Error('Há visitantes por enviar à secretaria. Envie-os primeiro.');
  await armario.apagar('rececao');
  await drive.desligar();
  estado = null;
}

const recuar = (iso, dias) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
};

async function marcar(v) {
  const m = await crypto.subtle.sign('HMAC', estado.marca, new TextEncoder().encode(chave(v)));
  return btoa(String.fromCharCode(...new Uint8Array(m)));
}

/** O que já foi enviado só fica no tablet até ao fim do dia. */
async function limpar() {
  const dia = hoje();
  const visitas = estado.visitas.filter((v) => !v.enviada || v.data_visita === dia);
  const memoria = estado.memoria.filter((m) => m.dia > recuar(dia, JANELA));
  if (visitas.length === estado.visitas.length && memoria.length === estado.memoria.length) return;
  estado.visitas = visitas;
  estado.memoria = memoria;
  await gravar();
}

export const anuncio = () => estado.configuracao;
export const porEnviar = () => estado.visitas.filter((v) => !v.enviada);
export const deAntes = () => porEnviar().filter((v) => v.data_visita !== hoje());

/** As visitas de hoje, com o número de vezes que a pessoa veio em 90 dias, segundo este tablet. */
export async function deHoje() {
  await limpar();
  const dia = hoje();
  return Promise.all(estado.visitas.filter((v) => v.data_visita === dia).map(async (v) => {
    if (v.tipo === 'igreja') return { ...v };
    const marca = await marcar(v);
    const antes = estado.memoria.filter((m) => m.marca === marca && m.dia < dia).length;
    return { ...v, vez: antes + 1 };
  }));
}

async function lembrar(v) {
  if (v.tipo === 'igreja') return;
  const marca = await marcar(v);
  estado.memoria = estado.memoria.filter((m) => m.id !== v.id);
  // Duas inscrições no mesmo dia contam como uma visita.
  if (!estado.memoria.some((m) => m.marca === marca && m.dia === v.data_visita)) {
    estado.memoria.push({ id: v.id, marca, dia: v.data_visita });
  }
}

/** Guarda todos os registos de uma vez. */
export async function guardar(lista) {
  const anteriores = structuredClone({ visitas: estado.visitas, memoria: estado.memoria });
  try {
    for (const dados of lista) await juntar(dados);
    await gravar();
  } catch (e) {
    Object.assign(estado, anteriores);
    throw e;
  }
}

async function juntar(dados) {
  const antiga = estado.visitas.find((v) => v.id === dados.id);
  if (antiga?.enviada) throw new Error('Este visitante já foi enviado. Peça à secretaria para o corrigir.');
  const visita = {
    ...dados,
    id: antiga?.id ?? crypto.randomUUID(),
    data_visita: antiga?.data_visita ?? hoje(),
    criado_em: antiga?.criado_em ?? new Date().toISOString().slice(0, 19).replace('T', ' '),
    enviada: false,
  };
  await lembrar(visita);
  if (antiga) estado.visitas[estado.visitas.indexOf(antiga)] = visita;
  else estado.visitas.push(visita);
}

export async function apagar(id) {
  if (estado.visitas.find((v) => v.id === id)?.enviada) throw new Error('Este visitante já foi enviado. Peça à secretaria para o apagar.');
  estado.visitas = estado.visitas.filter((v) => v.id !== id);
  estado.memoria = estado.memoria.filter((m) => m.id !== id);
  await gravar();
}

/** Envia para o Drive o que falta. Tem de ser chamada a partir de um clique. */
export async function enviar() {
  await drive.ligar();
  // A secretaria pode ter mudado a chave ou a mensagem.
  estado.configuracao = await lerConfiguracao();
  const lote = porEnviar();
  if (lote.length) {
    const visitas = lote.map(({ enviada, ...v }) => v);
    const bytes = await fechar(estado.configuracao.chave, { dispositivo: estado.dispositivo, visitas });
    await drive.enviar(`visitantes_${carimbo()}.json`, bytes, { tipo: 'visitantes' });
    const enviadas = new Set(lote.map((v) => v.id));
    for (const v of estado.visitas) if (enviadas.has(v.id)) v.enviada = true;
  }
  await gravar();
  await limpar();
  return lote.length;
}
