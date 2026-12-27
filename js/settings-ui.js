/**
 * Settings screen: адрес аддона Home Assistant, MQTT и часы. Persisted to localStorage; app.js calls
 * getEffectiveConfig() at startup (and again after a save) to merge stored overrides onto
 * the hardcoded defaults, so an empty field just falls back rather than blanking a setting.
 *
 * Плейлисты на телевизоре больше не правятся: они настраиваются в аддоне (ha-addon/epg_builder),
 * телевизор получает их при регистрации (js/addon-client.js) и только выбирает. Поля MQTT можно
 * оставить пустыми — тогда адрес брокера и логин берутся из ответа аддона.
 *
 * Язык интерфейса — переключатель вверху (js/i18n.js); после смены app.js перезапускает приложение.
 *
 * Внизу — справка «что это за телевизор»: его tv_id и топики MQTT (app.js передаёт getInfo в init).
 *
 * Fields are plain <input> elements. Up/Down only highlight a field; OK puts real DOM focus
 * into it, which is what brings up Samsung's system keyboard (confirmed on the TV: focusing
 * an input opens it). OK / RETURN / IME "Done" while editing just blur the field again —
 * see isEditing()/stopEditing() and their routing in app.js.
 */
const SettingsUI = (() => {
    const STORAGE_KEY = 'tizeniptv.settings.v1';

    // Подписи — на языке интерфейса, поэтому список собирается при каждом открытии (build)
    function fields() {
        return [
            // Переключатели ◄► — без экранной клавиатуры
            { key: 'language', label: I18n.t('settings.language'), type: 'choice', section: I18n.t('settings.sectionLanguage'), options: languageOptions() },
            { key: 'addonUrl', label: I18n.t('settings.addonUrl'), section: I18n.t('settings.sectionPlaylists') },
            { key: 'menuStart', label: I18n.t('settings.menuStart'), type: 'choice', section: I18n.t('settings.sectionMenu'), options: [
                { value: 'channel', label: I18n.t('settings.startChannel') }, { value: 'menu', label: I18n.t('settings.startMenu') }
            ] },
            { key: 'menuBackground', label: I18n.t('settings.menuBackground'), type: 'choice', options: backgroundOptions(), preview: previewBackground },
            { key: 'menuEffect', label: I18n.t('settings.menuEffect'), type: 'choice', options: [
                { value: 'slide', label: I18n.t('settings.effectSlide') }, { value: 'cover', label: I18n.t('settings.effectCover') },
                { value: 'off', label: I18n.t('settings.effectOff') }
            ] },
            { key: 'menuResume', label: I18n.t('settings.menuResume'), type: 'choice', options: [
                { value: 'on', label: I18n.t('settings.show') }, { value: 'off', label: I18n.t('settings.hide') }
            ] },
            { key: 'menuCatalog', label: I18n.t('settings.menuCatalog'), type: 'choice', options: [
                { value: 'on', label: I18n.t('settings.show') }, { value: 'off', label: I18n.t('settings.hide') }
            ] },
            { key: 'catalogLanguage', label: I18n.t('settings.catalogLanguage'), type: 'choice', list: true, options: catalogLanguageOptions() }
        ].concat(iconFields(), [
            { key: 'mqttHost', label: I18n.t('settings.mqttHost'), section: 'Home Assistant (MQTT)' },
            { key: 'mqttPort', label: 'MQTT port (WebSocket)' },
            { key: 'mqttUsername', label: 'MQTT username' },
            { key: 'mqttPassword', label: 'MQTT password' },
            { key: 'clockPosition', label: I18n.t('settings.clockPosition'), type: 'choice', section: I18n.t('settings.sectionClock'), options: [
                { value: 'right', label: I18n.t('settings.clockRight') }, { value: 'left', label: I18n.t('settings.clockLeft') },
                { value: 'off', label: I18n.t('settings.clockOff') }
            ] },
            { key: 'timeOffset', label: I18n.t('settings.timeOffset'), type: 'choice', options: offsetOptions() }
        ]);
    }
    let FIELDS = [];

    const CHOICE_DEFAULTS = {
        language: 'auto', clockPosition: 'right', timeOffset: '0',
        menuStart: 'channel', menuBackground: 'glow', menuEffect: 'slide', menuResume: 'on',
        menuCatalog: 'on', catalogLanguage: 'auto'
    };
    const ICON_KEY = 'icon:';   // поле значка: icon:<имя плейлиста>; в хранилище — menuIcons {имя: значок}

    /** Значок каждого плейлиста: «Сам», встроенные, свои со страницы аддона. */
    function iconFields() {
        const menu = getMenu();
        const count = { tv: 0, vod: 0 };
        const own = menu.assets.filter(a => a.kind === 'icon').map(a => ({ value: 'asset:' + a.id, label: I18n.t('settings.own', { name: a.name }) }));
        return menu.playlists.map(p => {
            const kind = p.kind === 'vod' ? 'vod' : 'tv';
            const auto = MenuArt.autoIcon(kind, count[kind]++);
            return {
                key: ICON_KEY + p.name, label: I18n.t('settings.menuIcon', { name: p.name }), type: 'choice', preview: (el, v) => previewIcon(el, v, auto),
                options: [{ value: 'auto', label: I18n.t('settings.iconAuto') }]
                    .concat(MenuArt.ICON_IDS.map(id => ({ value: id, label: I18n.t('menuIcon.' + id) })), own)
            };
        });
    }

    function backgroundOptions() {
        return MenuArt.BACKGROUND_IDS.map(id => ({ value: id, label: I18n.t('menuBg.' + id) })).concat(
            getMenu().assets.filter(a => a.kind === 'background').map(a => ({ value: 'asset:' + a.id, label: I18n.t('settings.own', { name: a.name }) })));
    }

    function assetUrl(value) {
        const menu = getMenu();
        const a = menu.assets.find(x => 'asset:' + x.id === value);
        return a ? menu.assetUrl(a) : '';
    }

    function previewIcon(el, value, auto) {
        const url = assetUrl(value);
        const id = value === 'auto' ? auto : value;
        el.innerHTML = '';
        if (url) {
            const img = document.createElement('img');
            img.alt = '';
            img.src = url;
            el.appendChild(img);
        } else if (MenuArt.ICON_IDS.indexOf(id) >= 0) {
            el.innerHTML = MenuArt.iconSvg(id);
        }
    }

    function previewBackground(el, value) {
        const url = assetUrl(value) || MenuArt.backgroundUrl(value);
        el.className = 'settings-preview wide' + (value === 'glow' ? ' glow' : '');
        el.style.backgroundImage = url ? 'url("' + url + '")' : '';
    }

    function storedChoice(stored, key) {
        const v = key.indexOf(ICON_KEY) === 0 ? (stored.menuIcons || {})[key.slice(ICON_KEY.length)] : stored[key];
        return v || CHOICE_DEFAULTS[key] || 'auto';
    }

    function offsetOptions() {
        const list = [];
        for (let h = -12; h <= 14; h++) {
            list.push({ value: String(h), label: h === 0 ? I18n.t('settings.offsetNone') : I18n.t('settings.offsetHours', { h: (h > 0 ? '+' : '−') + Math.abs(h) }) });
        }
        return list;
    }

    /** «Как у телевизора (English)», затем языки — каждый своим названием. */
    function languageOptions() {
        return [{ value: 'auto', label: I18n.t('settings.languageAuto', { name: I18n.languageName(I18n.systemLanguage()) }) }]
            .concat(I18n.languages().map(l => ({ value: l.code, label: l.name })));
    }

    /** «Как в плеере (Русский)», затем все языки TMDB; список приходит от аддона и помнится на телевизоре. */
    function catalogLanguageOptions() {
        const list = AddonClient.cachedCatalogLanguages();
        const chosen = loadStored().catalogLanguage;
        const options = [{ value: 'auto', label: I18n.t('settings.catalogLanguageAuto', { name: I18n.languageName(I18n.language()) }) }]
            .concat(list.map(l => ({ value: l.code, label: l.name })));
        if (chosen && !options.some(o => o.value === chosen)) options.push({ value: chosen, label: chosen });
        return options;
    }

    let container = null;
    let picker = null;     // открытый список значений: {field, el, idx}
    let onSave = () => {};
    let onAbout = null;
    let getInfo = () => [];
    let getMenu = () => ({ playlists: [], assets: [], assetUrl: () => '' });   // для значков и фона главного меню
    let previews = {};     // key -> <div> с картинкой рядом с переключателем
    let inputs = {};       // key -> <input> или, для переключателей, <div class="settings-choice">
    let choiceValues = {}; // key -> текущее значение переключателя
    let focusables = [];   // поля и кнопки в порядке на экране
    let focusIndex = 0;

    function loadStored() {
        try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; }
        catch (e) { return {}; }
    }

    function saveStored(values) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(values));
    }

    /**
     * Merges stored overrides onto hardcoded defaults. Call at startup and again after a
     * save; `defaults` is CONFIG_DEFAULTS from app.js so this module doesn't need to know
     * the fallback values itself. mqtt — только заполненные поля: остальное app.js берёт из аддона.
     */
    function getEffectiveConfig(defaults) {
        const stored = loadStored();
        const mqtt = {};
        if (stored.mqttHost) mqtt.host = stored.mqttHost;
        if (stored.mqttPort) mqtt.port = parseInt(stored.mqttPort, 10);
        if (stored.mqttUsername) mqtt.username = stored.mqttUsername;
        if (stored.mqttPassword) mqtt.password = stored.mqttPassword;
        return {
            language: stored.language || CHOICE_DEFAULTS.language,
            catalogLanguage: storedChoice(stored, 'catalogLanguage'),
            addonUrl: stored.addonUrl || defaults.addonUrl,
            mqtt,
            clock: {
                position: stored.clockPosition || CHOICE_DEFAULTS.clockPosition,
                offsetHours: parseInt(stored.timeOffset || CHOICE_DEFAULTS.timeOffset, 10) || 0
            },
            menu: {
                start: storedChoice(stored, 'menuStart'),
                background: storedChoice(stored, 'menuBackground'),
                effect: storedChoice(stored, 'menuEffect'),
                resume: storedChoice(stored, 'menuResume') !== 'off',
                catalog: storedChoice(stored, 'menuCatalog') !== 'off',
                icons: stored.menuIcons || {}
            }
        };
    }

    /** opts: onSave(values, sourcesChanged, error), getInfo() → [[подпись, значение]] для справки. */
    function init(el, opts = {}) {
        container = el;
        onSave = opts.onSave || onSave;
        onAbout = opts.onAbout || null;
        getInfo = opts.getInfo || getInfo;
        getMenu = opts.getMenu || getMenu;
    }

    function section(text) {
        const el = document.createElement('div');
        el.className = 'settings-section';
        el.textContent = text;
        container.appendChild(el);
    }

    function hint(text) {
        const el = document.createElement('div');
        el.className = 'settings-hint';
        el.textContent = text;
        container.appendChild(el);
    }

    function addRow(labelText, input) {
        const row = document.createElement('div');
        row.className = 'settings-row';
        const label = document.createElement('label');
        label.textContent = labelText;
        row.appendChild(label);
        row.appendChild(input);
        container.appendChild(row);
        focusables.push(input);
        return row;
    }

    function button(text, onClick) {
        const btn = document.createElement('div');
        btn.className = 'settings-btn';
        btn.textContent = text;
        btn.addEventListener('click', onClick);
        return btn;
    }

    function build() {
        container.innerHTML = '';
        inputs = {};
        previews = {};
        focusables = [];
        FIELDS = fields();

        FIELDS.forEach(f => {
            if (f.section) section(f.section);
            let input;
            if (f.type === 'choice') {
                input = document.createElement('div');
                input.className = 'settings-choice';
            } else {
                input = document.createElement('input');
                input.type = f.key === 'mqttPassword' ? 'password' : 'text';
                input.className = 'settings-input';
            }
            const row = addRow(f.label, input);
            inputs[f.key] = input;
            if (f.key === 'menuBackground') hint(I18n.t('settings.ownHint'));
            if (f.preview) {
                previews[f.key] = document.createElement('div');
                previews[f.key].className = 'settings-preview';
                row.appendChild(previews[f.key]);
            }
        });

        const actions = document.createElement('div');
        actions.className = 'settings-actions';
        const saveBtn = button(I18n.t('settings.save'), doSave);
        const cancelBtn = button(I18n.t('settings.cancel'), close);
        actions.appendChild(saveBtn);
        actions.appendChild(cancelBtn);
        focusables.push(saveBtn, cancelBtn);
        // «О программе»: версия, лицензия, QR «Поддержать проект» (js/about-ui.js)
        if (onAbout) {
            const aboutBtn = button(I18n.t('settings.about'), () => onAbout());
            actions.appendChild(aboutBtn);
            focusables.push(aboutBtn);
        }
        container.appendChild(actions);

        // справка — без фокуса, просто текст под кнопками
        const info = getInfo();
        if (info.length) {
            section(I18n.t('settings.thisTv'));
            info.forEach(([label, value]) => {
                const row = document.createElement('div');
                row.className = 'settings-info';
                const l = document.createElement('span');
                l.className = 'settings-info-label';
                l.textContent = label;
                const v = document.createElement('span');
                v.className = 'settings-info-value';
                v.textContent = value;
                row.appendChild(l);
                row.appendChild(v);
                container.appendChild(row);
            });
        }
    }

    function populate(defaults) {
        const stored = loadStored();
        build();
        inputs.addonUrl.value = stored.addonUrl || defaults.addonUrl || '';
        inputs.mqttHost.value = stored.mqttHost || '';
        inputs.mqttPort.value = stored.mqttPort || '';
        inputs.mqttUsername.value = stored.mqttUsername || '';
        inputs.mqttPassword.value = stored.mqttPassword || '';
        FIELDS.filter(f => f.type === 'choice').forEach(f => {
            choiceValues[f.key] = storedChoice(stored, f.key);
            renderChoice(f);
        });
    }

    function renderChoice(f) {
        const opt = f.options.find(o => o.value === choiceValues[f.key]) || f.options[0];
        inputs[f.key].textContent = '◄  ' + opt.label + '  ►' + (f.list ? '   OK — ' + I18n.t('settings.wholeList') : '');
        if (f.preview) f.preview(previews[f.key], opt.value);
    }

    /** Список своих картинок догрузился, пока Настройки открыты: добавить их в переключатели, выбор не трогать. */
    function refreshOptions() {
        if (!isOpen()) return;
        closePicker();
        FIELDS = fields().filter(f => inputs[f.key]);
        FIELDS.filter(f => f.preview || f.list).forEach(renderChoice);
    }

    /** ◄► на переключателе. Возвращает true, если нажатие обработано (фокус на переключателе). */
    function changeValue(delta) {
        // в открытом списке ◄► — на экран вверх и вниз
        if (picker) { moveFocus(delta * (PICKER_ROWS - 2)); return true; }
        const f = FIELDS.find(field => inputs[field.key] === focusables[focusIndex]);
        if (!f || f.type !== 'choice') return false;
        const idx = f.options.findIndex(o => o.value === choiceValues[f.key]);
        const next = Math.max(0, Math.min(idx + delta, f.options.length - 1));
        choiceValues[f.key] = f.options[next].value;
        renderChoice(f);
        return true;
    }

    function doSave() {
        const prev = loadStored();
        // значки плейлистов, которых сейчас нет (аддон недоступен, переименовали), не теряем
        const menuIcons = Object.assign({}, prev.menuIcons);
        Object.keys(choiceValues).filter(k => k.indexOf(ICON_KEY) === 0).forEach(k => { menuIcons[k.slice(ICON_KEY.length)] = choiceValues[k]; });
        const values = {
            addonUrl: inputs.addonUrl.value.trim(),
            mqttHost: inputs.mqttHost.value.trim(),
            mqttPort: inputs.mqttPort.value.trim(),
            mqttUsername: inputs.mqttUsername.value.trim(),
            mqttPassword: inputs.mqttPassword.value,
            language: choiceValues.language,
            clockPosition: choiceValues.clockPosition,
            timeOffset: choiceValues.timeOffset,
            menuStart: choiceValues.menuStart,
            menuBackground: choiceValues.menuBackground,
            menuEffect: choiceValues.menuEffect,
            menuResume: choiceValues.menuResume,
            menuCatalog: choiceValues.menuCatalog,
            catalogLanguage: choiceValues.catalogLanguage,
            menuIcons
        };
        // перезагружать плейлисты/MQTT нужно, только если менялись их адреса
        const sourcesChanged = ['addonUrl', 'mqttHost', 'mqttPort', 'mqttUsername', 'mqttPassword']
            .some(k => (prev[k] || '') !== (values[k] || ''));

        // Проверяем, что запись реально легла в localStorage (читаем обратно): на TV логов нет,
        // и без этого «сохранил, а ничего не поменялось» не отличить от ошибки хранилища.
        let error = null;
        try {
            saveStored(values);
            if (JSON.stringify(loadStored()) !== JSON.stringify(values)) error = I18n.t('settings.notWritten');
        } catch (e) {
            error = e && e.message ? e.message : String(e);
        }
        close();
        onSave(values, sourcesChanged, error);
    }

    const PICKER_ROWS = 18;    // строк по 60 px на экране

    function openPicker(f) {
        const el = document.createElement('div');
        el.className = 'settings-picker';
        container.appendChild(el);
        picker = { field: f, el, idx: Math.max(0, f.options.findIndex(o => o.value === choiceValues[f.key])) };
        paintPicker();
    }

    function paintPicker() {
        const o = picker.field.options;
        const top = Math.max(0, Math.min(picker.idx - 8, o.length - PICKER_ROWS));
        picker.el.innerHTML = '';
        o.slice(top, top + PICKER_ROWS).forEach((opt, i) => {
            const row = document.createElement('div');
            row.className = 'settings-picker-item' + (top + i === picker.idx ? ' focused' : '');
            row.textContent = opt.label;
            picker.el.appendChild(row);
        });
    }

    function closePicker() {
        if (!picker) return;
        if (picker.el.parentNode) picker.el.parentNode.removeChild(picker.el);
        picker = null;
    }

    /** Если в поле открыта клавиатура — закрыть её (снять фокус с поля). */
    function stopEditing() {
        closePicker();
        const active = document.activeElement;
        if (active && container.contains(active) && typeof active.blur === 'function') active.blur();
    }

    /** Идёт ли сейчас ввод текста в поле (фокус в <input> настроек, клавиатура на экране). */
    function isEditing() {
        if (picker) return true;
        const active = document.activeElement;
        return !!active && active.tagName === 'INPUT' && !!container && container.contains(active);
    }

    /**
     * Стрелки только ПОДСВЕЧИВАЮТ поле, но не ставят в него фокус: на Samsung системная клавиатура
     * всплывает от фокуса поля, и раньше она выскакивала на каждом шаге ▲▼. Хуже того, у кнопок
     * «Сохранить/Отмена» (div) своего фокуса нет — фокус оставался в последнем поле с открытой
     * клавиатурой, и OK на «Сохранить» забирала клавиатура, а не приложение (настройки не сохранялись).
     */
    function setFocus(idx) {
        if (!focusables.length) return;
        stopEditing();
        focusIndex = Math.max(0, Math.min(idx, focusables.length - 1));
        focusables.forEach(f => f.classList.remove('focused'));
        const el = focusables[focusIndex];
        el.classList.add('focused');
        // на последней кнопке докручиваем до конца — там справка о телевизоре
        if (focusIndex === focusables.length - 1) container.scrollTop = container.scrollHeight;
        else el.scrollIntoView({ block: 'nearest' });
    }

    function moveFocus(delta) {
        if (picker) {
            picker.idx = Math.max(0, Math.min(picker.idx + delta, picker.field.options.length - 1));
            return paintPicker();
        }
        setFocus(focusIndex + delta);
    }

    /** OK: на кнопке — нажать; на текстовом поле — начать ввод (фокус → клавиатура);
     *  на переключателе — следующее значение. */
    function activateFocused() {
        if (picker) {
            choiceValues[picker.field.key] = picker.field.options[picker.idx].value;
            renderChoice(picker.field);
            return closePicker();
        }
        const el = focusables[focusIndex];
        if (!el) return;
        if (el.classList.contains('settings-btn')) { stopEditing(); el.click(); }
        else if (el.tagName === 'INPUT') {
            el.focus();
            // курсор в конец — править URL обычно приходится с хвоста
            try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) { /* type=password */ }
        }
        else if (el.classList.contains('settings-choice')) {
            const f = FIELDS.find(field => inputs[field.key] === el);
            if (f.list && f.options.length > 1) return openPicker(f);
            const idx = f.options.findIndex(o => o.value === choiceValues[f.key]);
            choiceValues[f.key] = f.options[(idx + 1) % f.options.length].value;
            renderChoice(f);
        }
    }

    /** opts.focus — ключ поля, на котором встать (addonUrl…); opts.note — пояснение над полями. */
    function open(defaults, opts = {}) {
        if (!container) return;
        populate(defaults);
        if (opts.note) {
            const note = document.createElement('div');
            note.className = 'settings-note';
            note.textContent = opts.note;
            container.insertBefore(note, container.firstChild);
        }
        container.classList.remove('hidden');
        container.scrollTop = 0;
        setFocus(Math.max(0, focusables.indexOf(inputs[opts.focus])));
    }

    function close() {
        if (!container) return;
        stopEditing();
        container.classList.add('hidden');
    }

    function toggle(defaults) {
        isOpen() ? close() : open(defaults);
    }

    function isOpen() {
        return !!container && !container.classList.contains('hidden');
    }

    /** Записать часть настроек, не открывая экран (мастер первого запуска): patch поверх сохранённого. */
    function saveValues(patch) {
        saveStored(Object.assign(loadStored(), patch));
    }

    return {
        init, open, close, toggle, isOpen, isPicking: () => !!picker, moveFocus, activateFocused, changeValue,
        isEditing, stopEditing, getEffectiveConfig, saveValues, languageOptions, refreshOptions
    };
})();

if (typeof module !== 'undefined') module.exports = { SettingsUI };
