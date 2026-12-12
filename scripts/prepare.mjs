import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const sources = await Promise.all(['index.html', 'estudos.html'].map(async file =>
  (await readFile(file, 'utf8')).replaceAll('\r\n', '\n')));
const [entry, studies] = sources;
const assets = new Map();
const sourceImage = /data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]{1000,})/g;

function splitImages(source) {
  return source.replace(sourceImage, (_, type, encoded) => {
    const bytes = Buffer.from(encoded, 'base64');
    const name = createHash('sha256').update(bytes).digest('hex').slice(0, 24) + '.' + type;
    assets.set(name, bytes);
    return '/ciclo-assets/' + name;
  });
}

function required(source, needle, replacement) {
  if (!(typeof needle === 'string' ? source.includes(needle) : needle.test(source))) {
    throw new Error(`Template incompatível: ${String(needle).slice(0, 110)}`);
  }
  return source.replace(needle, replacement);
}

const nonce = source => source.replace(/<script(?=[\s>])/g, '<script nonce="@@NONCE@@"');
const entryBody = splitImages(entry);
let study = splitImages(studies);
const brand = entryBody.match(/const BRAND_IMAGES=\{"blue":"([^"]+)"/)?.[1];
if (!brand) throw new Error('Logotipo da entrada não encontrado.');
const symbols = study.match(/const V443_SYMBOL_IMAGES = (\{[^\n]+\});/)?.[1];
const blueFavicon = symbols && JSON.parse(symbols).blue?.light;
if (!blueFavicon?.startsWith('/ciclo-assets/')) throw new Error('Símbolo azul dos estudos não encontrado.');

const entryHead = entryBody.slice(0, entryBody.indexOf('</head>')) +
  `<link rel="icon" type="image/png" href="${blueFavicon}"><style>.public-footer{color:#546779}</style>`;
const entryScript = entryBody.match(/<script>\s*let mode=[\s\S]*?<\/script>/)?.[0];
if (!entryScript) throw new Error('Renderização da entrada não encontrada.');

