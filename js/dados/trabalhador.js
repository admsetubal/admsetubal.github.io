/*
 * Corre fora do ecrã e é o único ponto que toca no SQLite.
 *  - aparelho.db: dados só deste computador (nunca sai daqui)
 *  - igreja-a.db / igreja-b.db: a base da igreja. Um restauro escreve no
 *    ficheiro que não está em uso e só no fim troca, para nunca ficar a meio.
 */
import iniciarSqlite from '../../lib/sqlite3mc/sqlite3.js';
import { abrir as abrirEnvelope, criarPar } from '../nucleo/envelope.js';
import { arrumar, arrumarNome } from '../nucleo/texto.js';

const LOCAL = '/aparelho.db';
const BASES = ['/igreja-a.db', '/igreja-b.db'];
const ESQUEMA = 7;
const ESQUEMA_LOCAL = 2;
const MINIMO_SENHA = 10;
const PERFIS = ['admin', 'lideranca'];
const MAX_TENTATIVAS = 5;
const PAUSA = 30_000;

let sqlite;
let pool;
let vfs;
let local = null;
let base = null;
let senhaAtual = null;
let sessao = null;
let falhas = 0;
let livreEm = 0;

class ErroApp extends Error {
  constructor(codigo, texto) { super(texto); this.codigo = codigo; }
}

async function iniciar() {
  sqlite = await iniciarSqlite();
  pool = await sqlite.installOpfsSAHPoolVfs({ name: 'igreja', initialCapacity: 12 });
  if (sqlite.capi.sqlite3mc_vfs_create(pool.vfsName, 0) !== 0) {
    throw new ErroApp('cifra', 'A cifra não está disponível neste navegador.');
  }
  vfs = `multipleciphers-${pool.vfsName}`;
}

const lerSql = async (nome) => {
  const r = await fetch(new URL(`../../sql/${nome}`, import.meta.url));
  if (!r.ok) throw new ErroApp('ficheiro', `Falta o ficheiro ${nome}.`);
  return r.text();
};

function abrirFicheiro(ficheiro, senha, onde = vfs) {
  const db = new sqlite.oo1.DB({ filename: ficheiro, flags: 'c', vfs: onde });
  try {
    if (!db.selectValue('PRAGMA cipher')) throw new ErroApp('cifra', 'A cifra não está disponível.');
    db.exec(`PRAGMA key = '${senha.replaceAll("'", "''")}'`);
    db.selectValue('SELECT count(*) FROM sqlite_master');
    db.exec('PRAGMA foreign_keys = ON');
    return db;
  } catch (e) {
    db.close();
    if (e.resultCode === sqlite.capi.SQLITE_NOTADB) {
      throw new ErroApp('senha', 'A palavra-passe não abre estes dados.');
    }
    throw e;
  }
}

const existe = () => pool.getFileNames().some((f) => BASES.includes(f));

function limpar() {
  fechar();
  for (const f of [...BASES, LOCAL]) for (const s of ['', '-journal']) pool.unlink(f + s);
}

function fechar() {
  base?.close();
  local?.close();
  base = local = senhaAtual = sessao = null;
}

async function criarLocal(senha) {
  local = abrirFicheiro(LOCAL, senha);
  const sql = await lerSql('local_v1.sql');
  local.transaction(() => {
    local.exec(sql);
    local.exec({
      sql: "INSERT INTO dispositivo(id, dispositivo_id, papel) VALUES (1, ?, 'secretaria')",
      bind: [crypto.randomUUID()],
    });
  });
  await migrarLocal();
}

async function migrarLocal() {
  for (let v = local.selectValue('PRAGMA user_version') + 1; v <= ESQUEMA_LOCAL; v++) {
    const sql = await lerSql(`local_v${v}.sql`);
    local.transaction(() => local.exec(sql));
  }
}

