// Per-server mechanics guides. Keyed by server slug, then locale.
// A guide is a list of sections; each section has blocks rendered by
// ServerGuideView. Block types: p (paragraph), h (subheading), ul / ol (lists),
// note (callout), cmd (command row {text, desc}).

// ─── VoidRP: Origins ────────────────────────────────────────────────────────
// Kept in step with the in-game guide (voidrp_origins, lang/*.yml): the same
// steps, commands and rules, so the site and the /menu screen never disagree.

const originsRu = {
  title: 'Гайд по VoidRP: Origins',
  subtitle: 'Чистое выживание без модов — заходи с любого клиента, лаунчер не нужен',
  sections: [
    {
      id: 'about',
      icon: '🌱',
      title: 'Что такое Origins',
      blocks: [
        { t: 'p', text: 'Origins — ванильное выживание на плагинах. Без модов и без модпака: мир, ресурсы и соседи — как в оригинальной игре. Сюда можно зайти обычным клиентом Minecraft.' },
        { t: 'h', text: 'Как устроен мир' },
        { t: 'ul', items: [
          'Приватов нет — территорию никто не защищает. Гриф и воровство при этом запрещены правилами, за них банят.',
          'PvP включено везде, кроме спавна.',
          'Вещи при смерти выпадают — keepInventory выключен.',
          'Спавн — безопасная зона: там нельзя строить и драться.',
          'Аккаунт общий со всем VoidRP: тот же логин и пароль, что на сайте и в лаунчере.',
        ] },
        { t: 'note', text: 'Ценное храни надёжно: приватов нет, и сундук посреди поля — лёгкая добыча.' },
      ],
    },
    {
      id: 'join',
      icon: '🔑',
      title: 'Как зайти',
      blocks: [
        { t: 'ol', items: [
          'Зарегистрируйся на сайте void-rp.ru — это твой аккаунт для всех серверов.',
          'Запусти Minecraft любой версии от 1.21.1 до 26.x — с любого лаунчера.',
          'Добавь сервер с адресом origins.void-rp.ru:25567 и зайди.',
          'Перед входом в мир появится окно входа — введи пароль от аккаунта VoidRP.',
        ] },
        { t: 'note', text: 'С лаунчером VoidRP ещё проще: выбери сервер «VoidRP: Origins» и нажми «Играть» — вход подтвердится сам.' },
        { t: 'note', text: 'Меню сервера (/меню) рисуется на клиенте 1.21.6 и новее. На более старых версиях играть можно, а подсказки придут в чат.' },
      ],
    },
    {
      id: 'start',
      icon: '🏠',
      title: 'С чего начать',
      blocks: [
        { t: 'ol', items: [
          'Уйди со спавна подальше — свободной земли хватит всем.',
          'Запомни дом: /sethome — сохранить место, /home — вернуться. Домов можно три, у каждого своё имя.',
          'Играй с друзьями: /tpa <ник> — попроситься к игроку, /tpahere <ник> — позвать к себе.',
          'Береги своё: приватов нет, поэтому базу лучше прятать и не оставлять ценное на виду.',
        ] },
      ],
    },
    {
      id: 'commands',
      icon: '⌨️',
      title: 'Команды',
      blocks: [
        { t: 'p', text: 'Всё, что доступно игроку. Аргументы в <> обязательны, в [] — нет.' },
        { t: 'cmd', text: '/spawn', desc: 'вернуться на спавн' },
        { t: 'cmd', text: '/sethome [имя]', desc: 'запомнить место как дом' },
        { t: 'cmd', text: '/home [имя]', desc: 'телепорт домой' },
        { t: 'cmd', text: '/delhome <имя>', desc: 'удалить дом' },
        { t: 'cmd', text: '/tpa <ник>', desc: 'попросить телепорт к игроку' },
        { t: 'cmd', text: '/tpahere <ник>', desc: 'позвать игрока к себе' },
        { t: 'cmd', text: '/tpaccept, /tpdeny', desc: 'принять или отклонить запрос' },
        { t: 'cmd', text: '/msg <ник> <текст>', desc: 'личное сообщение, /r — ответить' },
        { t: 'cmd', text: '/rules', desc: 'правила в чате' },
        { t: 'cmd', text: '/shop, /рынок', desc: 'рынок игроков' },
        { t: 'cmd', text: '/меню, /гайд, /настройки', desc: 'меню сервера, гайд и настройки' },
      ],
    },
    {
      id: 'menu',
      icon: '📱',
      title: 'Меню в игре',
      blocks: [
        { t: 'p', text: 'На Origins есть своё меню прямо в игре — без модов, на обычном клиенте. Оно открывается само при первом входе, а потом по команде /меню.' },
        { t: 'ul', items: [
          'Курсор двигается поворотом головы, клик — левая кнопка мыши.',
          'Разделы: главная, гайд, новости, топ игроков, рынок, ссылки и настройки. Переключаются кликом, колёсиком или цифрами 1–7.',
          'Рынок игроков — тот же, что на сайте: выставляй предметы из инвентаря, покупай у других, заявки и отмена — там же. Открыть сразу: /shop.',
          'В настройках можно сменить язык меню на английский — выбор запоминается.',
          'Если меню обрезано по краям или сдвинуто, настрой форму экрана: кнопка в настройках или /vui screen.',
        ] },
      ],
    },
    {
      id: 'rules',
      icon: '📜',
      title: 'Правила',
      blocks: [
        { t: 'ol', items: [
          'Читы, читерские клиенты и макросы запрещены.',
          'Баги и дюпы не используем — нашёл, сообщи админам.',
          'Гриф и воровство у других игроков запрещены.',
          'На спавне нельзя строить и драться.',
          'Оскорбления, спам и реклама в чате запрещены.',
          'Один игрок — один аккаунт. Паролем не делимся.',
        ] },
        { t: 'note', text: 'За нарушения — мут или бан.' },
      ],
    },
  ],
}

