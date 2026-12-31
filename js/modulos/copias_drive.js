import * as drive from '../dados/google_drive.js';
import { dataHora } from '../nucleo/datas.js';
import { el } from '../nucleo/dom.js';
import { campoSenha, formulario } from './acesso.js';
import { confirmarBackup } from './resumo_backup.js';

const tamanho = (n) => (n < 1024 * 1024
  ? `${Math.max(1, Math.round(n / 1024))} KB`
  : `${(n / 1024 / 1024).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} MB`);

/** Escolhe uma cópia do Drive, confirma o que ela contém e entrega-a a quem a vai usar. */
export async function ecraCopiasDrive(titulo, aoEscolher) {
  const copias = await drive.listar();
  if (!copias.length) return el('p', {}, `Não há cópias desta app na conta ${drive.conta()}.`);
  return formulario([
    el('div', {}, el('label', { for: 'copia' }, 'Cópia no Google Drive'),
      el('select', { id: 'copia' }, copias.map((c, i) => el('option', { value: c.id },
        `${dataHora(c.criado)}, ${tamanho(c.tamanho)}${i === 0 ? ' (mais recente)' : ''}`)))),
    campoSenha('senha-drive', 'Palavra-passe dos backups'),
  ], 'Recuperar esta cópia', async (f) => {
    const senha = f.querySelector('#senha-drive').value;
    if (!senha) throw new Error('Escreva a palavra-passe dos backups.');
    const copia = copias.find((c) => c.id === f.querySelector('#copia').value);
    const bytes = await drive.descarregar(copia);
    if (!(await confirmarBackup({ name: copia.nome, lastModified: copia.criado }, bytes, senha, titulo))) return;
    await aoEscolher(bytes, senha);
  });
}