function arrumarNomes(db) {
  for (const tabela of ['membros', 'visitantes']) {
    for (const { id, nome } of db.selectObjects(`SELECT id, nome FROM ${tabela}`)) {
      const certo = arrumarNome(nome);
      if (certo !== nome) db.exec({ sql: `UPDATE ${tabela} SET nome = ? WHERE id = ?`, bind: [certo, id] });
    }
  }
}

/** Leva uma base antiga até à versão atual. Ou muda tudo, ou não muda nada. */
async function migrar(db) {
  const versao = db.selectValue('PRAGMA user_version');
  if (versao > ESQUEMA) {
    throw new ErroApp('versao', 'Estes dados são de uma versão mais recente da app. Atualize a app primeiro.');
  }
  const passos = [];
  for (let v = versao + 1; v <= ESQUEMA; v++) passos.push(await lerSql(`base_v${v}.sql`));
  if (!passos.length) return false;
  // Refazer uma tabela com as chaves ligadas apagaria em cadeia o que depende dela.
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.transaction(() => {
      for (const sql of passos) db.exec(sql);
      if (versao < 5) arrumarNomes(db);
      if (db.selectObjects('PRAGMA foreign_key_check').length) {
        throw new ErroApp('versao', 'A atualização dos dados falhou e nada foi alterado. Faça um backup e avise.');
      }
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  return true;
}

function ativar(ficheiro) {
  local.exec({ sql: 'UPDATE dispositivo SET base_ativa = ? WHERE id = 1', bind: [ficheiro] });
}

/** Abre um backup em memória e confirma que é uma base desta app. */
function abrirBackup(bytes, senha) {
  const ficheiro = `/restauro-${crypto.randomUUID()}.db`;
  sqlite.capi.sqlite3_js_posix_create_file(ficheiro, bytes);
  let db;
  try {
    db = abrirFicheiro(ficheiro, senha, null);
    if (db.selectValue('PRAGMA integrity_check') !== 'ok') {
      throw new ErroApp('backup', 'O backup está danificado.');
    }
    const tabelas = db.selectValue(
      "SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name IN ('igreja', 'membros', 'eventos')");
    const versao = db.selectValue('PRAGMA user_version');
    if (tabelas !== 3 || versao < 1) throw new ErroApp('backup', 'Este ficheiro não é um backup desta app.');
    if (versao > ESQUEMA) {
      throw new ErroApp('backup', 'Este backup foi feito numa versão mais recente. Atualize a app primeiro.');
    }
    return { db, ficheiro };
  } catch (e) {
    db?.close();
    apagarTemporario(ficheiro);
    if (e.codigo === 'senha') {
      throw new ErroApp('senha', 'A palavra-passe não abre este ficheiro, ou não é um backup desta app.');
    }
    throw e;
  }
}

function apagarTemporario(ficheiro) {
  const { wasm, capi } = sqlite;
  const p = capi.sqlite3_vfs_find('unix');
  wasm.exports.sqlite3__wasm_vfs_unlink?.(p, wasm.allocCString(ficheiro));
}

function copiarPara(origem, ficheiro, senha) {
  for (const s of ['', '-journal']) pool.unlink(ficheiro + s);
  const { capi } = sqlite;
  const destino = abrirFicheiro(ficheiro, senha);
  try {
    // O ficheiro tem de nascer cifrado antes de receber a cópia.
    destino.exec('CREATE TABLE arranque(x); DROP TABLE arranque;');
    const copia = capi.sqlite3_backup_init(destino.pointer, 'main', origem.pointer, 'main');
    if (!copia) throw new ErroApp('backup', 'Não foi possível iniciar o restauro.');
    const passo = capi.sqlite3_backup_step(copia, -1);
    const fim = capi.sqlite3_backup_finish(copia);
    if (passo !== capi.SQLITE_DONE || fim !== 0) throw new ErroApp('backup', 'O restauro não terminou.');
  } finally {
    destino.close();
  }
  const nova = abrirFicheiro(ficheiro, senha);
  if (nova.selectValue('PRAGMA integrity_check') !== 'ok') {
    nova.close();
    throw new ErroApp('backup', 'A base restaurada não passou na verificação.');
  }
  return nova;
}

const exigirBase = () => { if (!base) throw new ErroApp('fechada', 'A base está fechada.'); };

function exigirSessao() {
  exigirBase();
  if (!sessao) throw new ErroApp('sessao', 'Entre com a sua palavra-passe para continuar.');
}

function exigirGestao() {
  exigirSessao();
  if (sessao.perfil !== 'admin') throw new ErroApp('permissao', 'Só o Secretário pode fazer esta alteração.');
}

const marcarAlteracao = () => local.exec(
  'UPDATE dispositivo SET alteracoes_sem_backup = 1, alteracoes_sem_drive = 1, alteracoes_por_publicar = 1 WHERE id = 1');

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const deB64 = (texto) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));

