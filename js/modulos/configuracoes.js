import { LISTAS } from '../dados/repositorio_listas.js';
import { guardarIgreja, obterIgreja } from '../dados/repositorio_igreja.js';
import { avisar, el } from '../nucleo/dom.js';
import { formulario } from './acesso.js';
import { seccaoAnuncio } from './anuncio_config.js';
import { seccaoLista } from './listas.js';
import { seccaoPessoas } from './pessoas.js';
import { seccaoTablet } from './tablet_config.js';

const CAMPOS = [
  ['nome', 'Nome da igreja', 'text'], ['morada', 'Morada', 'text'],
  ['telefone', 'Telefone', 'tel'], ['pastor_nome', 'Nome do pastor', 'text'],
];

async function seccaoIgreja() {
  const igreja = await obterIgreja();
  return el('section', {},
    el('h2', {}, 'Dados da igreja'),
    formulario(CAMPOS.map(([id, nome, tipo]) => el('div', {},
      el('label', { for: id }, nome),
      el('input', { id, type: tipo, value: igreja?.[id] ?? '', autocomplete: 'off' }))), 'Guardar dados', async (f) => {
      const dados = Object.fromEntries(CAMPOS.map(([id]) => [id, f.querySelector(`#${id}`).value.trim()]));
      if (!dados.nome) throw new Error('Escreva o nome da igreja.');
      await guardarIgreja(dados);
      avisar('Dados guardados.');
    }));
}

let aberta = 'igreja';

export async function ecraConfiguracoes(irPara, { aoMudarSessao }) {
  const partes = {
    igreja: ['Igreja', () => seccaoIgreja()],
    pessoas: ['Pessoas', () => seccaoPessoas(aoMudarSessao)],
    ...Object.fromEntries(Object.entries(LISTAS).map(([chave, l]) => [chave, [l.nome, () => seccaoLista(chave)]])),
    anuncio: ['Anúncio de visitantes', seccaoAnuncio],
    tablet: ['Tablet da receção', seccaoTablet],
  };
  const zona = el('div');
  let pedido = 0;

  const abrir = async (chave) => {
    // Voltar a clicar no separador aberto não pode apagar o que está escrito.
    if (chave === aberta && zona.hasChildNodes()) return;
    const este = ++pedido;
    const parte = await partes[chave][1]();
    if (este !== pedido) return;
    aberta = chave;
    zona.replaceChildren(parte);
    for (const b of menu.children) {
      if (b.dataset.parte === chave) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
  };

  const menu = el('nav', { class: 'partes', 'aria-label': 'Partes das configurações' },
    Object.entries(partes).map(([chave, [nome]]) => el('button', {
      type: 'button', 'data-parte': chave, onclick: () => abrir(chave).catch((e) => avisar(e.message, true)),
    }, nome)));

  await abrir(aberta);
  return [el('h1', {}, 'Configurações'), menu, zona];
}
