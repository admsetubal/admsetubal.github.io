import * as base from '../dados/base.js';
import * as drive from '../dados/google_drive.js';
import * as pasta from '../dados/pasta_backup.js';
import { dataHora } from '../nucleo/datas.js';
import { avisar, el } from '../nucleo/dom.js';
import { formulario } from './acesso.js';
import * as servico from './backup_servico.js';
import { ecraCopiasDrive } from './copias_drive.js';
import { confirmarBackup } from './resumo_backup.js';

const TIPOS = {
  manual: 'Feito à mão', automatico: 'Automático', ao_sair: 'Ao sair',
  antes_de_restaurar: 'Antes de restaurar',
};

export async function ecraBackup(irPara, aoRestaurar) {
  const { semBackup, semDrive, backups } = await base.situacao();
  const autorizada = await pasta.autorizada();
  const atualizar = () => irPara('backup');

  const tentar = (acao) => async () => {
    try { await acao(); await atualizar(); } catch (e) {
      if (e.name !== 'AbortError') avisar(e.message, true);
    }
  };

  const escolher = tentar(async () => {
    await pasta.escolher();
    avisar(`Backup guardado: ${await servico.naPasta('manual')}`);
  });

  const seccaoPasta = !pasta.suportada()
    ? el('p', {}, 'Este navegador não permite o backup automático numa pasta. Use o Chrome ou o Edge.')
    : [
      el('p', {}, pasta.nome()
        ? `Pasta escolhida: “${pasta.nome()}”.`
        : 'Escolha uma pasta deste computador. A app guarda lá uma cópia depois de cada conjunto de alterações.'),
      el('div', { class: 'acoes' },
        pasta.nome() && !autorizada && el('button', {
          class: 'principal',
          onclick: tentar(async () => {
            if (!(await pasta.pedirAutorizacao())) throw new Error('Sem autorização, o backup automático não funciona.');
          }),
        }, 'Autorizar pasta'),
        el('button', { class: pasta.nome() ? null : 'principal', onclick: escolher },
          pasta.nome() ? 'Mudar de pasta' : 'Escolher pasta')),
    ];

  const ligarDrive = (outraConta) => tentar(async () => {
    await servico.ligarDrive({ outraConta });
    avisar('A guardar no Google Drive…');
    await servico.noDrive('manual');
    avisar(`Cópia guardada no Google Drive, na conta ${drive.conta()}.`);
  });
  const copias = el('div', { class: 'copias' });
  const verCopias = async (ev) => {
    ev.target.disabled = true;
    try {
      await servico.ligarDrive();
      copias.replaceChildren(await ecraCopiasDrive('Substituir os dados atuais?', async (bytes, senha) => {
        await servico.fazer('antes_de_restaurar');
        await base.restaurar(bytes, senha);
        await servico.iniciar();
        avisar('Backup restaurado.');
        await aoRestaurar();
      }));
    } catch (e) { avisar(e.message, true); }
    ev.target.disabled = false;
  };
  if (drive.configurado() && navigator.onLine) drive.preparar().catch(() => {});

  const seccaoDrive = !drive.configurado()
    ? el('p', {}, 'Falta registar a app na Google. Só é preciso uma vez.')
    : !drive.conta() ? [
      el('p', {}, 'Cada backup passa a ter uma cópia no Google Drive da igreja, já cifrada. A app só vê os ficheiros que ela própria criou.'),
      el('div', { class: 'acoes' }, el('button', { class: 'principal', onclick: ligarDrive(false) }, 'Ligar ao Google Drive')),
    ] : [
      el('p', { class: `estado ${semDrive ? 'atencao' : 'bom'}` }, semDrive ? 'Há alterações que ainda não estão no Drive.' : 'Todas as alterações estão no Drive.'),
      el('p', {}, `Conta: ${drive.conta()}.`),
      el('div', { class: 'acoes' },
        el('button', { class: 'principal', onclick: ligarDrive(false) }, 'Guardar no Drive agora'),
        el('button', { onclick: verCopias }, 'Ver cópias no Drive'),
        el('button', { onclick: ligarDrive(true) }, 'Mudar de conta')),
      copias,
    ];

  const resultado = el('div');
  const verificar = async () => {
    const v = await base.verificar();
    const l = (nome, bom) => el('li', {}, el('span', { class: 'nome' }, nome),
      el('span', { class: `estado ${bom ? 'bom' : 'atencao'}` }, bom ? 'Passou' : 'Falhou'));
    resultado.replaceChildren(el('ul', { class: 'linhas' },
      l('Dados cifrados', v.cifrada), l('Base sem danos', v.integra),
      l('Ligações entre registos', v.relacoes), l('27 tabelas presentes', v.tabelas === 27)));
  };

  return [
    el('h1', {}, 'Backup'),
    el('section', {},
      el('p', { class: `estado ${semBackup ? 'atencao' : 'bom'}` },
        semBackup ? 'Há alterações sem backup neste computador.' : backups.length ? 'Todas as alterações têm backup neste computador.' : 'Ainda não há alterações para guardar.'),
      el('div', { class: 'acoes' },
        autorizada && el('button', {
          class: 'principal',
          onclick: tentar(async () => avisar(`Backup guardado: ${await servico.naPasta('manual')}`)),
        }, 'Fazer backup agora'),
        el('button', {
          onclick: tentar(async () => avisar(`Backup descarregado: ${await servico.descarregar('manual')}`)),
        }, 'Descarregar cópia'))),
    el('section', {}, el('h2', {}, 'Backup automático'), seccaoPasta),
    el('section', {}, el('h2', {}, 'Google Drive'), seccaoDrive),
    el('section', {},
      el('h2', {}, 'Restaurar um backup'),
      el('p', {}, 'Os dados atuais são substituídos pelos do ficheiro, incluindo os utilizadores. Antes disso, a app mostra o que ele contém e guarda uma cópia do que tem agora.'),
      formulario([
        el('div', {}, el('label', { for: 'ficheiro' }, 'Ficheiro de backup'),
          el('input', { id: 'ficheiro', type: 'file', accept: '.db' })),
        el('div', {}, el('label', { for: 'senha' }, 'Palavra-passe do backup'),
          el('input', { id: 'senha', type: 'password', autocomplete: 'off' })),
      ], 'Restaurar backup', async (f) => {
        const [ficheiro] = f.ficheiro.files;
        if (!ficheiro) throw new Error('Escolha o ficheiro de backup.');
        const bytes = new Uint8Array(await ficheiro.arrayBuffer());
        if (!(await confirmarBackup(ficheiro, bytes, f.senha.value, 'Substituir os dados atuais?'))) return;
        await servico.fazer('antes_de_restaurar');
        await base.restaurar(bytes, f.senha.value);
        await servico.iniciar();
        avisar('Backup restaurado.');
        await aoRestaurar();
      })),
    el('section', {},
      el('h2', {}, 'Últimos backups deste computador'),
      backups.length
        ? el('ul', { class: 'linhas' }, backups.map((b) => el('li', {},
          el('span', { class: 'nome' }, b.ficheiro),
          el('span', {}, { pasta: 'Pasta', drive: 'Google Drive' }[b.destino] ?? 'Transferências'),
          el('span', { class: 'leve' }, `${TIPOS[b.tipo] ?? b.tipo}, ${dataHora(`${b.criado_em.replace(' ', 'T')}Z`)}`))))
        : el('p', { class: 'leve' }, 'Os backups que fizer aparecem aqui.')),
    el('section', {},
      el('h2', {}, 'Verificar a base'),
      el('div', { class: 'acoes' }, el('button', { onclick: () => verificar().catch((e) => avisar(e.message, true)) }, 'Verificar agora')),
      resultado),
  ];
}