const baseLogin = entryScript
  .replace(/^<script>\s*/, '')
  .replace(/async function localSubmit\(e\)[^\n]*\n/, '')
  .replace(/function render\(\)[\s\S]*$/, '')
  .replace('onclick="togglePass(\'\${id}\',this)"', 'data-password="\${id}"')
  .replace(' oninput="resetConfirmError()"', '')
  .replace(' onsubmit="localSubmit(event)"', '')
  .replace("onclick=\"notify('Não há recuperação por e-mail na versão local. Guarde sua senha e exporte backups.')\"", 'data-auth-view="recover"')
  .replace('onclick="setPage(\'\${register?\'login\':\'register\'}\')"', 'data-auth-view="\${register?\'login\':\'register\'}"')
  .replace(/\$\{register&&window\.CicloLocal\.hasLegacy\(\)\?'[^'\n]*':''\}/, '')
  .replace("Crie seu perfil neste navegador e comece a estudar.", "Confirme seu e-mail e aguarde a aprovação do acesso.")
  .replace("Mínimo de 10 caracteres", "Mínimo de 12 caracteres")
  .replace(/(register\?|novamente',)10/g, (_, prefix) => prefix + '12')
  .replace(/<div class="local-privacy">[^<]*<\/div>/g, '');

const loginScript = await readFile('client/login.js', 'utf8');
const loginCss = await readFile('client/login.css', 'utf8');
const accountScript = await readFile('client/account.js', 'utf8');
const adminScript = await readFile('client/admin.js', 'utf8');
const shared = await readFile('client/request.js', 'utf8');
const accountCss = await readFile('client/account.css', 'utf8');
const syncCss = await readFile('client/study.css', 'utf8');
const footer = '<footer class="public-footer">© 2026 Ciclo de Estudos · Planeje, estude, evolua.</footer>';
const login = nonce(`${entryHead}<style>${loginCss}</style></head><body><main id="app" class="stageBody"></main>${footer}
<script>${shared}\n${baseLogin}\n${loginScript}</script></body></html>`);

function portal(script, content, rootClass = '') {
  return nonce(`${entryHead}<style>${accountCss}</style></head><body>
    <main class="cloud-portal ${rootClass}">
    <header class="cloud-header"><a href="/estudos"><img src="${brand}" alt="Ciclo de Estudos"></a>
    <button class="inlinebtn" id="cloudLogout" type="button">Sair</button></header>
    ${content}<p id="cloudFeedback" aria-live="polite"></p></main>${footer}
    <script>const model = @@MODEL@@;\n${shared}\n${script}</script></body></html>`);
}

const account = portal(accountScript, '<section class="cloud-card" aria-labelledby="statusHeading"><h1 id="statusHeading">Seu acesso</h1><p id="statusCopy"></p></section>');

study = required(study, /<script id="ciclo-local-auth">[\s\S]*?<\/script>/,
  '<script src="/api/bootstrap.js"></script><script>if (!window.CicloStorage) { document.documentElement.style.display = "none"; location.replace("/acesso"); }</script>');
study = study.replace(/\blocalStorage\b/g, 'window.CicloStorage');
study = required(study, 'onclick="location.reload()"', 'data-cloud-reload');
study = required(study, 'onclick="event.stopPropagation()"', 'data-cloud-external');
study = required(study, 'Altere a senha de acesso ao seu perfil neste navegador.', 'Altere a senha de acesso à sua conta.');
study = required(study, 'Alterações salvas neste dispositivo.', 'Alterações recebidas. Confira a confirmação de sincronização.');
study = required(study, '<div class="v451-security-row"><div><strong>Privacidade local</strong>',
  '<div class="v451-security-row"><div><strong>Privacidade dos estudos</strong>');
study = required(study, 'Os registros ficam separados por perfil, mas não são criptografados. Não há recuperação por e-mail. Exporte backups regularmente.',
  'Seus estudos são sincronizados entre dispositivos autorizados. Exporte um backup JSON para guardar uma cópia.');
study = required(study, '<strong>Acesso local</strong>', '<strong>Acesso privado</strong>');
study = required(study, '<strong>Conta local ativa</strong>', '<strong>Conta aprovada</strong>');
study = required(study, '<small>Validade</small><strong>Não se aplica</strong>', '<small>Sessão</small><strong>Ativa</strong>');
study = required(study, 'Dados salvos neste dispositivo', 'Sincronização automática');
study = required(study, 'O e-mail identifica seu cadastro neste navegador. Não há verificação nem envio de mensagens.',
  'Seu e-mail confirmado identifica sua conta.');
study = required(study, 'Os dados ainda não são sincronizados entre computadores. Faça backup antes de limpar o navegador.',
  'Seus estudos são sincronizados entre os dispositivos em que você entra. Exporte um backup para guardar uma cópia.');
study = required(study, 'Retornar à tela de login. Seus registros locais são preservados.',
  'Retornar à tela de login. Seus registros sincronizados são preservados.');
study = required(study, 'As informações ficam neste navegador. Antes de reiniciar um ciclo ou apagar registros, exporte uma cópia de segurança.',
  'Os dados são sincronizados com sua conta. Antes de reiniciar um ciclo ou apagar registros, exporte uma cópia de segurança.');
study = required(study, 'As alterações aparecem imediatamente e ficam salvas neste navegador.',
  'As alterações aparecem imediatamente e são sincronizadas com sua conta.');
study = required(study, 'Suas alterações são salvas automaticamente neste navegador', 'Suas alterações são sincronizadas automaticamente');
study = required(study, 'Os eventos são salvos automaticamente neste navegador', 'Os eventos são sincronizados automaticamente');
study = study.replaceAll('Perfil local', 'Perfil de estudos');
study = study.replace('Importar este backup substituirá os dados atuais do Ciclo de Estudos pelos dados contidos no arquivo selecionado.',
  'Ao confirmar, você associa o arquivo à conta atual e substitui os dados de estudos na nuvem. Use somente um backup da sua própria conta.');
study = required(study, 'const parsed = JSON.parse(await file.text());',
  "if (file.size > 3800000) throw new Error('Arquivo de backup inválido.');\n          const parsed = JSON.parse(await file.text());");
study = required(study, 'const exportedContent = JSON.stringify(state, null, 2);',
  'const exportedContent = JSON.stringify(window.CicloLocal.portableBackup(state), null, 2);');
study = required(study, "          undoSnapshot = null; redoSnapshot = null; undoLabel = ''; redoLabel = '';\n          if (previousLock)",
  "          window.CicloLocal.restorePreferences(parsed.cicloCloudPreferences);\n          undoSnapshot = null; redoSnapshot = null; undoLabel = ''; redoLabel = '';\n          if (previousLock)");
study = required(study, '</head>', `<style>${syncCss}\n${await readFile('client/admin.css', 'utf8')}</style></head>`);
study = nonce(study);

await Promise.all([mkdir('.generated', { recursive: true }), mkdir('public/ciclo-assets', { recursive: true })]);
await Promise.all([
  writeFile('.generated/login.html', login),
  writeFile('.generated/study.html', study),
  writeFile('.generated/account.html', account),
  writeFile('.generated/study-bootstrap.js', [shared, adminScript, await readFile('client/study.js', 'utf8')].join('\n')),
  ...[...assets].map(([name, bytes]) => writeFile('public/ciclo-assets/' + name, bytes)),
]);
console.log(`Interface pronta. ${assets.size} imagens reaproveitadas, documento de estudos com ${Buffer.byteLength(study)} bytes.`);