const originsEn = {
  title: 'VoidRP: Origins Guide',
  subtitle: 'Pure survival, no mods — join from any client, no launcher needed',
  sections: [
    {
      id: 'about',
      icon: '🌱',
      title: 'What Origins is',
      blocks: [
        { t: 'p', text: 'Origins is vanilla survival on plugins. No mods and no modpack: the world, the resources and your neighbours, as the game made them. You can join with an ordinary Minecraft client.' },
        { t: 'h', text: 'How the world works' },
        { t: 'ul', items: [
          'There are no land claims — nobody protects territory. Griefing and theft are still against the rules and get you banned.',
          'PvP is on everywhere except spawn.',
          'You drop your items when you die — keepInventory is off.',
          'Spawn is a safe zone: no building and no fighting there.',
          'Your account is shared with all of VoidRP: the same login and password as on the website and in the launcher.',
        ] },
        { t: 'note', text: 'Keep valuables somewhere safe: without claims, a chest in the open is easy pickings.' },
      ],
    },
    {
      id: 'join',
      icon: '🔑',
      title: 'How to join',
      blocks: [
        { t: 'ol', items: [
          'Register on void-rp.ru — that is your account for every server.',
          'Start Minecraft, any version from 1.21.1 to 26.x, from any launcher.',
          'Add a server with the address origins.void-rp.ru:25567 and join.',
          'A login window appears before the world — enter your VoidRP account password.',
        ] },
        { t: 'note', text: 'With the VoidRP launcher it is simpler still: pick “VoidRP: Origins” and press Play — your login is confirmed automatically.' },
        { t: 'note', text: 'The server menu (/menu) is drawn on clients 1.21.6 and newer. Older versions can play, and get the hints in chat.' },
      ],
    },
    {
      id: 'start',
      icon: '🏠',
      title: 'Where to start',
      blocks: [
        { t: 'ol', items: [
          'Walk away from spawn — there is free land for everyone.',
          'Set a home: /sethome remembers a place, /home takes you back. Up to three, each with its own name.',
          'Play with friends: /tpa <name> asks to join a player, /tpahere <name> invites them to you.',
          'Look after your things: there are no claims, so hide your base and keep valuables out of sight.',
        ] },
      ],
    },
    {
      id: 'commands',
      icon: '⌨️',
      title: 'Commands',
      blocks: [
        { t: 'p', text: 'Everything a player can use. Arguments in <> are required, in [] optional.' },
        { t: 'cmd', text: '/spawn', desc: 'back to spawn' },
        { t: 'cmd', text: '/sethome [name]', desc: 'remember this place as a home' },
        { t: 'cmd', text: '/home [name]', desc: 'teleport home' },
        { t: 'cmd', text: '/delhome <name>', desc: 'delete a home' },
        { t: 'cmd', text: '/tpa <name>', desc: 'ask to teleport to a player' },
        { t: 'cmd', text: '/tpahere <name>', desc: 'invite a player to you' },
        { t: 'cmd', text: '/tpaccept, /tpdeny', desc: 'accept or refuse a request' },
        { t: 'cmd', text: '/msg <name> <text>', desc: 'private message, /r to reply' },
        { t: 'cmd', text: '/rules', desc: 'the rules in chat' },
        { t: 'cmd', text: '/shop, /market', desc: 'the player market' },
        { t: 'cmd', text: '/menu, /guide, /settings', desc: 'the server menu, the guide and settings' },
      ],
    },
    {
      id: 'menu',
      icon: '📱',
      title: 'The in-game menu',
      blocks: [
        { t: 'p', text: 'Origins has its own menu right in the game — no mods, on an ordinary client. It opens by itself on your first join, and afterwards with /menu.' },
        { t: 'ul', items: [
          'You move the cursor by turning your head and click with the left mouse button.',
          'Sections: home, guide, news, top players, market, links and settings. Switch with a click, the wheel or the keys 1–7.',
          'The player market is the same one as on the website: put items up from your inventory, buy from others, place and cancel orders. Straight to it: /shop.',
          'Settings switch the menu to Russian or English — your choice is kept.',
          'If the menu is cut off at the edges or shifted, set up the screen shape: the button in settings, or /vui screen.',
        ] },
      ],
    },
    {
      id: 'rules',
      icon: '📜',
      title: 'Rules',
      blocks: [
        { t: 'ol', items: [
          'Cheats, cheat clients and macros are banned.',
          'Do not use bugs or duplication — report them to the admins.',
          'Griefing and stealing from other players are banned.',
          'No building and no fighting at spawn.',
          'No insults, spam or advertising in chat.',
          'One player, one account. Never share your password.',
        ] },
        { t: 'note', text: 'Breaking the rules means a mute or a ban.' },
      ],
    },
  ],
}

