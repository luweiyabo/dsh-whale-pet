/**
 * 国际化：8 语言词典构建、语言检测、翻译 hook 与 DSH locale 服务桥接。
 *
 * 词典数据在 src/client/locales/*.json；本模块只负责“怎么合并/怎么回退”，
 * 不包含任何设置页 UI，方便单独测试与复用。
 */
export function createI18n({ react, ANIMS, ALL_LOCALES, SETTINGS_NS }) {
    var { useState, useEffect } = react;

    var LOCALES = {};
    // 文字气泡文案池（按意图键，zh/en；意图切换时随机一句，IDLE 低频闲聊）
    // 文字气泡文案池（按意图键，八种内置语言；意图切换时随机一句，IDLE 低频闲聊）
    var BUBBLES = {
        zh: {
            working: ['工作中…', '加油加油！', '让我看看'],
            coding: ['写代码中…', '这个 bug 有点意思', '代码写得不错嘛'],
            reading: ['阅读中…', '这文件好长呀', '嗯…有道理'],
            researching: ['查资料中…', '让我搜搜看', '网上是这么说的'],
            thinking: ['思考中…', '让我想想…', '嗯——'],
            waitingUser: ['等你回复哦~', '你说呢？', '我在这儿等你'],
            listening: ['你说，我听着~', '嗯嗯，然后呢？'],
            error: ['哎呀，出错了！', '刚才没成功…', '让我再试试！'],
            idle: ['好无聊呀…', '今天天气不错', '你什么时候回来呀', '呼——休息一下'],
        },
        en: {
            working: ['Working…', 'Go go go!', 'Let me see'],
            coding: ['Coding…', 'This bug is interesting', 'Nice code!'],
            reading: ['Reading…', 'This file is long', 'Hmm, makes sense'],
            researching: ['Looking it up…', 'Let me search', 'The web says…'],
            thinking: ['Thinking…', 'Let me think…', 'Hmm—'],
            waitingUser: ['Waiting for you~', 'What do you think?', 'I am right here'],
            listening: ['I am listening~', 'Mhm, and then?'],
            error: ['Oops, something went wrong!', 'That did not work…', 'Let me try again!'],
            idle: ['So bored…', 'Nice weather today', 'When are you back?', 'Phew — taking a break'],
        },
        ja: {
            working: ['作業中…', 'がんばれ！', 'ちょっと見てみるね'],
            coding: ['コーディング中…', 'このバグ、面白いね', 'いいコードだね'],
            reading: ['読書中…', 'このファイル長いね', 'なるほど…'],
            researching: ['調べ中…', 'ちょっと検索してみる', 'ネットではこう言ってるよ'],
            thinking: ['考え中…', 'ちょっと考えるね…', 'うーん——'],
            waitingUser: ['返事待ってるよ~', 'どう思う？', 'ここで待ってるね'],
            listening: ['どうぞ、聞いてるよ~', 'うんうん、それで？'],
            error: ['あっ、エラーだ！', 'さっきはうまくいかなかった…', 'もう一回やってみる！'],
            idle: ['ひまー…', 'いい天気だね', 'いつ帰ってくるの？', 'ふー、休憩しよ'],
        },
        es: {
            working: ['Trabajando…', '¡Vamos vamos!', 'Déjame ver'],
            coding: ['Programando…', 'Este bug es interesante', '¡Buen código!'],
            reading: ['Leyendo…', 'Este archivo es largo', 'Hmm, tiene sentido'],
            researching: ['Buscando…', 'Déjame buscar', 'En la web dicen…'],
            thinking: ['Pensando…', 'Déjame pensar…', 'Hmm—'],
            waitingUser: ['Esperándote~', '¿Qué opinas?', 'Aquí estoy'],
            listening: ['Te escucho~', 'Mmm, ¿y luego?'],
            error: ['¡Uy, algo salió mal!', 'No funcionó…', '¡Déjame intentarlo otra vez!'],
            idle: ['Qué aburrido…', 'Buen clima hoy', '¿Cuándo vuelves?', 'Uf — un descanso'],
        },
        fr: {
            working: ['Au travail…', 'Allez allez !', 'Laisse-moi voir'],
            coding: ['Je code…', 'Ce bug est intéressant', 'Beau code !'],
            reading: ['Lecture…', 'Ce fichier est long', 'Hmm, logique'],
            researching: ['Je cherche…', 'Laisse-moi chercher', 'Sur le web, il paraît que…'],
            thinking: ['Je réfléchis…', 'Laisse-moi réfléchir…', 'Hmm—'],
            waitingUser: ['J’attends ta réponse~', 'Tu en penses quoi ?', 'Je suis là'],
            listening: ['Je t’écoute~', 'Mmm, et ensuite ?'],
            error: ['Oups, une erreur !', 'Ça n’a pas marché…', 'Je réessaie !'],
            idle: ['Je m’ennuie…', 'Beau temps aujourd’hui', 'Tu reviens quand ?', 'Pfiou — une pause'],
        },
        de: {
            working: ['Am Arbeiten…', 'Los los los!', 'Lass mich sehen'],
            coding: ['Ich code…', 'Dieser Bug ist interessant', 'Schöner Code!'],
            reading: ['Ich lese…', 'Diese Datei ist lang', 'Hmm, ergibt Sinn'],
            researching: ['Ich suche…', 'Lass mich suchen', 'Im Netz heißt es…'],
            thinking: ['Ich denke nach…', 'Lass mich überlegen…', 'Hmm—'],
            waitingUser: ['Ich warte auf dich~', 'Was meinst du?', 'Ich bin hier'],
            listening: ['Ich höre zu~', 'Mhm, und dann?'],
            error: ['Ups, ein Fehler!', 'Das hat nicht geklappt…', 'Ich versuche es nochmal!'],
            idle: [
                'Mir ist langweilig…',
                'Schönes Wetter heute',
                'Wann kommst du zurück?',
                'Puh — kurze Pause',
            ],
        },
        ru: {
            working: ['Работаю…', 'Давай-давай!', 'Дай посмотрю'],
            coding: ['Пишу код…', 'Интересный баг', 'Хороший код!'],
            reading: ['Читаю…', 'Этот файл длинный', 'Хм, логично'],
            researching: ['Ищу…', 'Дай поищу', 'В интернете говорят…'],
            thinking: ['Думаю…', 'Дай подумать…', 'Хм—'],
            waitingUser: ['Жду тебя~', 'Что думаешь?', 'Я здесь'],
            listening: ['Слушаю~', 'Мгм, а дальше?'],
            error: ['Ой, ошибка!', 'Не получилось…', 'Попробую ещё раз!'],
            idle: ['Скучно…', 'Хорошая погода', 'Когда вернёшься?', 'Фух — перерыв'],
        },
        pt: {
            working: ['Trabalhando…', 'Vamos vamos!', 'Deixa eu ver'],
            coding: ['Programando…', 'Esse bug é interessante', 'Bom código!'],
            reading: ['Lendo…', 'Esse arquivo é longo', 'Hmm, faz sentido'],
            researching: ['Pesquisando…', 'Deixa eu buscar', 'Na web dizem…'],
            thinking: ['Pensando…', 'Deixa eu pensar…', 'Hmm—'],
            waitingUser: ['Esperando você~', 'O que acha?', 'Estou aqui'],
            listening: ['Estou ouvindo~', 'Mhm, e depois?'],
            error: ['Ops, deu erro!', 'Não funcionou…', 'Vou tentar de novo!'],
            idle: ['Que tédio…', 'Belo clima hoje', 'Quando você volta?', 'Ufa — uma pausa'],
        },
    };

    // 8 种语言共用同一构建流程：UI 文案来自 src/client/locales/<lang>.json；
    // zh/en 的动作名/描述直接取动画目录（nameZh/name），其余语言用译名表 + 模板。
    Object.keys(ALL_LOCALES).forEach((lang) => {
        var pack = ALL_LOCALES[lang] || {};
        var dict = Object.assign({}, pack.strings);
        ANIMS.forEach((a) => {
            var name =
                (lang === 'zh' && a.nameZh) ||
                (lang === 'en' && a.name) ||
                (pack.animNames && pack.animNames[a.id]) ||
                a.name;
            dict['animName_' + a.id] = name;
            dict['animDescription_' + a.id] =
                (lang === 'zh' && a.descriptionZh) ||
                (lang === 'en' && a.description) ||
                (pack.specialDescriptions && pack.specialDescriptions[a.id]) ||
                String(pack.animDescTemplate || '{name}').replace('{name}', name);
        });
        LOCALES[lang] = dict;
    });

    // 支持的语言：与 DSH 内置语言包一致（zh/en 为基线，其余由语言包注册）。
    // 有语言服务时以它的快照为准；没有服务时才按运行环境语言兜底。
    // 注意不能优先读 <html lang>：宿主页面静态写死 lang="en"，会把中文界面判成英文。
    var SUPPORTED_LOCALES = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'];

    function normalizeLocaleTag(tag) {
        var code = String(tag || '')
            .trim()
            .toLowerCase()
            .split(/[-_]/)[0];
        return SUPPORTED_LOCALES.indexOf(code) >= 0 ? code : null;
    }

    // 候选按优先级排列：浏览器/宿主 UI 语言优先，文档 lang 只作最后的补充。
    function detectLocale(candidates) {
        var list = candidates;
        if (!list) {
            list = [];
            try {
                if (typeof navigator !== 'undefined') {
                    if (Array.isArray(navigator.languages)) list = list.concat(navigator.languages);
                    if (navigator.language) list.push(navigator.language);
                }
            } catch (e) {
                /* 非浏览器环境忽略 */
            }
            try {
                if (
                    typeof document !== 'undefined' &&
                    document.documentElement &&
                    document.documentElement.lang
                ) {
                    list.push(document.documentElement.lang);
                }
            } catch (e) {
                /* 非浏览器环境忽略 */
            }
        }
        for (var i = 0; i < list.length; i += 1) {
            var hit = normalizeLocaleTag(list[i]);
            if (hit) return hit;
        }
        // 全都认不出时回到插件的主语言（历史行为），而不是英文。
        return 'zh';
    }

    // 语言服务已注册过旧的 whale-pet 词典时（HMR/热更新），新增键在旧词典里不存在，
    // bind 会把键名原样返回。这里用本地词典兜底，避免配置页出现 secBalance 这类原始键名。
    function translateOrFallback(t, active, key) {
        var text = t ? t(key) : key;
        if (typeof text === 'string' && text !== key) return text;
        var locale = normalizeLocaleTag(active) || 'zh';
        var fallback = LOCALES[locale] || LOCALES.zh;
        return fallback[key] || LOCALES.en[key] || LOCALES.zh[key] || key;
    }

    // 翻译 hook：订阅 locale 变化重渲染，返回命名空间绑定的 t（无 locale 服务时按界面语言兜底）
    function useTranslate(locale) {
        var [, force] = useState(0);
        useEffect(() => {
            if (!locale || typeof locale.subscribe !== 'function') return;
            return locale.subscribe(() => force((r) => r + 1));
        }, [locale]);
        var active = detectLocale();
        var bound = null;
        if (locale && typeof locale.getSnapshot === 'function') {
            var snapshot = null;
            try {
                snapshot = locale.getSnapshot();
            } catch (e) {
                snapshot = null;
            }
            if (snapshot && snapshot.active) active = snapshot.active;
        }
        if (locale && typeof locale.bind === 'function') {
            try {
                bound = locale.bind(SETTINGS_NS);
            } catch (e) {
                bound = null;
            }
        }
        return (k) => translateOrFallback(bound, active, k);
    }

    // locale 服务桥：宿主按插件顺序装配，mount 时语言服务可能尚未就绪；一次性取值会
    // 让整页永久停在兜底语言（用户切中文仍显示英文）。桥在运行时惰性解析服务，服务出现
    // 后补注册词典并通知已渲染的组件重新取值；语言切换也走同一条订阅。
    function createLocaleBridge(ctx) {
        var service = null;
        var unsubscribe = null;
        var disposeDictionaries = null;
        var listeners = new Set();
        var scheduled = false;
        var attempts = 0;
        var destroyed = false;
        function notify() {
            listeners.forEach((fn) => fn());
        }
        function clearDictionaries() {
            if (!disposeDictionaries) return;
            try {
                disposeDictionaries();
            } catch (e) {
                /* 已释放 */
            }
            disposeDictionaries = null;
        }
        function registerDictionaries() {
            if (!service || typeof service.register !== 'function') return;
            clearDictionaries();
            try {
                disposeDictionaries = service.register(SETTINGS_NS, LOCALES);
                return;
            } catch (e) {
                /* 整体注册失败：按语言逐个补齐（部分语言已注册时也能注册新增语言） */
            }
            var disposers = [];
            Object.keys(LOCALES).forEach((lang) => {
                try {
                    disposers.push(service.register(SETTINGS_NS, lang, LOCALES[lang]));
                } catch (e) {
                    /* 该语言已注册：忽略 */
                }
            });
            disposeDictionaries = disposers.length
                ? () =>
                      disposers.forEach((fn) => {
                          try {
                              fn();
                          } catch (e) {
                              /* 已释放 */
                          }
                      })
                : null;
        }
        function attach(next, silent) {
            if (destroyed) return null;
            if (next === undefined) {
                try {
                    next = ctx.get('locale');
                } catch (e) {
                    next = null;
                }
            }
            next = next || null;
            if (next === service) return service;
            if (unsubscribe) {
                try {
                    unsubscribe();
                } catch (e) {
                    /* 已释放 */
                }
                unsubscribe = null;
            }
            clearDictionaries();
            service = next;
            if (service) {
                if (typeof service.subscribe === 'function') {
                    try {
                        unsubscribe = service.subscribe(notify);
                    } catch (e) {
                        unsubscribe = null;
                    }
                }
                registerDictionaries();
            }
            if (!silent) notify();
            return service;
        }
        // 插件卸载时释放订阅与词典，避免热更新后旧词典占着命名空间、
        // 新模块注册失败（宿主会一直用旧译文）。
        function destroy() {
            destroyed = true;
            attempts = 32;
            if (unsubscribe) {
                try {
                    unsubscribe();
                } catch (e) {
                    /* 已释放 */
                }
                unsubscribe = null;
            }
            clearDictionaries();
            listeners.clear();
            service = null;
        }
        // 服务晚于本插件就绪时（常见）用短轮询兜底：拿到服务即停，约 8s 后放弃。
        function schedule() {
            if (destroyed || scheduled || service || attempts >= 32) return;
            attempts += 1;
            scheduled = true;
            setTimeout(() => {
                scheduled = false;
                if (service) return;
                if (!attach(undefined, false)) schedule();
            }, 250);
        }
        return {
            attach,
            schedule,
            destroy,
            getService() {
                return service;
            },
            getSnapshot() {
                if (destroyed) return null;
                if (!service) {
                    schedule();
                    return null;
                }
                if (typeof service.getSnapshot !== 'function') return null;
                try {
                    return service.getSnapshot();
                } catch (e) {
                    return null;
                }
            },
            bind(ns) {
                if (destroyed) return null;
                if (!service) {
                    schedule();
                    return null;
                }
                if (typeof service.bind !== 'function') return null;
                try {
                    return service.bind(ns);
                } catch (e) {
                    return null;
                }
            },
            subscribe(fn) {
                listeners.add(fn);
                return () => listeners.delete(fn);
            },
        };
    }

    // 插件页行摘要：必须包成组件才能订阅 locale；直接返回字符串时，
    // 切换到其他语言后摘要会停在旧语言，直到宿主重新挂载整行。

    return {
        LOCALES,
        BUBBLES,
        SUPPORTED_LOCALES,
        normalizeLocaleTag,
        detectLocale,
        translateOrFallback,
        useTranslate,
        createLocaleBridge,
    };
}