async function chaveDe(senha, sal) {
  const bruta = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: 600_000 },
    bruta, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Fecha a palavra-passe dos backups com a palavra-passe da pessoa. */
async function fecharCofre(senha) {
  if (senha.length < MINIMO_SENHA) throw new ErroApp('senha', `A palavra-passe precisa de pelo menos ${MINIMO_SENHA} caracteres.`);
  if (/^(.)\1*$/.test(senha) || '01234567890123456789'.includes(senha)) {
    throw new ErroApp('senha', 'Esta palavra-passe é fácil de adivinhar. Escolha outra.');
  }
  if (senha === senhaAtual) throw new ErroApp('senha', 'Use uma palavra-passe diferente da dos backups.');
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cofre = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveDe(senha, sal), new TextEncoder().encode(senhaAtual));
  return [b64(cofre), b64(sal), b64(iv)];
}

/** Devolve a palavra-passe dos backups, ou null se a senha estiver errada. */
async function abrirCofre({ cofre, cofre_sal: sal, cofre_iv: iv }, senha) {
  try {
    const aberto = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(iv) }, await chaveDe(senha, deB64(sal)), deB64(cofre));
    return new TextDecoder().decode(aberto);
  } catch {
    return null;
  }
}

/*
 * Os nomes e os cofres ficam também fora da base cifrada, porque é preciso
 * mostrá-los antes de ela abrir. Sem a palavra-passe da pessoa, não servem de nada.
 */