// ─── VoidRP: SkyBlock & OneBlock ────────────────────────────────────────────
const skyblockRu = {
  title: 'Гайд по VoidRP: SkyBlock & OneBlock',
  subtitle: 'Два режима на выбор на Minecraft 26.4 — OneBlock с 8 фазами или классический SkyBlock с генератором руд',
  sections: [
    {
      id: 'modes',
      icon: '🏝️',
      title: 'Два режима на выбор',
      blocks: [
        { t: 'p', text: 'При первом входе на сервер автоматически откроется меню выбора режима (или открой его в любой момент командой /is). Каждый игрок или команда выбирает свой стиль выживания:' },
        { t: 'h', text: 'OneBlock — один бесконечный блок' },
        { t: 'ul', items: [
          'Ты начинаешь на одном восстанавливающемся блоке в пустоте — ломай его, расширяй платформу и проходи 8 фаз биомов.',
          'Фазы: I. Лесная долина → II. Каменные пещеры → III. Знойная пустыня → IV. Заросшие джунгли → V. Снежные пики → VI. Багровый Незер → VII. Пустота Энда → VIII. Эфир VoidRP.',
          'Прогресс фазы виден в BossBar сверху, за каждую новую фазу даётся награда в монетах ⛃, а с блока периодически появляются сундуки-сюрпризы и мобы.',
        ] },
        { t: 'banner', src: '/worlds/guide-skyblock-oneblock.webp', caption: '✨ Ломай волшебный блок на OneBlock, открывай сундуки-сюрпризы и проходи 8 биомов — от уютного леса до Эфира VoidRP!' },
        { t: 'h', text: 'Классический SkyBlock' },
        { t: 'ul', items: [
          'Уютный стартовый остров с дубом, сундуком (ведро лавы, лёд, семена, костная мука, хлеб, факелы) и пустотой вокруг.',
          'Встроенный прокачиваемый генератор руд: при создании булыжника из лавы и воды с шансом (растёт от уровня острова и апгрейда) появляются уголь, медь, железо, золото, редстоун, лазурит, изумруды, алмазы и древние обломки.',
        ] },
        { t: 'note', text: 'Если упадёшь в бездну — не переживай: авто-спасение телепортирует тебя обратно на дом острова без потери вещей!' },
      ],
    },
    {
      id: 'join',
      icon: '🚀',
      title: 'Как зайти и голосовой чат',
      blocks: [
        { t: 'ol', items: [
          'Самый удобный способ — VoidRP Launcher: выбери вкладку «VoidRP: SkyBlock» и нажми «Играть сейчас». Лаунчер сам поставит Minecraft 26.4, оптимизацию (Sodium, Lithium, EntityCulling, Jade) и голосовой чат, а вход пройдёт без ввода пароля.',
          'Можно зайти и с обычного клиента 26.4 по адресу void-rp.ru:25570 — перед входом откроется нативное окно входа аккаунта VoidRP.',
        ] },
        { t: 'note', text: 'Голосовой чат (Simple Voice Chat) уже встроен в сборку лаунчера — нажми V в игре, чтобы настроить микрофон и слышать друзей на острове!' },
      ],
    },
    {
      id: 'economy',
      icon: '🪙',
      title: 'Экономика, магазин и аукцион',
      blocks: [
        { t: 'p', text: 'На SkyBlock действует своя внутренняя валюта острова — монеты (⛃). Старт — 250 ⛃. Зарабатывай на продаже добычи, квестах, новых фазах OneBlock и торговле с другими игроками.' },
        { t: 'banner', src: '/worlds/guide-skyblock-shop.webp', caption: '🪙 Продавай добычу в /shop, лови x2 на «Счастливом часе» (/event) и торгуй редкими вещами на аукционе /ah!' },
        { t: 'cards', items: [
          { img: '/worlds/voxel-chest.webp', title: 'Магазин /shop', badge: 'Старт 250 ⛃', text: 'Покупай блоки, семена и яйца призыва. ЛКМ — ×1, Shift+ЛКМ — ×16. ПКМ — продать!' },
          { icon: '⚡', title: 'Быстрая продажа', badge: '/sellall', text: 'Продай всю добычу из инвентаря одной кнопкой. В «Счастливый час» награда ×2!' },
          { img: '/worlds/voxel-explore.webp', title: 'Аукцион игроков', badge: '/ah', text: 'Выставляй редкие вещи и чары командой /ah sell <цена> — лоты видны даже на сайте /skyblock.' },
          { icon: '🎯', title: 'Квесты и вехи', badge: '/quests', text: '5 весёлых заданий каждый день + огромные награды за уровень острова!' },
        ] },
      ],
    },
    {
      id: 'upgrades',
      icon: '⚡',
      title: 'Прокачка острова и кооп',
      blocks: [
        { t: 'banner', src: '/worlds/guide-skyblock-upgrades.webp', caption: '🚀 Качай остров до 20 уровня, открой настоящий полёт (/is fly), магнит лута, авто-плавку и собирай команду друзей!' },
        { t: 'p', text: 'Улучшай свой остров через /is upgrade — 8 крутых веток прокачки (до 10–20 уровней) и общий банк команды /is bank:' },
        { t: 'cards', items: [
          { img: '/worlds/voxel-build.webp', title: 'Границы острова', badge: '15 уровней', text: 'Расширяй свой остров от 128×128 до гигантского мега-города 768×768!' },
          { icon: '💎', title: 'Генератор руд', badge: '20 уровней', text: 'На 10+ уровне из булыжника начинают падать Древние обломки (Незерит) и Алмазные блоки!' },
          { icon: '🕊️', title: 'Аура и Полёт', badge: '10 уровней', text: 'Вечная Скорость, Спешка и Ночное зрение дома — а на 10 уровне открывается /is fly!' },
          { icon: '🧲', title: 'Магнит и Авто-плавка', badge: '5 уровней', text: 'Добытые блоки сразу летят в рюкзак (не падают в бездну!), на 5 ур. — авто-плавка руд!' },
          { icon: '💰', title: 'Торговая гильдия', badge: '15 уровней', text: 'Постоянный бонус +3% за уровень к продаже в /shop и /sellall (до +45%!).' },
          { icon: '👥', title: 'Слоты коопа', badge: '10 уровней', text: 'Зови до 20 друзей на один остров и копите на апгрейды в общем банке /is bank!' },
          { icon: '🌾', title: 'Ускорение ферм', badge: '15 уровней', text: 'Пшеница, овощи, тростник и деревья растут в разы быстрее!' },
          { img: '/worlds/voxel-portal.webp', title: 'Аукцион и Квесты', badge: '10 уровней', text: 'До 15 слотов на /ah и до +50% к наградам за квесты!' },
        ] },
        { t: 'h', text: 'Ранги престижа острова (I → IX) и кастомизация' },
        { t: 'ul', items: [
          'Повышай ранг острова через /is prestige up (Пионер → Строитель → Архитектор → Магнат → Лорд Неба → Титан → Хранитель Пустоты → Владыка Эфира → Легенда VoidRP).',
          'Ранги открывают личную погоду (/is weather), вечный день/закат (/is time), смену биома (/is biome — вишня, снег, грибной, незер, энд) и множитель очков уровня до +60%!',
          'Скидывайтесь командой в общий банк (/is bank deposit <сумма>) — улучшения и престиж сначала списываются из банка острова.',
        ] },
        { t: 'h', text: 'Игра с друзьями и рейтинг' },
        { t: 'ul', items: [
          'Пригласи друга командой /is invite <ник>. Даже если у него уже был остров, он сможет принять приглашение с подтверждением (/is accept confirm).',
          'Дай острову красивое имя (/is name <название>) и пересчитай уровень (/is level) — Топ-5 островов отображается прямо на спавне!',
          'Раз в час на спавне падает Небесный сундук с редким лутом и бонусом +500 ⛃ первому открывшему.',
        ] },
      ],
    },
    {
      id: 'pvp',
      icon: '⚔️',
      title: 'Выделенная PvP-арена',
      blocks: [
        { t: 'p', text: 'По умолчанию все острова полностью мирные (PvE), но владелец может построить отдельную PvP-арену внутри границ своего острова:' },
        { t: 'ol', items: [
          'Встань в первый угол арены и введи /is pvp pos1.',
          'Встань в противоположный угол (размер от 5×5 до 40×40) и введи /is pvp pos2.',
          'Включи PvP внутри этой зоны командой /is pvp toggle (границы можно подсветить командой /is pvp show).',
        ] },
        { t: 'note', text: 'Урон между игроками работает строго когда оба находятся внутри активной PvP-зоны. При входе и выходе приходит оповещение.' },
      ],
    },
    {
      id: 'commands',
      icon: '⌨️',
      title: 'Все команды SkyBlock',
      blocks: [
        { t: 'cmd', text: '/is', desc: 'главное меню острова (или выбор режима)' },
        { t: 'cmd', text: '/is home, /is sethome', desc: 'телепорт домой / задать точку дома' },
        { t: 'cmd', text: '/is upgrade', desc: 'меню прокачки острова (8 веток до 20 уровней)' },
        { t: 'cmd', text: '/is bank [deposit|withdraw <сумма>]', desc: 'общий банк команды острова' },
        { t: 'cmd', text: '/is prestige [up]', desc: 'ранги престижа острова (I–IX) и награды' },
        { t: 'cmd', text: '/is fly', desc: 'включить/выключить полёт на своём острове (10 ур. Ауры)' },
        { t: 'cmd', text: '/is biome, /is time, /is weather', desc: 'смена биома, времени суток и погоды на острове (за престиж)' },
        { t: 'cmd', text: '/is level, /is top', desc: 'пересчитать уровень / топ островов' },
        { t: 'cmd', text: '/is name <название>', desc: 'задать название острова' },
        { t: 'cmd', text: '/is invite <ник>, /is accept', desc: 'пригласить друга / принять приглашение' },
        { t: 'cmd', text: '/is kick <ник>, /is leave', desc: 'исключить участника / покинуть остров' },
        { t: 'cmd', text: '/is visit <ник>, /is warps', desc: 'зайти в гости / каталог открытых островов' },
        { t: 'cmd', text: '/is perms', desc: 'настроить права гостей на острове (двери, верстаки, торговля)' },
        { t: 'cmd', text: '/is pvp <pos1|pos2|toggle|show>', desc: 'настроить PvP-зону на острове' },
        { t: 'cmd', text: '/is reset <oneblock|classic>', desc: 'пересоздать остров (кулдаун 15 мин, инвентарь очищается)' },
        { t: 'cmd', text: '/shop, /sellall', desc: 'магазин и быстрая продажа инвентаря' },
        { t: 'cmd', text: '/ah, /ah sell <цена>', desc: 'аукцион игроков (живой список лотов также на сайте /skyblock)' },
        { t: 'cmd', text: '/quests', desc: 'ежедневные задания и вехи' },
        { t: 'cmd', text: '/event', desc: 'авто-ивент «Счастливый час» каждые 2 ч (x2 продажа / x2 шанс руд на 20 мин)' },
        { t: 'cmd', text: '/bal, /pay <ник> <сумма>', desc: 'баланс ⛃ и перевод игроку' },
        { t: 'cmd', text: '/spawn', desc: 'телепорт на спавн (верстак, наковальня, эндер-сундук, Топ-5)' },
      ],
    },
  ],
}

