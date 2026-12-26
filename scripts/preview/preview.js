// Makes static pages of the admin usable: answers what the scripts of the theme ask the server.
// Loaded in the head, before the scripts of the page start.
(() => {
  const { dialogs, search, languages } = window.PREVIEW;
  const MISSING = '#static-preview';
  const language = document.documentElement.lang;
  const TEXTS = {
    en: ['Static preview', 'This needs a server. It is not part of the preview.'],
    es: ['Vista previa estática', 'Esto necesita un servidor. No forma parte de la vista previa.'],
    fr: ['Aperçu statique', 'Ceci nécessite un serveur et ne fait pas partie de l’aperçu.'],
    de: ['Statische Vorschau', 'Dafür ist ein Server nötig. Es gehört nicht zur Vorschau.'],
    'pt-br': ['Prévia estática', 'Isto precisa de um servidor. Não faz parte da prévia.'],
    it: ['Anteprima statica', 'Serve un server. Non fa parte dell’anteprima.'],
    ru: ['Статический просмотр', 'Для этого нужен сервер. В просмотр это не входит.'],
    ja: ['静的プレビュー', 'この操作にはサーバーが必要です。プレビューには含まれていません。'],
    'zh-hans': ['静态预览', '此操作需要服务器，预览中不包含。'],
    'zh-hant': ['靜態預覽', '此操作需要伺服器，預覽中不包含。'],
    ko: ['정적 미리보기', '이 작업에는 서버가 필요합니다. 미리보기에는 포함되지 않습니다.'],
    ar: ['معاينة ثابتة', 'يتطلب هذا خادمًا، وهو ليس جزءًا من المعاينة.'],
  };
  const [title, missing] = TEXTS[language] ?? TEXTS.en;
  // The folder of this language; the addresses in the answers start there.
  const folder = new URL('.', $src('answers.js'));

  function $src(name) {
    return [...document.scripts].find((script) => script.src.endsWith(name)).src;
  }

  let bar;
  let status;
  let timer;
  // The bar is a popover, so that it can be shown above an open dialog.
  const show = () => {
    if (bar.matches(':popover-open')) bar.hidePopover();
    bar.showPopover();
  };
  const explain = () => {
    status.textContent = missing;
    show();
    clearTimeout(timer);
    timer = setTimeout(() => (status.textContent = ''), 4000);
  };
  document.addEventListener('DOMContentLoaded', () => {
    bar = document.createElement('aside');
    bar.popover = 'manual';
    bar.className = 'preview-bar';
    bar.ariaLabel = title;
    status = document.createElement('span');
    status.role = 'status';
    bar.append(title, status);
    document.body.append(bar);
    show();
  });

  // What is not there. On the window, so that it comes before the scripts of the page.
  addEventListener(
    'click',
    (event) => {
      const link = event.target.closest?.('a[href]');
      // A dialog is stored without a page of its own.
      const isDialog = link?.matches('[data-action-dialog]') && (event.ctrlKey || event.metaKey || event.shiftKey);
      if (link?.getAttribute('href') !== MISSING && !isDialog) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      explain();
    },
    true,
  );
  addEventListener(
    'submit',
    (event) => {
      const form = event.target;
      if (form.getAttribute('method') === 'dialog') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const next = event.submitter?.getAttribute('formaction') ?? form.getAttribute('action');
      const chosen = event.submitter?.name === 'language' && event.submitter.value;
      if (chosen && languages.includes(chosen)) {
        const page = location.href.slice(folder.href.length);
        location.assign(new URL(`../${chosen}/${page}`, folder));
      } else if (next && next !== MISSING) location.assign(next);
      else explain();
    },
    true,
  );

  // Answers for the command search and for the dialogs of actions
  const absolute = (html) => {
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    for (const link of body.querySelectorAll('a[href]:not([href^="#"])')) link.href = new URL(link.getAttribute('href'), folder);
    return body;
  };
  const fetchFromServer = window.fetch;
  window.fetch = async (address, options) => {
    const [target, query] = String(address).split('?');
    if (target === '#search') {
      const term = new URLSearchParams(query).get('s').toLowerCase();
      const found = [...absolute(search).children].filter((option) => option.textContent.toLowerCase().includes(term));
      return new Response(found.map((option) => option.outerHTML).join(''));
    }
    const dialog = target.startsWith(folder.href) && dialogs[decodeURI(target.slice(folder.href.length))];
    if (dialog) return new Response(absolute(dialog).innerHTML, { headers: { 'X-Oat-Dialog': 'form' } });
    return fetchFromServer(address, options);
  };
})();
