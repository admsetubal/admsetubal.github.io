/* Guarda os ficheiros da app para ela abrir sem internet. Não toca nos dados. */
const VERSAO = '1ffcaedec11b';
const FICHEIROS = [
  "./",
  "css/estilo.css",
  "fontes/atkinson-400.woff2",
  "fontes/atkinson-700.woff2",
  "icones/icone-192.png",
  "icones/icone-512.png",
  "icones/logo.png",
  "index.html",
  "js/app.js",
  "js/config_google.js",
  "js/dados/armario.js",
  "js/dados/base.js",
  "js/dados/google_drive.js",
  "js/dados/pasta_backup.js",
  "js/dados/rececao.js",
  "js/dados/repositorio_igreja.js",
  "js/dados/repositorio_inicio.js",
  "js/dados/repositorio_listas.js",
  "js/dados/repositorio_membros.js",
  "js/dados/repositorio_opcoes.js",
  "js/dados/repositorio_visitantes.js",
  "js/dados/trabalhador.js",
  "js/modulos/acesso.js",
  "js/modulos/anuncio.js",
  "js/modulos/anuncio_config.js",
  "js/modulos/backup.js",
  "js/modulos/backup_servico.js",
  "js/modulos/cadastro.js",
  "js/modulos/configuracoes.js",
  "js/modulos/copias_drive.js",
  "js/modulos/entrada.js",
  "js/modulos/ficha_visitante.js",
  "js/modulos/inicio.js",
  "js/modulos/listas.js",
  "js/modulos/membros.js",
  "js/modulos/pessoas.js",
  "js/modulos/receber.js",
  "js/modulos/rececao.js",
  "js/modulos/resumo_backup.js",
  "js/modulos/tablet_config.js",
  "js/modulos/visitantes.js",
  "js/nucleo/datas.js",
  "js/nucleo/dom.js",
  "js/nucleo/envelope.js",
  "js/nucleo/foto.js",
  "js/nucleo/rascunho.js",
  "js/nucleo/sessao.js",
  "js/nucleo/telefones.js",
  "js/nucleo/texto.js",
  "lib/sqlite3mc/sqlite3.js",
  "lib/sqlite3mc/sqlite3.wasm",
  "manifest.webmanifest",
  "privacidade.html",
  "sql/base_v1.sql",
  "sql/base_v2.sql",
  "sql/base_v3.sql",
  "sql/base_v4.sql",
  "sql/base_v5.sql",
  "sql/base_v6.sql",
  "sql/base_v7.sql",
  "sql/local_v1.sql",
  "sql/local_v2.sql"
];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(`app-${VERSAO}`).then((c) => c.addAll(
    FICHEIROS.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    for (const nome of await caches.keys()) {
      if (nome.startsWith('app-') && nome !== `app-${VERSAO}`) await caches.delete(nome);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (ev) => { if (ev.data === 'ativar') self.skipWaiting(); });

self.addEventListener('fetch', (ev) => {
  if (ev.request.method !== 'GET' || new URL(ev.request.url).origin !== location.origin) return;
  ev.respondWith((async () => {
    const guardados = await caches.open(`app-${VERSAO}`);
    const resposta = await guardados.match(ev.request, { ignoreSearch: true });
    return resposta ?? fetch(ev.request);
  })());
});