const skyblockEn = {
  title: 'VoidRP: SkyBlock & OneBlock Guide',
  subtitle: 'Choose OneBlock (8 phases) or Classic SkyBlock with an upgradeable ore generator on Minecraft 26.4',
  sections: [
    {
      id: 'modes',
      icon: '🏝️',
      title: 'Two Game Modes',
      blocks: [
        { t: 'p', text: 'On your first join the mode picker opens automatically (or use /is anytime):' },
        { t: 'ul', items: [
          'OneBlock — a single regenerating block progressing through 8 biome phases (Forest → Caves → Desert → Jungle → Frost → Nether → End → VoidRP Aether) with BossBar progress, surprise chests, and phase coin rewards.',
          'Classic SkyBlock — starter island with an oak tree, lava & ice chest, and an upgradeable cobblestone ore generator.',
        ] },
        { t: 'note', text: 'Falling into the void safely teleports you back home without losing your items!' },
      ],
    },
    {
      id: 'commands',
      icon: '⌨️',
      title: 'Key Commands',
      blocks: [
        { t: 'cmd', text: '/is, /is home, /is upgrade', desc: 'island menu, home teleport, and upgrades' },
        { t: 'cmd', text: '/shop, /sellall, /ah', desc: 'server shop, instant sell-all, and player auction house' },
        { t: 'cmd', text: '/quests, /is level, /is top', desc: 'daily quests, island level, and leaderboard' },
        { t: 'cmd', text: '/is invite <nick>, /is accept', desc: 'co-op island invitations' },
        { t: 'cmd', text: '/is pvp <pos1|pos2|toggle|show>', desc: 'custom island PvP arena zone' },
        { t: 'cmd', text: '/is warps, /is perms', desc: 'public islands directory and guest permissions GUI' },
        { t: 'cmd', text: '/event', desc: 'Happy Hour auto-event every 2h (x2 sell or boosted ore chance for 20m)' },
      ],
    },
  ],
}

