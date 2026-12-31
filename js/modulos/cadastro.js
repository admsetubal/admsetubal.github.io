import { avisar, el } from '../nucleo/dom.js';
import { largar, podeSair } from '../nucleo/rascunho.js';
import { fichaMembro, listaMembros, verMembro } from './membros.js';
import { ecraVisitantes } from './visitantes.js';

let aberta = 'membros';
let fichaPedida = null;

/** Outro ecrã pede para o cadastro abrir já numa ficha. */
export function abrirFicha(id) { aberta = 'membros'; fichaPedida = id; }

/** Membros e visitantes. As partes internas mudam sem sair deste ecrã. */
export async function ecraCadastro() {
  const zona = el('div', { class: 'zona-cadastro' });
  let pedido = 0;

  const mostrar = async (criar) => {
    const este = ++pedido;
    largar();
    try {
      const nos = await criar();
      if (este !== pedido) return;
      zona.replaceChildren(...[nos].flat().filter(Boolean));
      zona.closest('main')?.scrollTo(0, 0);
      zona.querySelector('[data-inicio]')?.focus();
    } catch (e) {
      avisar(e.message, true);
    }
  };

  const ir = {
    lista: () => mostrar(() => listaMembros(ir)),
    ver: (id) => mostrar(() => verMembro(id, ir)),
    editar: (id) => mostrar(() => fichaMembro({ id }, ir)),
    novo: () => mostrar(() => fichaMembro({}, ir)),
    converter: (visitante) => { marcar('membros'); return mostrar(() => fichaMembro({ visitante }, ir)); },
    visitantes: () => { marcar('visitantes'); return mostrar(() => ecraVisitantes(ir)); },
  };

  function marcar(chave) {
    aberta = chave;
    for (const b of menu.children) {
      if (b.dataset.parte === chave) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
  }

  const abrir = async (chave) => {
    if (!(await podeSair())) return;
    marcar(chave);
    await (chave === 'membros' ? ir.lista() : ir.visitantes());
  };

  const menu = el('nav', { class: 'partes', 'aria-label': 'Partes do cadastro' },
    [['membros', 'Membros'], ['visitantes', 'Visitantes']].map(([chave, nome]) => el('button', {
      type: 'button', 'data-parte': chave, onclick: () => abrir(chave),
    }, nome)));

  marcar(aberta);
  const pedida = fichaPedida;
  fichaPedida = null;
  await (pedida ? ir.ver(pedida) : aberta === 'membros' ? ir.lista() : ir.visitantes());
  return [el('h1', {}, 'Cadastro'), menu, zona];
}