function entradasDb(modo, acao) {
  return new Promise((resolver, rejeitar) => {
    const pedido = indexedDB.open('gestao-entradas', 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore('lista');
    pedido.onerror = () => rejeitar(pedido.error);
    pedido.onsuccess = () => {
      const db = pedido.result;
      const t = db.transaction('lista', modo);
      const r = acao(t.objectStore('lista'));
      t.oncomplete = () => { db.close(); resolver(r.result); };
      t.onerror = () => { db.close(); rejeitar(t.error); };
    };
  });
}
const lerEntradas = async () => (await entradasDb('readonly', (l) => l.get('pessoas'))) ?? [];
const ORDEM = 'ORDER BY perfil, nome COLLATE NOCASE';
const guardarEntradas = () => {
  const lista = base.selectObjects(`SELECT id, nome, perfil, cofre, cofre_sal, cofre_iv FROM utilizadores
    WHERE ativo = 1 AND cofre IS NOT NULL ${ORDEM}`);
  return entradasDb('readwrite', (l) => l.put(lista, 'pessoas'));
};

async function abrirBase(mestra) {
  fechar();
  try {
    local = abrirFicheiro(LOCAL, mestra);
    const ativa = local.selectValue('SELECT base_ativa FROM dispositivo WHERE id = 1');
    if (!ativa) {
      // A criação foi interrompida antes de haver dados.
      limpar();
      throw new ErroApp('incompleta', 'A criação da base não chegou ao fim. Comece de novo.');
    }
    await migrarLocal();
    base = abrirFicheiro(ativa, mestra);
    if (await migrar(base)) marcarAlteracao();
    senhaAtual = mestra;
    await guardarEntradas();
  } catch (e) { fechar(); throw e; }
}

function travarTentativas() {
  const falta = Math.ceil((livreEm - Date.now()) / 1000);
  if (falta > 0) throw new ErroApp('espera', `Demasiadas tentativas. Espere ${falta} segundos.`);
}

function contarFalha() {
  if (++falhas >= MAX_TENTATIVAS) { falhas = 0; livreEm = Date.now() + PAUSA; }
}

const haPessoas = () => base.selectValue('SELECT count(*) FROM utilizadores') > 0;

function iniciarSessao({ id, nome, perfil }) {
  falhas = 0;
  sessao = { id, nome, perfil };
  return sessao;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const curto = (t, max) => (typeof t === 'string' ? t.slice(0, max).trim() : '') || null;

/** Não confia no que chega do Drive: aproveita só o que tem a forma certa. */
function visitaDoTablet(v) {
  const igreja = v?.tipo === 'igreja';
  const nome = igreja ? arrumar(curto(v.nome, 120)) : arrumarNome(curto(v?.nome, 120) ?? '');
  if (!/^[0-9a-f-]{36}$/.test(v?.id) || !nome || !DATA.test(v.data_visita)) return null;
  return [
    v.id, nome, /^\d{8,15}$/.test(v.telefone) ? v.telefone : null, v.data_visita,
    arrumarNome(curto(v.convidado_por, 120) ?? '') || null, curto(v.observacoes, 2000), igreja || v.autoriza_anuncio ? 1 : 0,
    igreja ? 'igreja' : 'pessoa', igreja ? arrumarNome(curto(v.representante, 120) ?? '') || null : null,
    /^[\d-]{10} [\d:]{8}$/.test(v.criado_em) ? v.criado_em : null,
  ];
}

const semAcento = (t) => t.normalize('NFC').toLocaleLowerCase('pt-PT');

const comandos = {
  estado: () => ({ existe: existe(), aberta: !!base }),

  async criar({ senha }) {
    if (existe()) throw new ErroApp('existe', 'Já existe uma base neste computador.');
    limpar();
    try {
      await criarLocal(senha);
      const sql = await lerSql('base_v1.sql');
      base = abrirFicheiro(BASES[0], senha);
      base.transaction(() => base.exec(sql));
      await migrar(base);
      ativar(BASES[0]);
      senhaAtual = senha;
    } catch (e) { limpar(); throw e; }
  },

  abrir: ({ senha }) => abrirBase(senha),

  fechar: () => fechar(),

  /** Quem pode entrar. Funciona com a base ainda fechada. */
  async pessoas() {
    const lista = base
      ? base.selectObjects(`SELECT id, nome, perfil, cofre FROM utilizadores WHERE ativo = 1 ${ORDEM}`)
      : await lerEntradas();
    return lista.map(({ id, nome, perfil, cofre }) => ({ id, nome, perfil, temSenha: !!cofre }));
  },

  async criarPrimeiraPessoa({ nome, senha }) {
    exigirBase();
    if (haPessoas()) throw new ErroApp('existe', 'Já existe um Secretário.');
    if (!nome.trim()) throw new ErroApp('nome', 'Escreva o seu nome.');
    const cofre = await fecharCofre(senha);
    const pessoa = { id: crypto.randomUUID(), nome: nome.trim(), perfil: 'admin' };
    marcarAlteracao();
    base.exec({
      sql: 'INSERT INTO utilizadores(id, nome, perfil, cofre, cofre_sal, cofre_iv) VALUES (?, ?, ?, ?, ?, ?)',
      bind: [pessoa.id, pessoa.nome, pessoa.perfil, ...cofre],
    });
    await guardarEntradas();
    return iniciarSessao(pessoa);
  },

  /** Abre a base, se estiver fechada, e começa a sessão da pessoa. */
  async entrar({ id, senha }) {
    travarTentativas();
    const registo = base
      ? base.selectObjects('SELECT * FROM utilizadores WHERE id = ? AND ativo = 1', [id])[0]
      : (await lerEntradas()).find((p) => p.id === id);
    const mestra = registo?.cofre ? await abrirCofre(registo, senha) : null;
    if (!mestra || (base && mestra !== senhaAtual)) {
      contarFalha();
      throw new ErroApp('senha', 'Palavra-passe errada.');
    }
    if (!base) await abrirBase(mestra);
    const [pessoa] = base.selectObjects('SELECT id, nome, perfil FROM utilizadores WHERE id = ? AND ativo = 1', [id]);
    if (!pessoa) { fechar(); throw new ErroApp('permissao', 'Esta pessoa já não tem acesso.'); }
    return iniciarSessao(pessoa);
  },

  bloquear() { sessao = null; },

  /** O Secretário prova quem é com a palavra-passe dos backups e cria a sua. */
  async recuperarSenha({ id, mestra, senha }) {
    travarTentativas();
    if (base) {
      if (mestra !== senhaAtual) { contarFalha(); throw new ErroApp('senha', 'A palavra-passe dos backups está errada.'); }
    } else {
      try { await abrirBase(mestra); } catch (e) {
        if (e.codigo !== 'senha') throw e;
        contarFalha();
        throw new ErroApp('senha', 'A palavra-passe dos backups está errada.');
      }
    }
    const [pessoa] = base.selectObjects(
      "SELECT id, nome, perfil FROM utilizadores WHERE id = ? AND ativo = 1 AND perfil = 'admin'", [id]);
    if (!pessoa) throw new ErroApp('permissao', 'Peça uma palavra-passe nova ao Secretário.');
    const cofre = await fecharCofre(senha);
    marcarAlteracao();
    base.exec({ sql: 'UPDATE utilizadores SET cofre = ?, cofre_sal = ?, cofre_iv = ? WHERE id = ?', bind: [...cofre, id] });
    await guardarEntradas();
    return iniciarSessao(pessoa);
  },

  async guardarPessoa({ id, nome, perfil, ativo, senha }) {
    exigirGestao();
    const limpo = nome.trim();
    if (!limpo) throw new ErroApp('nome', 'Escreva o nome da pessoa.');
    if (!PERFIS.includes(perfil)) throw new ErroApp('perfil', 'Escolha o perfil.');
    if (base.selectObjects('SELECT id, nome FROM utilizadores')
      .some((p) => p.id !== id && semAcento(p.nome) === semAcento(limpo))) {
      throw new ErroApp('nome', 'Já existe uma pessoa com este nome.');
    }
    const cofre = senha || !id ? await fecharCofre(senha ?? '') : null;
    marcarAlteracao();
    base.transaction(() => {
      if (id) {
        base.exec({
          sql: 'UPDATE utilizadores SET nome = ?, perfil = ?, ativo = ? WHERE id = ?',
          bind: [limpo, perfil, ativo ? 1 : 0, id],
        });
        if (cofre) {
          base.exec({ sql: 'UPDATE utilizadores SET cofre = ?, cofre_sal = ?, cofre_iv = ? WHERE id = ?', bind: [...cofre, id] });
        }
      } else {
        base.exec({
          sql: 'INSERT INTO utilizadores(id, nome, perfil, cofre, cofre_sal, cofre_iv) VALUES (?, ?, ?, ?, ?, ?)',
          bind: [crypto.randomUUID(), limpo, perfil, ...cofre],
        });
      }
      if (!base.selectValue("SELECT count(*) FROM utilizadores WHERE perfil = 'admin' AND ativo = 1 AND cofre IS NOT NULL")) {
        throw new ErroApp('perfil', 'Tem de haver sempre um Secretário que possa entrar.');
      }
    });
    await guardarEntradas();
    if (id === sessao.id) sessao = { id, nome: limpo, perfil };
    return sessao;
  },

  /** A chave pública do tablet. A privada nunca sai desta base. */
  async chaveRececao() {
    exigirGestao();
    const guardada = base.selectValue('SELECT publica FROM chave_rececao WHERE id = 1');
    if (guardada) return JSON.parse(guardada);
    const { publica, privada } = await criarPar();
    marcarAlteracao();
    base.exec({
      sql: 'INSERT INTO chave_rececao(id, publica, privada) VALUES (1, ?, ?)',
      bind: [JSON.stringify(publica), JSON.stringify(privada)],
    });
    return publica;
  },

  /** Junta à base um envio do tablet. O mesmo envio, ou a mesma visita, nunca entra duas vezes. */
  async receberLote({ id, ficheiro, bytes }) {
    exigirGestao();
    if (base.selectValue('SELECT count(*) FROM lotes_visitantes WHERE id = ?', [id])) return 0;
    const privada = base.selectValue('SELECT privada FROM chave_rececao WHERE id = 1');
    let lote;
    try { lote = await abrirEnvelope(JSON.parse(privada), bytes); } catch {
      throw new ErroApp('lote', 'Este envio foi feito para outra base e não abre aqui.');
    }
    const visitas = (Array.isArray(lote.visitas) ? lote.visitas : []).map(visitaDoTablet).filter(Boolean);
    marcarAlteracao();
    let novas = 0;
    base.transaction(() => {
      base.exec({
        sql: 'INSERT INTO lotes_visitantes(id, dispositivo_id, ficheiro, total) VALUES (?, ?, ?, ?)',
        bind: [id, curto(lote.dispositivo, 60) ?? 'desconhecido', `${ficheiro} (${id})`, visitas.length],
      });
      for (const v of visitas) {
        base.exec({
          sql: `INSERT OR IGNORE INTO visitantes(id, nome, telefone, data_visita, convidado_por, observacoes,
                autoriza_anuncio, tipo, representante, criado_em, lote_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, coalesce(?, datetime('now')), ?)`,
          bind: [...v, id],
        });
        novas += base.changes();
      }
    });
    return novas;
  },

  /** Diz o que está dentro de um backup, sem mexer nos dados atuais. */
  inspecionar({ bytes, senha }) {
    const { db, ficheiro } = abrirBackup(bytes, senha);
    try {
      return {
        igreja: db.selectValue('SELECT nome FROM igreja WHERE id = 1') ?? null,
        membros: db.selectValue('SELECT count(*) FROM membros'),
        visitantes: db.selectValue('SELECT count(*) FROM visitantes'),
        pessoas: db.selectValue('SELECT count(*) FROM utilizadores'),
      };
    } finally {
      db.close();
      apagarTemporario(ficheiro);
    }
  },

  consultar({ sql, valores }) {
    exigirSessao();
    base.exec('PRAGMA query_only = 1');
    try {
      return base.selectObjects(sql, valores);
    } finally {
      base.exec('PRAGMA query_only = 0');
    }
  },

  /** Executa várias instruções como um todo: ou entram todas, ou nenhuma. */
  alterar({ instrucoes }) {
    exigirGestao();
    marcarAlteracao();
    base.transaction(() => {
      for (const { sql, valores } of instrucoes) base.exec({ sql, bind: valores });
    });
  },

  situacao() {
    exigirBase();
    return {
      semBackup: !!local.selectValue('SELECT alteracoes_sem_backup FROM dispositivo WHERE id = 1'),
      semDrive: !!local.selectValue('SELECT alteracoes_sem_drive FROM dispositivo WHERE id = 1'),
      backups: local.selectObjects('SELECT ficheiro, tipo, destino, criado_em FROM registo_backups ORDER BY id DESC LIMIT 10'),
    };
  },

  exportar() {
    exigirBase();
    const ativa = local.selectValue('SELECT base_ativa FROM dispositivo WHERE id = 1');
    const bytes = pool.exportFile(ativa);
    // Prova que a cópia abre antes de a dar como boa.
    const { db, ficheiro } = abrirBackup(bytes, senhaAtual);
    db.close();
    apagarTemporario(ficheiro);
    return bytes;
  },

  /** Com outra conta do Drive, nada do que existe está lá. */
  esquecerDrive() {
    exigirGestao();
    local.exec('UPDATE dispositivo SET alteracoes_sem_drive = 1 WHERE id = 1');
  },

  registarBackup({ ficheiro, tipo, destino, completo }) {
    exigirBase();
    local.transaction(() => {
      local.exec({
        sql: 'INSERT INTO registo_backups(ficheiro, tipo, destino) VALUES (?, ?, ?)',
        bind: [ficheiro, tipo, destino],
      });
      // A pasta e o Drive contam em separado: uma cópia num lado não dispensa a outra.
      if (completo) local.exec(`UPDATE dispositivo SET ${destino === 'drive' ? 'alteracoes_sem_drive' : 'alteracoes_sem_backup'} = 0 WHERE id = 1`);
    });
  },

  /**
   * Com a base aberta: os dados do backup ficam com a palavra-passe atual.
   * Sem base: o computador passa a usar a palavra-passe do backup.
   */
  async restaurar({ bytes, senha }) {
    const primeiraVez = !base;
    if (!primeiraVez) exigirGestao();
    if (primeiraVez && existe()) throw new ErroApp('fechada', 'Abra primeiro a base deste computador.');
    const origem = abrirBackup(bytes, senha);
    try {
      if (primeiraVez) {
        limpar();
        await criarLocal(senha);
        senhaAtual = senha;
      }
      const ativa = local.selectValue('SELECT base_ativa FROM dispositivo WHERE id = 1');
      const destino = ativa === BASES[0] ? BASES[1] : BASES[0];
      const nova = copiarPara(origem.db, destino, senhaAtual);
      let migrada;
      try { migrada = await migrar(nova); } catch (e) { nova.close(); throw e; }
      base?.close();
      base = nova;
      sessao = null;
      local.exec({
        sql: `UPDATE dispositivo SET base_ativa = ?, alteracoes_sem_backup = ?,
              alteracoes_sem_drive = 1, alteracoes_por_publicar = 1 WHERE id = 1`,
        bind: [destino, migrada ? 1 : 0],
      });
      if (ativa) pool.unlink(ativa);
      // Os cofres do backup guardam a palavra-passe dele. Se for outra, deixam de servir aqui.
      if (senha !== senhaAtual) base.exec('UPDATE utilizadores SET cofre = NULL, cofre_sal = NULL, cofre_iv = NULL');
      await guardarEntradas();
    } catch (e) {
      if (primeiraVez) limpar();
      throw e;
    } finally {
      origem.db.close();
      apagarTemporario(origem.ficheiro);
    }
  },

  verificar() {
    exigirBase();
    const ativa = local.selectValue('SELECT base_ativa FROM dispositivo WHERE id = 1');
    const inicio = new TextDecoder('latin1').decode(pool.exportFile(ativa).slice(0, 15));
    return {
      cifrada: inicio !== 'SQLite format 3',
      integra: base.selectValue('PRAGMA integrity_check') === 'ok',
      relacoes: base.selectObjects('PRAGMA foreign_key_check').length === 0,
      tabelas: base.selectValue(
        "SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"),
    };
  },
};

const pronto = iniciar();
pronto.catch(() => {});
let fila = Promise.resolve();

// Um pedido de cada vez, pela ordem em que chegam.
onmessage = ({ data: { id, comando, dados } }) => {
  fila = fila.then(async () => {
    try {
      await pronto;
      const resultado = await comandos[comando](dados ?? {});
      const mover = resultado instanceof Uint8Array ? [resultado.buffer] : [];
      postMessage({ id, resultado }, mover);
    } catch (e) {
      postMessage({ id, erro: { codigo: e.codigo ?? 'interno', texto: e.message } });
    }
  });
};