// ─── Clasic Shkololo ────────────────────────────────────────────────────────

const classicRu = {
  title: 'Гайд по Clasic Shkololo',
  subtitle: 'Легендарное рофло-выживание без модов для Java 1.8–26.4 и Bedrock — авто-шахта, кейсы, 50 подарков, паркур за VIP и мировые ивенты',
  sections: [
    {
      id: 'about',
      icon: '⚔️',
      title: 'Что такое Clasic Shkololo',
      blocks: [
        { t: 'p', text: 'Clasic Shkololo — драйвовое классическое выживание в духе легендарных серверов с гиперинфляцией, щедрым стартом, 22 привилегиями, кейсами, кланами, свадьбами и живым спавном с мини-играми.' },
        { t: 'ul', items: [
          'Заходи с любой версии Minecraft Java (1.8 – 26.4) и с телефона/консоли (Minecraft Bedrock).',
          'Моды не нужны — всё работает на серверных плагинах.',
          'Приваты территории защищают твой дом и сундуки от гриферов.',
          'Зарплата (/salary) начисляется автоматически каждые 10 минут — от 2 000$ до 10 000 000$.',
          'Общий аккаунт VoidRP и магазин на сайте void-rp.ru/shop с мгновенной выдачей.',
        ] },
      ],
    },
    {
      id: 'join',
      icon: '🔑',
      title: 'Как зайти (Java и Bedrock)',
      blocks: [
        { t: 'h', text: 'С ПК (Java Edition 1.8 – 26.4)' },
        { t: 'ol', items: [
          'Добавь сервер void-rp.ru (попадёшь в Небесный Хаб, где выберешь Clasic Shkololo) или напрямую void-rp.ru:25566.',
          'Через VoidRP Launcher всё ещё проще: выбери Clasic Shkololo и нажми «Играть» (в лаунчере также доступен опциональный клиентский мод схематики BuildPrint).',
        ] },
        { t: 'h', text: 'С телефона / планшета / ПК (Bedrock Edition)' },
        { t: 'ol', items: [
          'Адрес сервера: void-rp.ru',
          'Порт: 19132 (стандартный).',
          'При входе с телефона откроется удобное окошко регистрации/входа — почта не нужна, достаточно придумать пароль от 6 символов.',
          'С ПК регистрация в 1 команду: /reg <пароль> <пароль>, вход: /l <пароль>. Сессия запоминается на 24 часа с твоего IP!',
        ] },
        { t: 'note', text: 'Если ты новичок — сразу включи защиту от PvP командой /pvpprotect! Она действует в первые 3 часа игры.' },
      ],
    },
    {
      id: 'start',
      icon: '🚀',
      title: 'Первые 5 минут на сервере',
      blocks: [
        { t: 'ol', items: [
          'Нажми ПКМ по Компасу в 9-м слоте (или напиши /menu) и забери жирный стартовый набор /kit start (алмазка, меч, яблоки, тотем).',
          'Забери награду за вход командой /daily — 7 дней подряд призы всё круче!',
          'Включи защиту новичка от PvP на 3 часа: /pvpprotect.',
          'Загляни на авто-шахту /warp mine (обновляется каждые 5 минут) и накопи стартовый капитал.',
          'Отправляйся в дикий мир через /rtp (Обычный мир, Ад или Энд) и запривать территорию в 1 клик командой /claim (31×31 от бедрока до неба с подсветкой границ) — или вручную через //wand + /rg claim <имя>.',
        ] },
      ],
    },
    {
      id: 'spawn',
      icon: '🏰',
      title: 'Локации и мини-игры спавна',
      blocks: [
        { t: 'p', text: 'На спавне живёт 18 NPC-персонажей и спрятано море активностей:' },
        { t: 'ul', items: [
          'Авто-шахта (/warp mine) — алмазы, изумруды и золото обновляются каждые 5 минут.',
          'Гранд-Паркур (/warp parkour) — 55 прыжков над всем спавном с чекпоинтами. Награда за прохождение: VIP на 1 день + 15 000$!',
          '50 спрятанных подарков — ищи красные подарочные коробки по всему спавну. За все 50: Легендарный незеритовый сет + 50 000$ + Ключ от Донат-Кейса!',
          'Кейсы (/warp case) — Кейс с привилегиями (все 22 статуса!) и Кейс за голоса (до 2 500 000$ и шанс на Донат-Кейс).',
          'Король горы (/warp pvp) — удерживай вершину столба на PvP-арене и получай +500$ каждые 3 секунды.',
          'Spleef (/warp spleef) — 3-этажная арена с авто-восстановлением и лопатой Эффективность V.',
          'Колизей (/warp mobarena) — волны мобов и Золотой Чемпион.',
          'Лаки-блоки (/warp lucky) — 3 бесплатных Лаки-блока раз в сутки с 12 случайными исходами.',
          'Волшебный пруд (/warp fish), Свадебная церковь (/warp church), Зал Богов (/warp top), Батуты (/warp batut), Кузнец (/warp smith) и Чаровальня (/warp enchant).',
        ] },
      ],
    },
    {
      id: 'events',
      icon: '🔥',
      title: 'Авто-ивенты, экономика и голосование',
      blocks: [
        { t: 'ul', items: [
          'Легендарный Аирдроп и Мировой Босс «Повелитель Бездны» — запускаются каждые 45 минут в диком мире с анонсом координат и BossBar! Проверить активный ивент или таймер: /event.',
          'Чат-игры — каждые 7 минут в чате появляется викторина или быстрый ввод слова за денежную награду.',
          'Торговля — серверный магазин /shop, аукцион игроков /ah и безопасный обмен без обмана /trade <ник>.',
          'Чат — пока онлайн меньше 10 игроков, глобальный чат работает по умолчанию (без «!»); от 10 игроков включается локальный чат [Л] (100 блоков), а для общего чата [Г] ставь «!» в начале сообщения.',
          'Голосование за сервер (void-rp.ru/vote) — за каждый голос на мониторингах выдаётся +250 000$, Ключ от VoteCrate, 3 алмаза и +200 XP.',
        ] },
      ],
    },
    {
      id: 'commands',
      icon: '⌨️',
      title: 'Основные команды',
      blocks: [
        { t: 'cmd', text: '/menu (или Компас в 9-м слоте)', desc: 'главное меню сервера в 1 клик' },
        { t: 'cmd', text: '/reg <пароль> <пароль> / /l <пароль>', desc: 'быстрая регистрация без почты и вход (сессия 24ч)' },
        { t: 'cmd', text: '/kit start', desc: 'жирный стартовый набор' },
        { t: 'cmd', text: '/daily', desc: 'ежедневные награды за вход (7 дней)' },
        { t: 'cmd', text: '/pvpprotect', desc: 'защита новичка от PvP (первые 3 часа)' },
        { t: 'cmd', text: '/rtp', desc: 'случайный телепорт в Обычный мир, Ад или Энд' },
        { t: 'cmd', text: '/claim', desc: 'приват 31×31 вокруг себя в 1 клик (или //wand → /rg claim)' },
        { t: 'cmd', text: '/warp mine, /warp case, /warp parkour', desc: 'авто-шахта, кейсы и гранд-паркур' },
        { t: 'cmd', text: '/event', desc: 'координаты активного Аирдропа / Босса или таймер' },
        { t: 'cmd', text: '/shop, /ah, /trade <ник>', desc: 'магазин, аукцион и безопасный обмен' },
        { t: 'cmd', text: '/salary, /bal', desc: 'ставка зарплаты и текущий баланс' },
        { t: 'cmd', text: '/clan, /marry <ник>', desc: 'кланы и свадьбы' },
        { t: 'cmd', text: '/don', desc: 'просмотр всех 22 привилегий и их прав' },
        { t: 'cmd', text: '/hints', desc: 'включить или выключить подсказки' },
      ],
    },
    {
      id: 'rules',
      icon: '📜',
      title: 'Правила сервера',
      blocks: [
        { t: 'ol', items: [
          'Читы, X-Ray, автокликеры и дюпы строго запрещены — бан навсегда.',
          'Оскорбления игроков и администрации, флуд и реклама — мут или бан.',
          'Обмен ценными вещами проводите через /trade <ник>, чтобы избежать обмана.',
          'Нашли баг — сообщите администрации и получите награду.',
        ] },
      ],
    },
  ],
}

