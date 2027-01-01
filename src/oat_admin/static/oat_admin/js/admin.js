// Behaviour of the theme. Loaded with `defer` and before Oat's script, which defines its elements and starts them on
// DOMContentLoaded. There are no inline handlers, so a strict Content Security Policy works.
(() => {
  const root = document.documentElement;
  const { nonce } = document.currentScript;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const store = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage may be unavailable; nothing depends on it.
    }
  };
  // For everything that measures the page. Safari does not wait for the stylesheets before it runs this script.
  const styled = Promise.race([
    new Promise((resolve) => addEventListener('load', resolve)), // Also when one is switched off
    Promise.all(
      $$('link[rel="stylesheet"]').map((link) => link.sheet ?? new Promise((resolve) => link.addEventListener('load', resolve))),
    ),
  ]);

  const setUpThemeChoice = () => {
    const markThemeChoice = () => {
      for (const item of $$('[data-theme-choice]')) {
        if (item.dataset.themeChoice === root.dataset.theme) item.setAttribute('aria-current', 'true');
        else item.removeAttribute('aria-current');
      }
    };
    document.addEventListener('click', (event) => {
      const item = event.target.closest('[data-theme-choice]');
      if (!item) return;
      dispatchEvent(new CustomEvent('oat-admin:theme', { detail: item.dataset.themeChoice }));
      item.closest('[popover]').hidePopover();
    });
    document.addEventListener('oat-admin:themechange', markThemeChoice);
    markThemeChoice();
  };

  // Menus. Oat opens them and moves the focus from item to item.
  const setUpMenus = () => {
    const isMenu = (element) => element.matches('ot-dropdown > [popover]');
    let listening;
    // The browser may show it once before the event `toggle`, with which Oat gives it its place.
    document.addEventListener(
      'beforetoggle',
      ({ target: menu, newState }) => {
        if (!isMenu(menu)) return;
        listening?.abort();
        if (newState === 'open') menu.style.opacity = 0;
      },
      true, // These events do not bubble.
    );
    document.addEventListener(
      'toggle',
      ({ target: menu, newState }) => {
        if (!isMenu(menu) || newState !== 'open') return;
        menu.style.opacity = '';
        listening = new AbortController();
        // Pressing what cannot have the focus gives it to an element around it. In Safari these are links and buttons too.
        const leave = ({ target }) => {
          if (!menu.parentElement.contains(target) && !target.contains(menu)) menu.hidePopover();
        };
        document.addEventListener('focusin', leave, { signal: listening.signal });
      },
      true,
    );
    document.addEventListener('keydown', ({ key, target }) => {
      const menu = key === 'Tab' && target.closest('ot-dropdown > [popover]');
      if (!menu) return;
      // The browser then goes on from the button.
      menu.hidePopover();
      $(':scope > [popovertarget]', menu.parentElement).focus();
    });
  };

  // Oat's menus and tabs also take the arrow keys that belong to the browser, such as Alt with an arrow for "back".
  const keepKeysOfBrowser = () => {
    document.addEventListener(
      'keydown',
      (event) => {
        const isOats = event.target.closest('ot-dropdown > [popover], ot-tabs > [role="tablist"]');
        const isArrow = event.key.startsWith('Arrow') && (event.altKey || event.ctrlKey || event.metaKey);
        if (isOats && isArrow) event.stopPropagation();
      },
      true,
    );
  };

  const setUpNavigationFilter = (sidebar) => {
    const filter = $('#nav-filter');
    filter?.addEventListener('input', () => {
      const term = filter.value.trim().toLowerCase();
      for (const group of $$(':scope > [role="group"]', sidebar)) {
        let found = false;
        for (const item of $$('li', group)) {
          const matches = !term || item.textContent.toLowerCase().includes(term);
          item.hidden = !matches;
          found ||= matches;
        }
        group.hidden = !found;
        const details = $('details.nav-group', group);
        if (details && term && found) details.open = true;
      }
    });
  };

  // Sidebar. Oat's button sets `data-sidebar-open`, which opens the drawer on narrow screens and closes the sidebar on
  // wide ones. Only the state on wide screens is remembered.
  const setUpSidebar = () => {
    const layout = $('[data-sidebar-layout]');
    if (!layout) return;
    const narrow = matchMedia('(width <= 768px)');
    const toggle = $('#toggle-nav-sidebar');
    const drawer = $('#sidebar', layout);
    drawer.tabIndex = -1;
    const setUp = () => layout.toggleAttribute('data-sidebar-open', !narrow.matches && root.dataset.sidebar === 'closed');
    const follow = () => {
      const state = layout.hasAttribute('data-sidebar-open') === narrow.matches ? 'open' : 'closed';
      toggle?.setAttribute('aria-expanded', String(state === 'open'));
      if (narrow.matches && state === 'open') drawer.focus();
      if (narrow.matches || root.dataset.sidebar === state) return;
      root.dataset.sidebar = state;
      store('oat-admin.sidebar', state);
    };
    setUp();
    narrow.addEventListener('change', setUp);
    new MutationObserver(follow).observe(layout, { attributeFilter: ['data-sidebar-open'] });
    follow();
    // The page behind the drawer is covered. A dialog is above both.
    document.addEventListener('focusin', ({ target }) => {
      if (narrow.matches && !target.closest('#sidebar, #toggle-nav-sidebar, dialog')) layout.removeAttribute('data-sidebar-open');
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && narrow.matches && layout.hasAttribute('data-sidebar-open') && !$('dialog[open]')) {
        layout.removeAttribute('data-sidebar-open');
        toggle?.focus();
      }
    });

    const sidebar = $('#nav-sidebar');
    const current = $('[aria-current="page"]', sidebar);
    styled.then(() => {
      if (current) sidebar.scrollTop = current.offsetTop - sidebar.offsetTop - sidebar.clientHeight / 2;
    });
    setUpNavigationFilter(sidebar);
  };

  // Dialogs with `closedby="any"`, in browsers that do not know it: a click beside the dialog closes it, but not the
  // end of a selection that began inside.
  const setUpDialogs = () => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const isBeside = ({ target, clientX: x, clientY: y }) => {
      const box = target.matches?.('dialog[closedby="any"]') && target.getBoundingClientRect();
      return box && (x < box.left || x > box.right || y < box.top || y > box.bottom);
    };
    let began;
    document.addEventListener('pointerdown', (event) => (began = isBeside(event)), true);
    document.addEventListener('click', (event) => {
      if (began && isBeside(event)) event.target.close();
    });
  };

  // The results that were opened last. Without a key none are remembered.
  const recentItems = (key) => {
    const all = () => {
      try {
        return (key && JSON.parse(localStorage.getItem(key))) || [];
      } catch {
        return [];
      }
    };
    return {
      all,
      add: (item) => key && store(key, JSON.stringify([item, ...all().filter(({ link }) => link !== item.link)].slice(0, 8))),
      clear: () => store(key, '[]'),
    };
  };
  const recentGroup = (template, entries) => {
    const group = document.importNode(template.content, true);
    const option = $('a', group);
    for (const { title, description, link } of entries) {
      const item = option.cloneNode(true);
      item.setAttribute('href', link);
      $('.command-title', item).textContent = title;
      $('.command-description', item).textContent = description;
      option.before(item);
    }
    option.remove();
    return group.children;
  };
  const fetchResults = async (url, term, signal) => {
    const response = await fetch(`${url}?${new URLSearchParams({ s: term })}`, { signal });
    // Without a session the answer is the login page.
    if (!response.ok || response.redirected) throw new Error(response.statusText);
    return [...new DOMParser().parseFromString(await response.text(), 'text/html').body.children];
  };

  // Command search. The results come from the server.
  const setUpCommandSearch = () => {
    const command = $('#command');
    if (!command) return;
    const input = $('input', command);
    const list = $('[role="listbox"]', command);
    const recent = recentItems(command.dataset.history);
    let timer;
    let request;
    let isWaiting = false;
    let opensFirst = false;

    if (/Mac|iP/.test(navigator.platform)) for (const hint of $$('.command-button kbd')) hint.textContent = '⌘ K';

    // The focus stays in the field; `aria-activedescendant` tells which result Enter opens.
    const choose = (item) => {
      for (const option of $$('[role="option"]', list)) option.setAttribute('aria-selected', String(option === item));
      if (!item) return input.removeAttribute('aria-activedescendant');
      input.setAttribute('aria-activedescendant', item.id);
      item.scrollIntoView({ block: 'nearest' });
    };
    const chosen = () => $('[aria-selected="true"]', list);
    const show = (nodes, state) => {
      list.dataset.empty = list.dataset[state];
      list.replaceChildren(...nodes);
      const options = $$('[role="option"]', list);
      options.forEach((option, index) => Object.assign(option, { id: `command-result-${index}`, tabIndex: -1 }));
      choose(options[0]);
    };
    const showStart = () => {
      const entries = recent.all();
      show(entries.length ? recentGroup($('template', command), entries) : [], 'start');
    };
    const search = async (term) => {
      request = new AbortController();
      const { signal } = request;
      try {
        show(await fetchResults(command.dataset.url, term, signal), 'none');
      } catch {
        if (signal.aborted) return;
        show([], 'failed');
      }
      isWaiting = false;
      command.ariaBusy = null;
      if (opensFirst) chosen()?.click();
      opensFirst = false;
    };
    const update = () => {
      clearTimeout(timer);
      request?.abort();
      opensFirst = false;
      const term = input.value.trim();
      isWaiting = Boolean(term);
      command.ariaBusy = isWaiting ? 'true' : null;
      if (term) timer = setTimeout(search, 150, term);
      else showStart();
    };

    input.addEventListener('input', update);
    command.addEventListener('close', () => {
      input.value = '';
      update();
    });
    input.addEventListener('keydown', (event) => {
      if (event.isComposing || event.keyCode === 229) return; // Safari ends the input of Japanese before this event.
      if (event.key === 'Enter') {
        const item = chosen();
        if (isWaiting) opensFirst = true;
        else if (item?.href && (event.ctrlKey || event.metaKey)) window.open(item.href);
        else item?.click();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const options = $$('[role="option"]', list);
        const step = event.key === 'ArrowDown' ? 1 : -1;
        choose(options.at((options.indexOf(chosen()) + step) % options.length));
      } else return;
      event.preventDefault();
    });
    list.addEventListener('pointermove', ({ target }) => {
      const item = target.closest('[role="option"]');
      if (item && item !== chosen()) choose(item);
    });
    list.addEventListener('click', ({ target }) => {
      const item = target.closest('[role="option"]');
      if (!item) return;
      if (item.matches('button')) {
        recent.clear();
        return showStart();
      }
      const text = (name) => $(name, item)?.textContent ?? '';
      recent.add({ title: text('.command-title'), description: text('.command-description'), link: item.getAttribute('href') });
    });
    document.addEventListener('keydown', (event) => {
      const isShortcut = event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey;
      if (!isShortcut) return;
      event.preventDefault();
      if (!$('dialog[open]')) command.showModal();
    });
    showStart();
  };

  // Actions that ask first. The form is fetched into a dialog and checked by the server; only a valid one is sent,
  // as an ordinary form, so the browser shows whatever the action answers. Without the header the answer is not a
  // dialog (login page, no permission, a form that needs scripts) and the browser opens the address itself.
  const HEADER = 'X-Oat-Dialog';
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html').querySelector('dialog');
  const focusFirst = (dialog) =>
    ($('[aria-invalid="true"]', dialog) ?? $('form :is(input:not([type="hidden"]), select, textarea)', dialog))?.focus();

  const openActionDialog = async (event) => {
    const link = event.target.closest('a[data-action-dialog]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.button) return;
    event.preventDefault();
    if (link.ariaBusy === 'true') return;
    link.ariaBusy = 'true';
    try {
      const response = await fetch(link.href, { headers: { [HEADER]: 'form' } });
      if (!response.headers.has(HEADER)) return location.assign(link.href);
      $('#action-dialog')?.remove();
      const dialog = document.importNode(parse(await response.text()), true);
      link.closest('[popover]')?.hidePopover();
      document.body.append(dialog);
      dialog.showModal();
      focusFirst(dialog);
    } catch {
      location.assign(link.href);
    } finally {
      link.ariaBusy = null;
    }
  };

  const sendActionDialog = async (event) => {
    const form = event.target;
    // Not `form.id`, because a field may be called "id". The same goes for the filters.
    if (form !== $('#action-dialog-form')) return;
    event.preventDefault();
    const dialog = form.closest('dialog');
    if (dialog.ariaBusy === 'true') return;
    dialog.ariaBusy = 'true';
    let answer;
    try {
      // `getAttribute`, because a field may be called "action".
      answer = await fetch(form.getAttribute('action'), {
        method: 'POST',
        body: new FormData(form),
        headers: { [HEADER]: 'validate' },
      });
    } catch {
      // The ordinary form shows what is wrong.
    }
    dialog.ariaBusy = null;
    if (!dialog.open) return; // Closed in the meantime
    if (answer?.headers.get(HEADER) === 'invalid') {
      form.replaceChildren(...$('form', parse(await answer.text())).childNodes);
      return focusFirst(dialog);
    }
    HTMLFormElement.prototype.submit.call(form);
    dialog.close();
  };
  const setUpActionDialogs = () => {
    document.addEventListener('click', openActionDialog);
    document.addEventListener('submit', sendActionDialog);
  };

  const showValue = (slider) => {
    const output = $(`output[for="${CSS.escape(slider.id)}"]`);
    if (output) output.value = slider.value;
  };
  const showChosen = (dropdown) => {
    const summary = $('summary > span', dropdown);
    const chosen = $$('input:checked', dropdown).map((input) => input.parentElement.textContent.trim());
    summary.textContent = chosen.join(', ') || summary.dataset.empty;
  };
  // Filters beside a list stand in a sheet while there is no room beside it. What is printed changes nothing.
  const setUpFilterPanel = () => {
    const panel = $('.filter-panel');
    const sheet = $('#changelist-filter-sheet');
    if (!panel || !sheet) return;
    const parts = [...panel.children];
    const wide = matchMedia('(width >= 80rem)');
    const place = () => {
      const target = wide.matches ? panel : sheet;
      if (matchMedia('print').matches || parts[0].parentElement === target) return;
      if (sheet.open) sheet.close();
      target.prepend(...parts);
    };
    place();
    wide.addEventListener('change', place);
  };
  const setUpFilters = () => {
    setUpFilterPanel();
    // What filters nothing stays out of the address.
    document.addEventListener('formdata', ({ target, formData }) => {
      if (target !== $('#changelist-filter-form')) return;
      for (const field of $$('.filter-fields [name]', target)) {
        const { idle } = field.dataset;
        if (idle === undefined ? !field.value : Number(field.value) === Number(idle)) formData.delete(field.name);
      }
    });
    document.addEventListener('input', ({ target }) => {
      if (!target.matches('.filter-fields input[type="range"]')) return;
      // The two ends of a range push each other.
      const [from, to] = $$('input[type="range"]', target.closest('.filter-fields'));
      if (Number(from.value) > Number(to.value)) {
        const other = target === from ? to : from;
        other.value = target.value;
        other.dispatchEvent(new Event('input', { bubbles: true }));
      }
      showValue(target);
    });
    document.addEventListener('change', ({ target }) => {
      const dropdown = target.closest('.dropdown-checkboxes');
      if (dropdown) showChosen(dropdown);
    });
    // After going back, the browser has put the old values into the fields by then.
    addEventListener('pageshow', () => {
      for (const slider of $$('.filter-fields input[type="range"]')) {
        if (Number(slider.value) !== Number(slider.defaultValue)) showValue(slider);
      }
      $$('.dropdown-checkboxes').forEach(showChosen);
    });
  };

  // Tabs: the open one is part of the address, so a link or the way back leads to it. Other apps have tabs of their own.
  const setUpTabs = () => {
    document.addEventListener('click', (event) => {
      const tab = event.target.closest('ot-tabs > [role="tablist"] > [role="tab"]');
      if (tab) history.replaceState(history.state, '', `#${tab.getAttribute('aria-controls')}`);
    });
    const linked = () => {
      try {
        return document.getElementById(decodeURIComponent(location.hash.slice(1)));
      } catch {
        return null; // Such as "#100%"
      }
    };
    const panel = linked();
    if (panel && panel.matches('ot-tabs > [role="tabpanel"]') && !$('.errornote')) {
      // Oat's script starts later and shows the panel of the selected tab.
      for (const tab of $$(':scope > [role="tablist"] > [role="tab"]', panel.parentElement)) {
        tab.setAttribute('aria-selected', String(tab.getAttribute('aria-controls') === panel.id));
      }
    }
  };

  // Select2 tells only jQuery about a change.
  const onChange = (form, callback) => {
    form.addEventListener('input', callback);
    if (window.django?.jQuery) window.django.jQuery(form).on('change', callback);
    else form.addEventListener('change', callback);
  };

  // Forms: a warning before changes are lost. Django's scripts send change events while the page loads, so the
  // contents are compared instead. After a mistake they are not saved in any case.
  const setUpUnsavedWarning = () => {
    const guarded = $('form[data-warn-unsaved]');
    if (!guarded) return;
    const contents = () => {
      const lists = $$('.selector select, .actions select', guarded).map((select) => select.name);
      return JSON.stringify([
        [...new FormData(guarded)].filter(([name]) => !lists.includes(name)).map(([name, value]) => [name, value.name ?? value]),
        $$('.selector-chosen option', guarded).map((option) => option.value),
      ]);
    };
    let before = null;
    let isSaving = false;
    let isChanged = Boolean($('.errornote', guarded));
    guarded.addEventListener('input', (event) => {
      if (before === null && event.isTrusted) isChanged = true; // While the page still loads
    });
    addEventListener('load', () => {
      if (!isChanged) before = contents();
    });
    // The button for the actions above the form does not save it.
    guarded.addEventListener('submit', ({ submitter }) => (isSaving = submitter?.name !== 'index'));
    addEventListener('beforeunload', (event) => {
      if (!isSaving && (before === null ? isChanged : contents() !== before)) event.preventDefault();
    });
  };

  // A date and its time are two fields.
  const partsOf = (form, name) => [0, 1].map((index) => form.elements.namedItem(`${name}_${index}`)).filter(Boolean);
  const storedFile = (form, name) => {
    const box = form.elements.namedItem(name).closest('.file-upload'); // Only around the widget of the admin
    const link = box && $('p > a', box);
    return link && !form.elements.namedItem(`${name}-clear`)?.checked ? link.textContent : '';
  };

  // Fields for yes and no may be lists. Django sends their values in several forms.
  const LOGICAL = new Map([['true', true], ['True', true], ['false', false], ['False', false], ['unknown', ''], ['', '']]);
  const asLogical = (value, choices) => {
    const isLogical = choices.every((choice) => LOGICAL.has(choice)) && choices.some((choice) => LOGICAL.get(choice));
    return isLogical ? LOGICAL.get(value) : value;
  };
  const valuesOf = (inputs) => inputs.map((input) => input.value);

  // Conditions of fields. The server reads the expressions and sends lists: `['==', ['field', 'a'], ['value', 1]]`
  const valueOf = (form, name) => {
    const field = form.elements.namedItem(name);
    if (!field) return partsOf(form, name).map((part) => part.value).filter(Boolean).join(' ');
    const isGroup = field instanceof RadioNodeList;
    const inputs = isGroup ? [...field] : [field];
    if (inputs.some((input) => input.type === 'radio')) {
      return asLogical(inputs.find((input) => input.checked)?.value ?? '', valuesOf(inputs));
    }
    // A group may have only one box. Its choices are numbered.
    if (isGroup || (field.type === 'checkbox' && field.id.endsWith(`${name}_0`))) {
      return valuesOf(inputs.filter((input) => (input.type === 'checkbox' ? input.checked : input.value)));
    }
    if (field.type === 'checkbox') return field.checked;
    if (field.type === 'file') return field.value || storedFile(form, name);
    if (field.multiple) {
      const isChosen = field.closest('.selector-chosen'); // Everything in this list counts.
      return valuesOf([...(isChosen ? field.options : field.selectedOptions)]);
    }
    if (field.options) return asLogical(field.value, valuesOf([...field.options]));
    return form.elements.namedItem(`${name}-none`)?.checked ? '' : field.value; // A colour cannot be empty.
  };
  const isTrue = (value) => (Array.isArray(value) ? value.length > 0 : Boolean(value));
  const areNumbers = (a, b) => [a, b].every((value) => value !== '' && !Number.isNaN(Number(value)));
  const isEqual = (a, b) => {
    if (Array.isArray(a)) return a.includes(String(b));
    if (typeof a === 'boolean' && typeof b === 'string' && String(a) === b.toLowerCase()) return true;
    if (Array.isArray(b) || (typeof b === 'boolean' && typeof a !== 'boolean')) return isEqual(b, a);
    return String(a) === String(b) || (areNumbers(a, b) && Number(a) === Number(b));
  };
  const isLess = (a, b) => {
    if (a === '' || b === '') return false;
    return areNumbers(a, b) ? Number(a) < Number(b) : String(a) < String(b);
  };
  const COMPARISONS = {
    '==': isEqual,
    '!=': (a, b) => !isEqual(a, b),
    '<': isLess,
    '>': (a, b) => isLess(b, a),
    '<=': (a, b) => isEqual(a, b) || isLess(a, b),
    '>=': (a, b) => isEqual(a, b) || isLess(b, a),
  };
  const evaluate = ([kind, ...parts], form) => {
    if (kind === 'value') return parts[0] ?? '';
    if (kind === 'field') return valueOf(form, parts[0]);
    const holds = (part) => isTrue(evaluate(part, form));
    if (kind === '!') return !holds(parts[0]);
    if (kind === '&&') return holds(parts[0]) && holds(parts[1]);
    if (kind === '||') return holds(parts[0]) || holds(parts[1]);
    return COMPARISONS[kind](evaluate(parts[0], form), evaluate(parts[1], form));
  };
  const fieldsOf = ([kind, ...parts]) => {
    if (kind === 'field') return parts;
    return kind === 'value' ? [] : parts.flatMap(fieldsOf);
  };

  const setUpConditionalFields = () => {
    const conditional = $('form[data-conditions]');
    if (!conditional) return;
    const rules = Object.entries(JSON.parse(conditional.dataset.conditions)).flatMap(([name, condition]) => {
      // A field that is read-only for this user has no value here. Then nothing is hidden.
      const isHere = (field) => conditional.elements.namedItem(field) || partsOf(conditional, field).length;
      if (!fieldsOf(condition).every(isHere)) return [];
      const rows = $$(`.field-${CSS.escape(name)}`, conditional).filter((row) => !row.closest('.inline-group'));
      const boxes = rows.filter((row) => row.matches('.fieldBox'));
      return (boxes.length ? boxes : rows).map((row) => ({ row, condition }));
    });
    const update = () => {
      for (const { row, condition } of rules) row.hidden = !isTrue(evaluate(condition, conditional)) && !$('.error', row);
    };
    update();
    onChange(conditional, update);
    // The two lists of Django tell nobody when an entry moves.
    if (rules.length) new MutationObserver(update).observe(conditional, { childList: true, subtree: true });
  };

  // Lists of values: there is always one field, which new ones are copied from.
  const setUpValueLists = () => {
    document.addEventListener('click', (event) => {
      const button = event.target.closest('.array-add, .array-remove');
      if (!button) return;
      const array = button.closest('.array');
      const items = $$('.array-item', array);
      const fieldOf = (item) => $('input, select, textarea', item);
      if (button.matches('.array-add')) {
        const item = items.at(-1).cloneNode(true);
        fieldOf(item).removeAttribute('id');
        fieldOf(item).value = '';
        items.at(-1).after(item);
        fieldOf(item).focus();
      } else {
        const item = button.closest('.array-item');
        const next = items[items.indexOf(item) + 1] || items[items.indexOf(item) - 1];
        if (next) item.remove();
        else fieldOf(item).value = '';
        fieldOf(next || item).focus();
      }
      array.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  // A colour that is chosen takes the place of "no colour".
  const setUpColourFields = () => {
    document.addEventListener('input', ({ target }) => {
      if (target.matches('.color-field > [type="color"]')) $('[type="checkbox"]', target.parentElement).checked = false;
    });
  };

  // Text areas that grow, in browsers whose CSS cannot do it
  const setUpGrowingTextAreas = () => {
    if (CSS.supports('field-sizing', 'content')) return;
    const grow = (area) => {
      if (!area.offsetParent) return;
      area.style.height = 'auto';
      area.style.height = `${area.scrollHeight + 2}px`;
    };
    document.addEventListener('input', ({ target }) => target.matches('[data-autogrow]') && grow(target));
    addEventListener('load', () => $$('[data-autogrow]').forEach(grow));
  };

  const setUpRowSections = () => {
    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-row-sections]');
      if (!button) return;
      const sections = document.getElementById(button.dataset.rowSections);
      sections.hidden = !sections.hidden;
      button.setAttribute('aria-expanded', String(!sections.hidden));
    });
  };

  const setUpStackedInlines = () => {
    document.addEventListener('click', (event) => {
      const button = event.target.closest('.inline-related > h3 > .fold');
      if (!button) return;
      const fields = $(':scope > .inline-fields', button.closest('.inline-related'));
      fields.hidden = !fields.hidden;
      button.setAttribute('aria-expanded', String(!fields.hidden));
    });
  };

  // Order of rows, in lists and inlines: drag the handle, or use the arrow keys on it. The form saves the numbers.
  const setUpRowOrder = (ordered) => {
    const rowOf = (element) => element.closest('tr, .inline-related');
    const rows = () => $$('.drag-handle', ordered).map(rowOf);
    const numberOf = (row) => $(`[name$="-${CSS.escape(ordered.dataset.orderingField)}"]`, row);
    const isDescending = ordered.dataset.direction === 'desc';
    // A row, its errors and its sections stay together. The row that moves is never taken out of the page, because it
    // would lose the focus and the pointer: its neighbours change sides instead.
    const unit = (row) =>
      [row.previousElementSibling, row, row.nextElementSibling].filter(
        (part, index) => part && part.matches(['.row-errors, .row-form-errors', '*', '.row-sections'][index]),
      );
    const neighbour = (row, step) => {
      let next = row[step];
      while (next && !$('.drag-handle', next)) next = next[step];
      return next;
    };
    // Rows that this user may not change have no handle, and keep their place between the others.
    const between = (upper, lower) => {
      const found = [];
      for (let next = unit(upper).at(-1).nextElementSibling; next !== unit(lower)[0]; next = next.nextElementSibling) found.push(next);
      return found;
    };
    const up = (row) => {
      const above = neighbour(row, 'previousElementSibling');
      if (above) unit(row).at(-1).after(...between(above, row), ...unit(above));
      return above;
    };
    const down = (row) => {
      const below = neighbour(row, 'nextElementSibling');
      if (below) unit(row)[0].before(...unit(below), ...between(row, below));
      return below;
    };
    const renumber = () => {
      const inputs = rows().map(numberOf);
      const numbers = inputs.map((input) => Number(input.value) || 0).sort((a, b) => a - b);
      numbers.forEach((number, index) => {
        if (index && number <= numbers[index - 1]) numbers[index] = numbers[index - 1] + 1;
      });
      if (isDescending) numbers.reverse();
      inputs.forEach((input, index) => {
        if (Number(input.value) === numbers[index] && input.value) return;
        input.value = numbers[index];
        input.dispatchEvent(new Event('change', { bubbles: true })); // For the questions about unsaved changes
      });
    };

    // After a mistake the rows come back in their old order, but with the new numbers.
    const sort = () => {
      const number = (row) => (Number(numberOf(row).value) || 0) * (isDescending ? -1 : 1);
      const sorted = rows().sort((a, b) => number(a) - number(b)).map(unit);
      const places = rows().map((row) => {
        const place = document.createComment('');
        unit(row)[0].before(place);
        return place;
      });
      places.forEach((place, index) => place.replaceWith(...sorted[index]));
    };
    if ($('.errornote')) sort();
    // The browser may give the fields their numbers back when the user returns to the page.
    addEventListener('pageshow', () => {
      if (rows().map(numberOf).some(({ value, defaultValue }) => value !== defaultValue)) sort();
    });

    ordered.addEventListener('keydown', (event) => {
      if (!event.target.matches('.drag-handle') || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      if ((event.key === 'ArrowUp' ? up : down)(rowOf(event.target))) renumber();
    });
    ordered.addEventListener('pointerdown', (event) => {
      const handle = event.target.closest('.drag-handle');
      if (!handle || event.button) return;
      const row = rowOf(handle);
      const middle = (other) => other.getBoundingClientRect().top + other.offsetHeight / 2;
      const move = ({ clientY }) => {
        for (let other; (other = neighbour(row, 'previousElementSibling')) && clientY < middle(other); ) up(row);
        for (let other; (other = neighbour(row, 'nextElementSibling')) && clientY > middle(other); ) down(row);
      };
      const stop = () => {
        document.removeEventListener('pointermove', move);
        row.classList.remove('dragging');
        renumber();
      };
      row.classList.add('dragging');
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', stop, { once: true });
      document.addEventListener('pointercancel', stop, { once: true });
    });
  };

  // Django's guide puts another choice of the colour scheme into the block `branding` of the login page.
  for (const extra of $$('#branding:has(+ .header-tools) .theme-menu')) extra.remove();

  // What Django's scripts build. Select2 does not take over the name of its field.
  const nameOf = (select) => select.ariaLabel ?? select.labels[0]?.textContent.trim();
  const makeAccessible = () => {
    for (const select of $$('select.admin-autocomplete')) {
      const name = nameOf(select);
      const box = select.nextElementSibling;
      if (!name || !box?.matches('.select2')) continue;
      for (const part of $$('[role="combobox"], [role="textbox"], .select2-search__field', box)) {
        part.removeAttribute('aria-labelledby');
        part.ariaLabel = name;
      }
    }
    for (const hint of $$('.help-tooltip[aria-label]')) hint.role = 'img';
    // A table that scrolls can be reached with the keyboard, also when nothing in it takes the focus.
    for (const box of $$('.table')) {
      if (box.scrollWidth > box.clientWidth && !$('a, button, input, select, textarea', box)) box.tabIndex = 0;
    }
  };
  const keepAccessible = () => {
    addEventListener('load', makeAccessible); // The dual lists are built on `load`,
    document.addEventListener('DOMContentLoaded', () => {
      const { jQuery } = window.django ?? {};
      jQuery?.(makeAccessible); // Select2 when jQuery is ready, and its search field when it opens.
      jQuery?.(document).on('select2:open', ({ target }) => {
        const search = $('.select2-container--open .select2-search--dropdown .select2-search__field');
        if (search) search.ariaLabel = nameOf(target);
      });
    });
    document.addEventListener('formset:added', () => setTimeout(makeAccessible));
  };

  // Charts. Chart.js is large, so only a page with a chart loads it. The answer is false if it does not arrive.
  const load = (src) =>
    new Promise((resolve) => {
      const script = Object.assign(document.createElement('script'), { nonce, src });
      for (const type of ['load', 'error']) script.addEventListener(type, () => resolve(type === 'load'));
      document.head.append(script);
    });
  // A canvas knows no variables, so every colour in the options becomes what it is on the page at this moment.
  const inColours = (value, probe) => {
    if (Array.isArray(value)) return value.map((part) => inColours(part, probe));
    if (isPlain(value)) {
      return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, inColours(part, probe)]));
    }
    if (typeof value !== 'string' || !/^(?:var|color-mix|light-dark)\(/.test(value)) return value;
    probe.style.color = value;
    return getComputedStyle(probe).color;
  };
  // Own options win, one by one. The others keep what the theme sets.
  const isPlain = (value) => Boolean(value) && Object.getPrototypeOf(value) === Object.prototype;
  const merge = (ours, own) => {
    if (own === undefined) return ours;
    if (!isPlain(ours) || !isPlain(own)) return own;
    const names = Object.keys({ ...ours, ...own });
    return Object.fromEntries(names.map((name) => [name, name in own ? merge(ours[name], own[name]) : ours[name]]));
  };
  // A line through the points that the tooltip describes
  const crosshair = {
    id: 'crosshair',
    beforeDatasetsDraw({ ctx, chartArea: { top, bottom }, options, tooltip }) {
      const [point] = tooltip?.getActiveElements() ?? [];
      if (!point) return;
      ctx.strokeStyle = options.plugins.tooltip.borderColor;
      ctx.beginPath();
      ctx.moveTo(point.element.x, top);
      ctx.lineTo(point.element.x, bottom);
      ctx.stroke();
    },
  };
  // A line needs two values. One without neighbours is a point.
  const radiusOf = ({ chart, datasetIndex, dataIndex }) => {
    const { controller, vScale } = chart.getDatasetMeta(datasetIndex);
    const isMissing = (index) => !Number.isFinite(controller.getParsed(index)?.[vScale.axis]);
    return isMissing(dataIndex - 1) && isMissing(dataIndex + 1) ? 3 : 0;
  };
  const colorOf = ({ dataset }) => dataset.borderColor;
  const ELEMENTS = {
    line: { borderWidth: 2, borderJoinStyle: 'round' },
    point: { radius: radiusOf, hoverRadius: 4, hoverBackgroundColor: colorOf, hoverBorderColor: colorOf },
  };
  // What the tooltip shows: every value at the place of the nearest one. Series of points may have different places.
  const findPlace = (chart, event, options, isFinal) => {
    const [nearest] = Chart.Interaction.modes.nearest(chart, event, options, isFinal);
    if (!nearest) return [];
    const placeOf = ({ controller, iScale }, index) => controller.getParsed(index)?.[iScale.axis];
    const hasValue = ({ controller, vScale }, index) => Number.isFinite(controller.getParsed(index)?.[vScale.axis]);
    const place = placeOf(chart.getDatasetMeta(nearest.datasetIndex), nearest.index);
    return chart.getSortedVisibleDatasetMetas().flatMap((meta) =>
      meta.data.flatMap((element, index) =>
        placeOf(meta, index) === place && hasValue(meta, index) ? [{ element, datasetIndex: meta.index, index }] : [],
      ),
    );
  };
  const withLook = (dataset, index, type) => {
    const { backgroundColor, borderColor, fill } = dataset;
    const color = borderColor ?? backgroundColor ?? (index < 8 ? `var(--chart-${index + 1})` : 'var(--muted-foreground)');
    const isLine = (dataset.type ?? type) === 'line';
    const surface = backgroundColor ?? (isLine && fill ? `color-mix(in srgb, ${color} 10%, transparent)` : color);
    return {
      hoverBackgroundColor: surface,
      ...dataset,
      borderColor: color,
      backgroundColor: surface,
    };
  };
  const configOf = (canvas) => {
    const { type } = canvas.dataset;
    const { labels, datasets } = JSON.parse(canvas.dataset.chart);
    const options = JSON.parse(canvas.dataset.options);
    const setting = (name) => datasets.find((dataset) => name in dataset)?.[name];
    const isSideways = options.indexAxis === 'y';
    const [across, up] = isSideways ? ['y', 'x'] : ['x', 'y'];
    const axisOf = (dataset) => dataset[`${up}AxisID`] ?? up;
    const unitOf = (name) => datasets.find((dataset) => dataset.suffixYAxis && axisOf(dataset) === name)?.suffixYAxis;
    const inUnits = (name) => ({
      ticks: {
        callback(value, ...rest) {
          if (this.type === 'category') return this.getLabelForValue(value);
          const text = Chart.Ticks.formatters.numeric.call(this, value, ...rest);
          return unitOf(name) ? `${text} ${unitOf(name)}` : text;
        },
      },
    });
    const text = { color: 'var(--foreground)' };
    const line = { color: 'var(--border)' };
    const rtl = root.dir === 'rtl';
    const places = { grid: { display: false }, border: line };
    const values = {
      grid: line,
      border: { display: false },
      ticks: { maxTicksLimit: 6, ...inUnits(up).ticks },
    };
    const axis = (name, ...parts) => [...parts, options.scales?.[name]].reduce(merge, { display: true, ticks: { padding: 8 } });
    const main = {
      x: axis('x', isSideways ? values : places, {
        display: setting('displayXAxis'),
        ticks: { maxTicksLimit: setting('maxTicksXLimit') },
      }),
      y: axis('y', isSideways ? places : values, { display: setting('displayYAxis') }),
    };
    const hasOwn = (dataset) => axisOf(dataset) !== up;
    if (datasets.length && datasets.every(hasOwn) && !options.scales?.[up]) delete main[up];
    const others = datasets
      .map(axisOf)
      .filter((name) => name !== up && unitOf(name))
      .map((name) => [name, merge({ axis: up, ...inUnits(name) }, options.scales?.[name])]);
    return {
      type,
      plugins: type === 'line' && !isSideways ? [crosshair] : [],
      data: {
        labels,
        datasets: datasets.map((dataset, index) => withLook(dataset, index, type)),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        ...options,
        interaction: merge({ mode: 'place', axis: across, intersect: false }, options.interaction),
        datasets: merge({ bar: { maxBarThickness: 24 } }, options.datasets),
        elements: merge(ELEMENTS, options.elements),
        plugins: merge(
          {
            legend: {
              display: datasets.length > 1,
              position: 'bottom',
              rtl,
              labels: { usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 8, boxHeight: 8 },
            },
            tooltip: {
              enabled: canvas.dataset.tooltip !== 'false',
              rtl,
              usePointStyle: true,
              boxPadding: 4,
              padding: 8,
              backgroundColor: matchMedia('(forced-colors: active)').matches ? 'Canvas' : 'var(--card)',
              borderColor: line.color,
              borderWidth: 1,
              titleColor: text.color,
              bodyColor: text.color,
              footerColor: text.color,
            },
          },
          options.plugins,
        ),
        // A series without the name of an axis belongs to the first one.
        scales: { ...main, ...options.scales, ...main, ...Object.fromEntries(others) },
      },
    };
  };
  const drawChart = (canvas) => {
    const probe = canvas.parentElement.appendChild(document.createElement('span'));
    probe.style.transition = 'none'; // Otherwise the colour is still the one before.
    Object.assign(Chart.defaults, inColours({ color: 'var(--muted-foreground)', borderColor: 'var(--border)' }, probe));
    const { data, options, ...config } = configOf(canvas);
    config.options = inColours(options, probe);
    // In a contrast theme every text has the same colour. The series keep theirs.
    probe.style.forcedColorAdjust = 'none';
    config.data = inColours(data, probe);
    probe.remove();
    canvas.chart = new Chart(canvas, config);
    canvas.dataset.drawn = 'true';
  };
  const drawCharts = async () => {
    const charts = $$('canvas[data-chart]');
    if (!charts.length) return;
    if (!(await load(charts[0].dataset.script))) return;
    Object.assign(Chart.defaults, { animation: false, locale: root.lang });
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.Interaction.modes.place = findPlace;
    const draw = () => {
      for (const canvas of charts) {
        try {
          Chart.getChart(canvas)?.destroy();
          drawChart(canvas);
        } catch (error) {
          console.error(error); // The options of a project. The other charts do not depend on them.
        }
      }
    };
    draw();
    document.addEventListener('oat-admin:themechange', draw);
  };

  // The buttons of a form cover a field below them. Safari leaves it there if it is in the window at all.
  const keepFocusInSight = () => {
    const footer = $('.form-footer');
    const measure = () => {
      const height = getComputedStyle(footer).position === 'sticky' ? footer.offsetHeight : 0;
      root.style.setProperty('--form-footer', `${height}px`);
    };
    if (footer) new ResizeObserver(measure).observe(footer);
    document.addEventListener('keyup', ({ key }) => {
      const active = document.activeElement;
      if (key === 'Tab' && active.closest('#content form')) active.scrollIntoView({ block: 'nearest' });
    });
  };

  // Django's script opens calendars and clocks beside their field, even if the window ends there.
  const keepCalendarsInSight = () => {
    const gap = 8;
    const opened = new ResizeObserver((entries) => {
      for (const { target } of entries) {
        target.style.translate = '';
        scrollTo({ left: 0 }); // The browser has moved the page to the day with the focus.
        const { left, right } = target.getBoundingClientRect();
        const move = Math.max(Math.min(root.clientWidth - gap - right, 0), gap - left);
        if (right > left && move) target.style.translate = `${move}px`;
      }
    });
    new MutationObserver((changes) => {
      const added = changes.flatMap(({ addedNodes }) => [...addedNodes]);
      for (const node of added) if (node.matches?.('.calendarbox, .clockbox')) opened.observe(node);
    }).observe(document.body, { childList: true });
  };

  // Sizes from Python. A `style` attribute would need a weaker policy.
  const setSizes = () => {
    for (const element of $$('[data-max-height]')) element.style.maxHeight = `${Number(element.dataset.maxHeight)}px`;
    for (const element of $$('[data-width]')) element.style.width = `${Number(element.dataset.width)}px`;
    for (const element of $$('[data-height]')) element.style.height = `${Number(element.dataset.height)}px`;
  };

  setUpThemeChoice();
  setUpMenus();
  keepKeysOfBrowser();
  setUpSidebar();
  setUpDialogs();
  setUpCommandSearch();
  setUpActionDialogs();
  setUpFilters();
  setUpTabs();
  setUpUnsavedWarning();
  setUpConditionalFields();
  setUpValueLists();
  setUpColourFields();
  setUpGrowingTextAreas();
  setUpRowSections();
  setUpStackedInlines();
  $$('[data-ordering-field]').forEach(setUpRowOrder);
  keepAccessible();
  keepFocusInSight();
  keepCalendarsInSight();
  document.addEventListener('DOMContentLoaded', () => {
    setSizes();
    styled.then(() => {
      drawCharts();
      // Transitions start with the first change by the user, not while the page is set up.
      requestAnimationFrame(() => requestAnimationFrame(() => root.toggleAttribute('data-ready', true)));
    });
  });
})();
