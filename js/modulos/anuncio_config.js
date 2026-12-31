import { guardarAnuncio, obterAnuncio } from '../dados/repositorio_visitantes.js';
import { avisar, el } from '../nucleo/dom.js';
import { mostrar, normalizar } from '../nucleo/telefones.js';
import { formulario } from './acesso.js';

/** Para quem vai o anúncio dos visitantes e com que palavras. */
export async function seccaoAnuncio() {
  const { corpo, telefone, temIgreja } = await obterAnuncio();
  if (!temIgreja) {
    return el('section', {}, el('h2', {}, 'Anúncio de visitantes'),
      el('p', {}, 'Escreva primeiro o nome da igreja, em Igreja.'));
  }
  const texto = el('textarea', { id: 'corpo', rows: '8' });
  texto.value = corpo;
  return el('section', {},
    el('h2', {}, 'Anúncio de visitantes'),
    formulario([
      el('div', {}, el('label', { for: 'numero' }, 'WhatsApp de quem anuncia (opcional)'),
        el('input', { id: 'numero', type: 'tel', value: mostrar(telefone), autocomplete: 'off' }),
        el('p', { class: 'leve' }, 'Sem número, escolhe o contacto ou o grupo em cada envio.')),
      el('div', {}, el('label', { for: 'corpo' }, 'Mensagem'), texto,
        el('p', { class: 'leve' }, 'A app troca {data} pela data do culto e {lista} pelos nomes.')),
    ], 'Guardar anúncio', async (f) => {
      if (!texto.value.includes('{lista}')) throw new Error('A mensagem precisa de {lista}, que é onde entram os nomes.');
      await guardarAnuncio({ corpo: texto.value.trim(), telefone: normalizar(f.querySelector('#numero').value) });
      avisar('Anúncio guardado.');
    }));
}