const classicEn = {
  title: 'Clasic Shkololo Guide',
  subtitle: 'Action-packed classic survival for Java 1.8–26.4 & Bedrock — auto-mine, crates, 50 hidden gifts, VIP parkour & world events',
  sections: [
    {
      id: 'about',
      icon: '⚔️',
      title: 'What is Clasic Shkololo',
      blocks: [
        { t: 'p', text: 'Clasic Shkololo is a fast-paced classic survival server with hyper-economy, generous starter kits, 22 ranks, crates, clans, marriages, and a bustling spawn packed with mini-games.' },
        { t: 'ul', items: [
          'Join from Java Edition (1.8 – 26.4) or Bedrock Edition (port 19132) — no mods required.',
          'Land claims (WorldGuard) protect your home and chests.',
          'Automatic salary (/salary) every 10 minutes — from $2,000 up to $10,000,000.',
        ] },
      ],
    },
    {
      id: 'start',
      icon: '🚀',
      title: 'Quick Start & Commands',
      blocks: [
        { t: 'cmd', text: '/menu (or 9th-slot Compass), /kit start, /daily', desc: 'main server menu, starter kit, and 7-day rewards' },
        { t: 'cmd', text: '/reg <pass> <pass> / /l <pass>', desc: 'fast registration without email (native modal on Bedrock, 24h IP session)' },
        { t: 'cmd', text: '/pvpprotect', desc: 'newbie PvP protection during your first 3 hours' },
        { t: 'cmd', text: '/rtp, /claim', desc: 'random wild teleport (Overworld/Nether/End) and 1-click 31×31 land claim' },
        { t: 'cmd', text: '/warp mine, /warp case, /warp parkour', desc: 'auto-mine, crates, and 55-jump parkour for 1-day VIP' },
        { t: 'cmd', text: '/event', desc: 'check active Airdrop / World Boss coordinates or next timer' },
        { t: 'cmd', text: '/shop, /ah, /trade <nick>', desc: 'server shop, auction house, and safe trading' },
        { t: 'cmd', text: '/don, /clan, /marry', desc: 'ranks overview, clans, and marriages' },
      ],
    },
  ],
}

export const serverGuides = {
  origins: { ru: originsRu, en: originsEn },
  skyblock: { ru: skyblockRu, en: skyblockEn },
  classic: { ru: classicRu, en: classicEn },
}

export function hasServerGuide(slug) {
  return !!(slug && serverGuides[slug])
}

export function getServerGuide(slug, locale) {
  const entry = slug && serverGuides[slug]
  if (!entry) return null
  return entry[locale] || entry.ru || entry.en || null
}
