(function () {
    var ctx = $.GetContextPanel();

    // weapon instance of this layout (if hudweaponpanel.xml is aliased to it): hide, nothing else
    if (ctx.id === 'HudWeaponPanel') {
        try { ctx.style.opacity = '0.0'; } catch (e) {}
        return;
    }

    // settings
    var DEBUG = false;
    var AMMO_TICK = 0.016;
    var KILL_TICK = 0.032;
    var MID_TICK = 0.08;
    var SLOW_TICK = 0.25;
    var GAME_STATE_TICK = 1.50;
    var ADOPT_MS = 300;
    var DRAW_ON_UNHIDE = true;
    var CHANGE_LOCK_MS = 300;
    var CIRCLE_BORDER = '3px solid ';
    var NONCOMP_CIRCLE = 'team';
    var COMP_COLORS = { yellow: '#F6D84A', purple: '#B067F0', green: '#2FD060', blue: '#3C8CF0', orange: '#F59D2B' };
    var TEAM_COLORS = { ct: '#96C8FA', t: '#eabe54' };
    var HIDE_NATIVE_SPEC = true;
    var RARITY_MODE = 'skin';
    var MIRROR_HOTKEYS = false;
    var MIRROR_JOIN = false;
    var HIDE_NATIVE_JOIN = true;
    var BOT_AVATAR = '';
    var SPEC_SHOW_STATS = false;
    var SPEC_MIRROR_VISIBILITY = true;

    // kill / ace sound settings
    var PLAY_KILL_SOUNDS = true;
    var KILL_SOUND = 'UIPanorama.kill_doof';
    var ACE_SOUND  = 'UIPanorama.DeathMatchBonusKill';
    var ACE_KILLS  = 5;
    var SOUND_INPUT_SRC = 'MOUSE';

    // fire mode per weapon (definition name without weapon_). Burst-toggle guns use panel classes.
    var FIREMODE = {
        ak47:'full-auto', m4a1:'full-auto', m4a1_silencer:'full-auto', galilar:'full-auto', famas:'full-auto',
        sg556:'full-auto', aug:'full-auto', negev:'full-auto', m249:'full-auto', mac10:'full-auto', mp9:'full-auto',
        mp7:'full-auto', mp5sd:'full-auto', ump45:'full-auto', p90:'full-auto', bizon:'full-auto', cz75a:'full-auto',
        awp:'semi-auto', ssg08:'semi-auto', g3sg1:'semi-auto', scar20:'semi-auto', p250:'semi-auto', tec9:'semi-auto',
        fiveseven:'semi-auto', elite:'semi-auto', deagle:'semi-auto', revolver:'semi-auto', hkp2000:'semi-auto',
        usp_silencer:'semi-auto', glock:'semi-auto', nova:'semi-auto', xm1014:'semi-auto', mag7:'semi-auto',
        sawedoff:'semi-auto', taser:'semi-auto'
    };

    // state
    var cache = {}, rootP = null, weaponP = null, selP = null;
    var srcClip = null, srcTot = null, srcBox = null, dstClip = null, dstTot = null;
    var mainHaP = null;
    var maxSeen = 0, faded = false, lastArmorKey = '';
    var dmgState = -2;
    var tokens = {};
    var ref = null;
    var raw = null;
    var pendingSince = 0;
    var wasHidden = true, started = false;
    var lastChangeAt = 0;
    var mem = [];
    var lastCircle = null, lastIconCt = null, lastIconT = null;
    var lastFire = null, lastKit = null, lastLow = null;
    var specNative = null, specHidden = false, specLast = {};
    var hotkeyShown = false, joinHidden = false;
    var inGame = false, gameStateInitialized = false;
    var lastKillCount = null;

    function rootOf(p) {
        while (p && p.GetParent && p.GetParent()) p = p.GetParent();
        return p;
    }
    function isValidPanel(p) {
        if (!p) return false;
        try { return p.IsValid !== false && (!p.IsValid || p.IsValid()); } catch (e) { return false; }
    }
    function byId(id) {
        var p = cache[id];
        if (p && isValidPanel(p)) return p;
        p = ctx.FindChildTraverse(id);
        if (p) cache[id] = p;
        return p;
    }
    function log(s) {
        if (DEBUG) $.Msg('[PanoramaScript] ' + s);
    }
    function getW(p) {
        if (!p) return 0;
        try { var w = p.actuallayoutwidth; return (typeof w === 'number' && w > 0) ? w : 0; } catch (e) { return 0; }
    }
    function getH(p) {
        if (!p) return 0;
        try { var h = p.actuallayoutheight; return (typeof h === 'number' && h > 0) ? h : 0; } catch (e) { return 0; }
    }
    function sizeStr(p) { return getW(p) + 'x' + getH(p); }

    function triggerSound(soundName) {
        if (!soundName) return;
        try {
            $.DispatchEvent('PlaySoundEffect', soundName, SOUND_INPUT_SRC);
            return;
        } catch (e) {}
        try {
            if (typeof PlaySoundEffect === 'function') {
                PlaySoundEffect(soundName);
            }
        } catch (e2) {}
    }

    function readRoundKills() {
        // kill count comes from the DLL-driven classes (works for every pip type and past 5 kills)
        if (ctx.BHasClass('HUD--NumKills--extra')) return 6;
        for (var i = 5; i >= 1; i--) {
            if (ctx.BHasClass('HUD--NumKills--' + i)) return i;
        }
        return 0;
    }

    var lastFx = false, lastSoundAt = 0, SOUND_LOCK_MS = 120;
    function playKill(prev, kills, why) {
        var now = Date.now();
        if (now - lastSoundAt < SOUND_LOCK_MS) return;
        lastSoundAt = now;
        var hitAce = (prev < ACE_KILLS && kills >= ACE_KILLS);
        if (hitAce && ACE_SOUND) triggerSound(ACE_SOUND);
        if (KILL_SOUND) triggerSound(KILL_SOUND);
        $.Msg('[PanoramaScript] kill sound (' + why + ') kills=' + kills + ' ace=' + hitAce);
    }

    function updateKillSounds() {
        if (!PLAY_KILL_SOUNDS) return;
        var kills = readRoundKills();
        var fx = ctx.BHasClass('HUD--kill-fx');
        if (lastKillCount === null) {
            lastKillCount = kills; lastFx = fx;
            return;
        }
        if (kills < lastKillCount) {
            lastKillCount = kills; lastFx = fx;
            return;
        }
        if (kills > lastKillCount) {
            var prev = lastKillCount;
            lastKillCount = kills; lastFx = fx;
            playKill(prev, kills, 'count');
            return;
        }
        // 6th kill and beyond: count stays at "extra", so use the kill-fx pulse the cpp code fires on every kill.
        if (fx && !lastFx && kills >= 5) playKill(kills, kills, 'fx');
        lastFx = fx;
    }

    function pulsePanel(key, p, cls, holdSec) {
        if (!p) return;
        var k = key + '|' + cls;
        var tok = (tokens[k] = (tokens[k] || 0) + 1);
        var had = false;
        try { had = p.BHasClass(cls); } catch (e) { return; }
        function start() {
            if (tokens[k] !== tok) return;
            try { p.SetHasClass(cls, true); } catch (e) { return; }
            $.Schedule(holdSec, function () {
                if (tokens[k] !== tok) return;
                try { p.SetHasClass(cls, false); } catch (e) {}
            });
        }
        if (!had) { start(); return; }
        try { p.SetHasClass(cls, false); } catch (e) { return; }
        $.Schedule(0.02, start);
    }
    function pulseOne(id, cls, holdSec) {
        var p = byId(id);
        if (p) pulsePanel(id, p, cls, holdSec);
    }
    function evFired()  { pulseOne('CS2AmmoText', 'HUD--weapon--on-fired', 0.12); }
    function evChange() { pulseOne('hud-WPN-main', 'HUD--weapon--on-change', 0.25); }
    function evDamage() {
        pulseOne('HealthBar',      'HUD--health--on-damage', 0.65);
        pulseOne('CS2HealthText',  'HUD--health--on-damage', 0.65);
        pulseOne('CS2HealthLabel', 'HUD--health--on-damage', 0.65);
    }
    function requestChange(why) {
        var now = Date.now();
        if (now - lastChangeAt >= CHANGE_LOCK_MS) {
            lastChangeAt = now;
            evChange();
            log('weapon change anim (' + why + ')');
        }
    }
    function setOpacity(id, v) {
        var p = byId(id);
        if (p && p.style.opacity !== v) p.style.opacity = v;
    }

    function remember(state, max) {
        if (!state || max <= 0) return;
        for (var i = 0; i < mem.length; i++) {
            if (mem[i].c === state.c && mem[i].t === state.t) {
                mem[i].max = max;
                mem.unshift(mem.splice(i, 1)[0]);
                return;
            }
        }
        mem.unshift({ c: state.c, t: state.t, max: max });
        if (mem.length > 8) mem.pop();
    }
    function recall(cur) {
        for (var i = 0; i < mem.length; i++) {
            if (mem[i].c === cur.c && mem[i].t === cur.t) return mem[i].max;
        }
        return 0;
    }
    function classify(cur, r) {
        if (cur.c === r.c && cur.t === r.t) return 'same';
        if (cur.c + cur.t === r.c + r.t) return 'reload';
        if (cur.t === r.t && cur.c < r.c) return 'fired';
        if (cur.c === r.c && cur.t > r.t) return 'pickup';
        if (cur.t === r.t && cur.c > r.c) return 'transient';
        if (cur.c === r.c && cur.t < r.t) return 'transient';
        return 'change';
    }

    function isCompetitiveColorMode() {
        var m = '';
        try { m = String(GameStateAPI.GetGameModeInternalName(false) || '').toLowerCase(); } catch (e) {}
        if (!m) { try { m = String(GameStateAPI.GetGameModeInternalName(true) || '').toLowerCase(); } catch (e) {} }
        return m === 'competitive' || m === 'scrimcomp2v2' || m.indexOf('wingman') >= 0;
    }
    function compColor() {
        try {
            var xuid = '';
            try { xuid = GameStateAPI.GetLocalOrInEyePlayerXuid(); } catch (e2) {}
            if (!xuid) xuid = GameStateAPI.GetLocalPlayerXuid();
            var col = String(GameStateAPI.GetPlayerColor(xuid) || '').toLowerCase().replace(/^\s+|\s+$/g, '');
            if (!col) return '';
            if (COMP_COLORS[col]) return COMP_COLORS[col];
            if (col.charAt(0) === '#' || col.indexOf('rgb') === 0) return col;
        } catch (e) {}
        return '';
    }
    function updateTeamIcons() {
        var a = byId('CTLogo'), b = byId('TLogo');
        if (a && lastIconCt !== TEAM_COLORS.ct) { a.style.washColor = TEAM_COLORS.ct; lastIconCt = TEAM_COLORS.ct; }
        if (b && lastIconT  !== TEAM_COLORS.t)  { b.style.washColor = TEAM_COLORS.t;  lastIconT  = TEAM_COLORS.t; }
    }
    function updateCircle() {
        var el = byId('JsCenterCircle');
        if (!el) return;
        var col = '';
        if (isCompetitiveColorMode()) col = compColor();
        if (!col && NONCOMP_CIRCLE === 'team') {
            col = ctx.BHasClass('HUD--team--ct') ? TEAM_COLORS.ct : (ctx.BHasClass('HUD--team--terrorist') ? TEAM_COLORS.t : '');
        }
        if (col !== lastCircle) {
            lastCircle = col;
            el.style.border = col ? (CIRCLE_BORDER + col) : '';
            log('circle colour = ' + (col || '(css default)'));
        }
    }

    function weaponDefName() {
        try {
            var xuid = GameStateAPI.GetLocalOrInEyePlayerXuid();
            var id = GameStateAPI.GetPlayerActiveWeaponItemId(xuid);
            if (!id) return '';
            return String(InventoryAPI.GetItemDefinitionName(id) || '').toLowerCase().replace(/^weapon_/, '');
        } catch (e) { return ''; }
    }
    function updateFireMode(noAmmoBlock) {
        var mode = '';
        var w = weaponP;
        if (w && !noAmmoBlock && !w.BHasClass('WeaponPanel--Simple')) {
            if (w.BHasClass('WeaponPanel--HasAltFireMode')) {
                var bi = byId('AmmoBurstIcons') || w.FindChildTraverse('AmmoBurstIcons');
                mode = (bi && bi.BHasClass('Ammo__Burst--Burst')) ? 'burst' : 'single';
            } else {
                mode = FIREMODE[weaponDefName()] || '';
            }
        }
        if (mode !== lastFire) {
            lastFire = mode;
            var names = ['single', 'burst', 'semi-auto', 'full-auto'];
            for (var i = 0; i < names.length; i++) ctx.SetHasClass('HUD--weapon--' + names[i], names[i] === mode);
            log('fire mode = ' + (mode || '(none)') + ' [' + weaponDefName() + ']');
        }
    }

    function updateKit() {
        if (!isValidPanel(selP) && rootP) selP = rootP.FindChildTraverse('HudWeaponSelection');
        var src = weaponP ? weaponP.FindChildTraverse('DefuseIcon') : null;
        var dst = selP ? selP.FindChildTraverse('DefuseIcon') : null;
        if (!src || !dst) return;
        var has = src.BHasClass('WeaponPanelTop__Icon--Show') || !src.BHasClass('hidden');
        if (has === lastKit) return;
        var first = (lastKit === null);
        lastKit = has;
        var row = dst.GetParent();
        dst.style.visibility = has ? 'visible' : 'collapse';
        if (row) row.style.visibility = has ? 'visible' : 'collapse';
        dst.SetHasClass('HUD--has-kit', has);
        if (row) row.SetHasClass('HUD--has-kit', has);
        if (has && !first) pulsePanel('kit', dst, 'HUD--has-kit--on-pickup', 0.8);
        log('defuse kit = ' + has);
    }

    function escHtml(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    function rarityColor(id) {
        var c = '';
        try { c = String(InventoryAPI.GetItemRarityColor(id) || '').replace(/^\s+|\s+$/g, ''); } catch (e) { return ''; }
        if (!c) return '';
        var m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(c);
        if (m) {
            var h = '#';
            for (var i = 1; i <= 3; i++) {
                var v = Math.max(0, Math.min(255, parseInt(m[i], 10))).toString(16);
                h += (v.length < 2 ? '0' : '') + v;
            }
            return h;
        }
        if (/^[0-9a-f]{6}$/i.test(c)) return '#' + c;
        if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c)) return c.substr(0, 7);
        if (/^#[0-9a-f]{3}$/i.test(c)) return c;
        return '';
    }
    function weaponHtml(name, id) {
        var col = (RARITY_MODE === 'off') ? '' : rarityColor(id);
        if (!col) return escHtml(name);
        if (RARITY_MODE === 'all') return "<font color='" + col + "'>" + escHtml(name) + '</font>';
        var k = name.indexOf(' | ');
        if (k < 0) return "<font color='" + col + "'>" + escHtml(name) + '</font>';
        return escHtml(name.substr(0, k + 3)) + "<font color='" + col + "'>" + escHtml(name.substr(k + 3)) + '</font>';
    }

    function insideCtx(p) {
        while (p) {
            if (p === ctx) return true;
            try { p = p.GetParent(); } catch (e) { return false; }
        }
        return false;
    }
    function chainVisible(p) {
        while (p) {
            try { if (p.visible === false) return false; p = p.GetParent(); } catch (e) { break; }
        }
        return true;
    }
    function findNativeSpec() {
        if (specNative && isValidPanel(specNative)) return specNative;
        specNative = null;
        specHidden = false;
        specLast = {};
        if (!rootP) return null;
        var list = [];
        try { list = rootP.FindChildrenWithClassTraverse('HudSpecplayerRoot') || []; } catch (e) {}
        for (var i = 0; i < list.length; i++) {
            if (!insideCtx(list[i])) { specNative = list[i]; break; }
        }
        if (!specNative) {
            var ids = ['HudSpecPlayer', 'HudSpecplayer'];
            for (var k = 0; k < ids.length && !specNative; k++) {
                var p = null;
                try { p = rootP.FindChildTraverse(ids[k]); } catch (e) {}
                if (p && !insideCtx(p)) specNative = p;
            }
        }
        if (specNative) log('native spec panel found: ' + specNative.id);
        return specNative;
    }
    function mirrorText(key, src, dst, numeric, fallback) {
        if (!src || !dst) return;
        var s = '';
        try { s = String(src.text); } catch (e) { return; }
        var bad = (s === 'undefined' || s === 'null' || /^#/.test(s) || /\{[a-z]+:/i.test(s));
        if (!bad && numeric && !/^[\d.,%\-\s\/]+$/.test(s)) bad = true;
        if (bad) {
            if (fallback !== undefined && specLast[key] !== fallback) { specLast[key] = fallback; dst.text = fallback; }
            return;
        }
        if (specLast[key] === s) return;
        specLast[key] = s;
        dst.text = s;
    }
    function mirrorVisible(key, src, dst) {
        if (!src || !dst) return;
        var v = chainVisible(src);
        if (specLast[key] === v) return;
        specLast[key] = v;
        dst.visible = v;
    }

    var HOTKEYS = ['ControlBot', 'XRay', 'CancelReplay', 'Arrows_Prev', 'Arrows', 'Camera', 'Map', 'CameramanOn', 'DirectorOn', 'ReplayLastKill'];
    function resolveText(p) {
        var s = '';
        try { s = String(p.text); } catch (e) { return ''; }
        if (s === 'undefined' || s === 'null') return '';
        if (/^#/.test(s)) {
            var t = s;
            try { t = String($.Localize(s, p)); } catch (e2) { t = s; }
            if (/^#/.test(t)) { try { t = String($.Localize(s)); } catch (e3) {} }
            if (!specLast['rt_' + s]) { specLast['rt_' + s] = 1; log('resolveText ' + s + ' -> ' + t); }
            if (/^#/.test(t) || /\{[a-z]+:/i.test(t)) return '';
            s = t;
        }
        return s;
    }
    function updateHotkeys(nat) {
        var any = false;
        for (var i = 0; i < HOTKEYS.length; i++) {
            var id = HOTKEYS[i];
            var src = nat.FindChildTraverse('HotKey_' + id), dst = byId('CS2HotKey_' + id);
            if (!src || !dst) continue;
            var vis = chainVisible(src);
            var txt = vis ? resolveText(src) : '';
            var show = vis && txt !== '';
            if (show) {
                any = true;
                if (specLast['hk' + id] !== txt) { specLast['hk' + id] = txt; dst.text = txt; }
            }
            if (specLast['hkv' + id] !== show) { specLast['hkv' + id] = show; dst.visible = show; }
        }
        if (any) hotkeyShown = true;
        if (HIDE_NATIVE_SPEC && hotkeyShown && !specLast.hkHidden) {
            var cont = nat.FindChildTraverse('HotKeyLabelContainer');
            if (cont) { cont.style.opacity = '0.0'; specLast.hkHidden = true; }
        }
    }
    function hasCls(p, c) {
        try { return !!p && p.BHasClass(c); } catch (e) { return false; }
    }
    function updateJoin() {
        var dst = byId('CS2JoinText'); if (!dst || !rootP) return;
        var par = rootP.FindChildTraverse('JoinPanelParent'); if (!par) return;
        var pn = rootP.FindChildTraverse('JoinPanelBot'), lb = rootP.FindChildTraverse('JoinTextBot');
        if (!pn || !lb) return;
        var jr = null; try { jr = par.GetParent(); } catch (e) {}
        if (HIDE_NATIVE_JOIN && !joinHidden) {
            par.style.opacity = '0.0';
            if (jr) jr.style.opacity = '0.0';
            joinHidden = true;
        }
        var chain = [par, pn, jr], fin = false, fout = false;
        for (var i = 0; i < chain.length; i++) {
            if (hasCls(chain[i], 'JoinPanel--Animate-FadeIn')) fin = true;
            if (hasCls(chain[i], 'JoinPanel--Animate-FadeOut')) fout = true;
        }
        var w = getW(pn);
        var vis = chainVisible(pn) && w > 0;
        var txt = resolveText(lb);
        var botOk = true;
        try { var xu = GameStateAPI.GetLocalOrInEyePlayerXuid(); if (xu) botOk = !!GameStateAPI.IsFakePlayer(xu); } catch (e) {}
        var spectating = specLast.vis_bg === true;
        var animOk = fin || !fout;
        var show = vis && txt !== '' && botOk && !spectating && animOk;
        if (show && specLast.join !== txt) { specLast.join = txt; dst.text = txt; }
        if (specLast.joinOn !== show) { specLast.joinOn = show; dst.visible = show; dst.SetHasClass('CS2Join--show', show); }
    }

    function updateSpec() {
        var nat = findNativeSpec();
        if (!nat) {
            ctx.SetHasClass('HUD--spec-bar', false);
            ctx.SetHasClass('HUD--spec-avatar', false);
            return;
        }

        var nStats = nat.FindChildTraverse('HudSpecplayer__Stats');
        var nDmgT  = nat.FindChildTraverse('Stat_DamageTaken');
        var nDmgG  = nat.FindChildTraverse('Stat_DamageGiven');

        if (HIDE_NATIVE_SPEC && !specHidden) {
            var cont = [];
            try { cont = nat.FindChildrenWithClassTraverse('HudSpecplayerContainer') || []; } catch (e) {}
            var parts = [nStats, nDmgT, nDmgG];
            for (var i = 0; i < cont.length; i++) parts.push(cont[i]);
            for (var j2 = 0; j2 < parts.length; j2++) {
                var hp = parts[j2];
                if (!hp || hp.__CS2hid) continue;
                try {
                    hp.style.opacity = '0.0';
                    if (!SPEC_SHOW_STATS && j2 < 3) hp.style.visibility = 'collapse';
                    hp.__CS2hid = true;
                } catch (e) {}
            }
            specHidden = true;
        }

        if (SPEC_MIRROR_VISIBILITY) {
            mirrorVisible('vis_bg',       nat,    byId('jsHudSpecplayer__Bg'));
            mirrorVisible('vis_avatar',   nat,    byId('HudSpecplayer__Avatar'));
            if (SPEC_SHOW_STATS) {
                mirrorVisible('vis_stats', nStats, byId('HudSpecplayer__Stats'));
                mirrorVisible('vis_dmgT',  nDmgT,  byId('Stat_DamageTaken'));
                mirrorVisible('vis_dmgG',  nDmgG,  byId('Stat_DamageGiven'));
            } else if (!specLast.statsOff) {
                specLast.statsOff = true;
                var ids = ['HudSpecplayer__Stats', 'Stat_DamageTaken', 'Stat_DamageGiven'];
                for (var si = 0; si < ids.length; si++) { var sp = byId(ids[si]); if (sp) sp.visible = false; }
            }
        }

        ctx.SetHasClass('HUD--spec-bar', specLast.vis_bg === true);
        ctx.SetHasClass('HUD--spec-avatar', specLast.vis_avatar === true);

        if (MIRROR_HOTKEYS) { try { updateHotkeys(nat); } catch (e) {} }

        var nName = null;
        try { var nn = nat.FindChildrenWithClassTraverse('HudSpecplayer__player-name'); nName = nn && nn[0]; } catch (e) {}
        mirrorText('name', nName, byId('CS2SpecName'));

        var xu = '';
        try { xu = GameStateAPI.GetLocalOrInEyePlayerXuid(); } catch (e) {}
        var clan = '';
        try { clan = String(GameStateAPI.GetPlayerClanTag(xu) || ''); } catch (e) {}
        var cl = byId('CS2SpecClan');
        if (cl && specLast.clan !== clan) { specLast.clan = clan; cl.text = clan; }

        var wn = '', wid = 0;
        try { wid = GameStateAPI.GetPlayerActiveWeaponItemId(xu); if (wid) wn = String(InventoryAPI.GetItemName(wid) || ''); } catch (e) {}
        var wl = byId('WeaponNameLabel');
        if (wn) {
            var whtml = weaponHtml(wn, wid);
            if (wl && specLast.weapon !== whtml) { specLast.weapon = whtml; wl.text = whtml; }
        } else {
            mirrorText('weapon', nat.FindChildTraverse('WeaponName'), wl);
        }

        mirrorText('dmgT', nDmgT, byId('Stat_DamageTaken'));
        mirrorText('dmgG', nDmgG, byId('Stat_DamageGiven'));

        for (var x = 1; x <= 5; x++) {
            mirrorText('hx' + x, nat.FindChildTraverse('Stat_HeadX_' + x), byId('Stat_HeadX_' + x));
            mirrorText('nx' + x, nat.FindChildTraverse('Stat_NumX_' + x),  byId('Stat_NumX_' + x));
        }
        var nNums = null;
        try { var nl = nat.FindChildrenWithClassTraverse('HudSpecplayer__Stats_Numbers'); nNums = nl && nl[0]; } catch (e) {}
        var dNums = byId('CS2SpecStatNumbers');
        if (nNums && dNums) {
            var cnt = Math.min(6, nNums.GetChildCount(), dNums.GetChildCount());
            for (var q = 0; q < cnt; q++) mirrorText('num' + q, nNums.GetChild(q), dNums.GetChild(q), true);
            if (nNums.GetChildCount() > 4) mirrorText('adr', nNums.GetChild(4), byId('CS2SpecAdr'), true, '-');
        }

        var da = byId('PlayerAvatar');
        if (da) {
            var xuid = '';
            try { xuid = GameStateAPI.GetLocalOrInEyePlayerXuid(); } catch (e) {}
            if (!xuid) { try { var sa = nat.FindChildTraverse('PlayerAvatar'); xuid = sa ? sa.steamid : ''; } catch (e) {} }
            var isBot = false;
            try { if (xuid) isBot = !!GameStateAPI.IsFakePlayer(xuid); } catch (e) {}
            if (specLast.bot !== isBot) {
                specLast.bot = isBot;
                var dfl = byId('PlayerAvatarDefault');
                if (dfl) { try { dfl.SetImage(isBot ? BOT_AVATAR : ''); } catch (e4) {} }
                da.visible = !isBot;
            }
            if (xuid && specLast.avatar !== xuid) {
                specLast.avatar = xuid;
                da.steamid = xuid;
                da.visible = !isBot;
            }
        }
    }

    function checkInGame() {
        try {
            var st = GameInterfaceAPI.GetGameUIState();
            var u = String(st).toUpperCase();
            if (u.indexOf('INGAME') >= 0) return true;
            if (u.indexOf('MAINMENU') >= 0) return false;
            if (st === 1) return false;
            if (st === 2) return true;
        } catch (e) {}
        try { return !!GameStateAPI.IsConnectedOrConnectingToServer(); } catch (e2) {}
        return true;
    }

    function resetState() {
        cache = {};
        rootP = null; weaponP = null; selP = null;
        srcClip = null; srcTot = null; srcBox = null; dstClip = null; dstTot = null;
        mainHaP = null;
        maxSeen = 0; faded = false; lastArmorKey = ''; dmgState = -2;
        ref = null; raw = null; pendingSince = 0; wasHidden = true; started = false;
        lastLow = null; lastCircle = null; lastIconCt = null; lastIconT = null;
        lastFire = null; lastKit = null; lastKillCount = null; lastFx = false;
        specNative = null; specHidden = false; specLast = {};
        joinHidden = false;
    }

    function refreshRefs() {
        if (!isValidPanel(rootP)) rootP = rootOf(ctx);
        if (!isValidPanel(weaponP) && rootP) {
            weaponP = rootP.FindChildTraverse('HudWeaponPanel');
            srcClip = weaponP ? weaponP.FindChildTraverse('AmmoTextClip')  : null;
            srcTot  = weaponP ? weaponP.FindChildTraverse('AmmoTextTotal') : null;
            srcBox  = weaponP ? weaponP.FindChildTraverse('AmmoContent')   : null;
            if (weaponP && !faded) {
                weaponP.style.opacity = '0.0';
                faded = true;
            }
        }
        if (!isValidPanel(dstClip)) dstClip = byId('CS2AmmoClip');
        if (!isValidPanel(dstTot))  dstTot  = byId('CS2AmmoReserve');
        if (!isValidPanel(mainHaP)) mainHaP = byId('hud-HA-main');
    }

    function updateArmorAndHealth() {
        var hasArmor  = ctx.BHasClass('HUD--has-armor');
        var hasHelmet = ctx.BHasClass('HUD--has-helmet');
        var hasHeavy  = ctx.BHasClass('HUD--has-heavyassaultsuit');
        var showHeavy  = hasHeavy;
        var showHelmet = !hasHeavy && hasHelmet;
        var showArmor  = !hasHeavy && !hasHelmet && hasArmor;
        var armorKey = (showHeavy ? 'H' : '') + (showHelmet ? 'h' : '') + (showArmor ? 'a' : '') + (hasArmor ? '1' : '0');
        if (armorKey !== lastArmorKey) {
            lastArmorKey = armorKey;
            setOpacity('CS2IconHeavy',  showHeavy  ? '1.0' : '0.0');
            setOpacity('CS2IconHelmet', showHelmet ? '1.0' : '0.0');
            setOpacity('CS2IconArmor',  showArmor  ? '1.0' : '0.0');
            if (mainHaP) {
                mainHaP.SetHasClass('HUD--has-armor', hasArmor);
                mainHaP.SetHasClass('HUD--has-helmet', showHelmet);
                mainHaP.SetHasClass('HUD--has-heavyassaultsuit', hasHeavy);
            }
        }

        var lowHp = ctx.BHasClass('HUD--evt-health-low');
        if (lowHp !== lastLow) {
            lastLow = lowHp;
            if (mainHaP) mainHaP.SetHasClass('HUD--health--low', lowHp);
        }
    }

    function ammoTick() {
        if (!inGame) {
            $.Schedule(AMMO_TICK, ammoTick);
            return;
        }

        try {
            if (!srcClip || !srcTot || !dstClip || !dstTot) refreshRefs();
            var now = Date.now();

            var d = -1;
            for (var i = 0; i < 4; i++) {
                if (ctx.BHasClass('HUD--evt-dmg-' + i)) { d = i; break; }
            }
            if (dmgState === -2) dmgState = d;
            else if (d !== -1 && d !== dmgState) { dmgState = d; evDamage(); }

            if (srcClip && srcTot && dstClip && dstTot) {
                var hidden = false;
                if (srcBox) {
                    if (srcBox.visible === false) hidden = true;
                    if (srcBox.BHasClass('Ammo--Hidden')) hidden = true;
                }
                if (weaponP && weaponP.BHasClass('WeaponPanel--Hidden')) hidden = true;

                var c = hidden ? '' : String(srcClip.text);
                var t = hidden ? '' : String(srcTot.text);
                c = c.replace(/^[\s\/]+|\s+$/g, '');
                t = t.replace(/^[\s\/]+|\s+$/g, '');
                if (c === '-1') c = '';
                if (t === '-1') t = '';

                if (dstClip.text !== c) dstClip.text = c;
                if (dstTot.text  !== t) dstTot.text  = t;

                var none = (c === '');
                var one  = (!none && t === '');
                ctx.SetHasClass('HUD--holding-0ammo', none);
                ctx.SetHasClass('HUD--holding-1ammo', one);

                var n = parseInt(c, 10), tot = parseInt(t, 10);

                if (none || isNaN(n)) {
                    if (!wasHidden && ref) remember(ref, maxSeen);
                    wasHidden = true; maxSeen = 0; raw = null; pendingSince = 0;
                } else {
                    var cur = { c: n, t: isNaN(tot) ? 0 : tot };
                    if (wasHidden) {
                        if (started && DRAW_ON_UNHIDE) requestChange('unhide ' + cur.c + '/' + cur.t);
                        ref = cur; maxSeen = recall(cur) || cur.c; pendingSince = 0; wasHidden = false; raw = cur;
                    } else {
                        var changed = !raw || raw.c !== cur.c || raw.t !== cur.t;
                        if (changed) {
                            var kind = classify(cur, ref);
                            if (kind === 'fired') { evFired(); ref = cur; pendingSince = 0; }
                            else if (kind === 'change') {
                                remember(ref, maxSeen);
                                requestChange('jump ' + ref.c + '/' + ref.t + ' -> ' + cur.c + '/' + cur.t);
                                ref = cur; pendingSince = 0;
                                maxSeen = recall(cur) || cur.c;
                            }
                            else if (kind === 'transient') { pendingSince = now; }
                            else { ref = cur; pendingSince = 0; }
                        } else if (pendingSince && now - pendingSince >= ADOPT_MS) {
                            ref = cur; pendingSince = 0;
                        }
                        raw = cur;
                    }
                    if (n > maxSeen) maxSeen = n;
                    started = true;
                }

                ctx.SetHasClass('HUD--ammo-clip--low',
                    !none && !isNaN(n) && maxSeen > 0 && n * 100 <= maxSeen * 30);
            }
        } catch (e) {
            cache = {};
            rootP = null; weaponP = null; selP = null;
            srcClip = null; srcTot = null; srcBox = null; dstClip = null; dstTot = null;
            mainHaP = null;
        }

        $.Schedule(AMMO_TICK, ammoTick);
    }

    function killTick() {
        if (!inGame) {
            $.Schedule(KILL_TICK, killTick);
            return;
        }
        try {
            updateKillSounds();
        } catch (e) {}
        $.Schedule(KILL_TICK, killTick);
    }

    function midTick() {
        if (!inGame) {
            $.Schedule(MID_TICK, midTick);
            return;
        }
        try {
            refreshRefs();
            updateArmorAndHealth();
        } catch (e) {}
        $.Schedule(MID_TICK, midTick);
    }

    function slowTick() {
        if (!inGame) {
            $.Schedule(SLOW_TICK, slowTick);
            return;
        }
        try {
            refreshRefs();
            updateCircle();
            updateTeamIcons();
            updateFireMode(ctx.BHasClass('HUD--holding-0ammo'));
            updateKit();
            updateSpec();
            if (MIRROR_JOIN) updateJoin();
        } catch (e) {
            specNative = null;
        }
        $.Schedule(SLOW_TICK, slowTick);
    }

    function gameStateTick() {
        var nextInGame = checkInGame();
        if (!gameStateInitialized || nextInGame !== inGame) {
            inGame = nextInGame;
            gameStateInitialized = true;
            if (inGame) resetState();
            log('ui state ingame = ' + inGame);
        }
        $.Schedule(GAME_STATE_TICK, gameStateTick);
    }

    gameStateTick();
    ammoTick();
    killTick();
    midTick();
    slowTick();
})();