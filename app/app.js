/*
 * Antho Hub - V0 (diagnostic)
 * Objectif : verifier sur la TV ce qui est possible avant de construire la vraie interface.
 *  1. Les touches de la telecommande sont-elles captees ?
 *  2. L'API tizen est-elle accessible depuis la page ? Sinon, via le service (port 8099) ?
 *  3. Peut-on lancer TizenTube depuis le hub (via le WebSocket de TizenBrew, port 8081) ?
 *  4. Peut-on lancer Twitch / Orange TV (applis officielles) ?
 * Ecrit en ES5 pour rester compatible avec tous les moteurs Tizen.
 */
(function () {
    'use strict';

    var SERVICE = 'http://127.0.0.1:8099';
    var TB_WS = 'ws://127.0.0.1:8081';
    var EV = { GetModules: 4, LaunchModule: 5, Error: 8 };

    var KEYS = {
        13: 'OK', 37: 'Gauche', 38: 'Haut', 39: 'Droite', 40: 'Bas',
        10009: 'Retour', 10182: 'Exit', 403: 'Rouge', 404: 'Vert', 405: 'Jaune', 406: 'Bleu',
        10252: 'Lecture/Pause', 415: 'Lecture', 19: 'Pause'
    };

    // Icones generiques (pas de logos de marque)
    var ICON = {
        play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
        live: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M7.05 7.05l1.41 1.41a5 5 0 0 0 0 7.08l-1.41 1.41a7 7 0 0 1 0-9.9zm9.9 0a7 7 0 0 1 0 9.9l-1.41-1.41a5 5 0 0 0 0-7.08l1.41-1.41zM4.22 4.22l1.42 1.42a9 9 0 0 0 0 12.72l-1.42 1.42a11 11 0 0 1 0-15.56zm15.56 0a11 11 0 0 1 0 15.56l-1.42-1.42a9 9 0 0 0 0-12.72l1.42-1.42z"/></svg>',
        tv: '<svg viewBox="0 0 24 24"><path d="M3 5h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-6v2h3v2H6v-2h3v-2H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2v9h16V7H4z"/></svg>',
        grid: '<svg viewBox="0 0 24 24"><path d="M4 4h6v6H4V4zm10 0h6v6h-6V4zM4 14h6v6H4v-6zm10 0h6v6h-6v-6z"/></svg>',
        refresh: '<svg viewBox="0 0 24 24"><path d="M12 4a8 8 0 0 1 7.4 5H17v2h6V5h-2v2.3A10 10 0 1 0 22 12h-2a8 8 0 1 1-8-8z"/></svg>',
        info: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1 8v7h2v-7h-2zm0-3v2h2V7h-2z"/></svg>',
        power: '<svg viewBox="0 0 24 24"><path d="M11 2h2v10h-2V2zm-4.2 3.3 1.4 1.4A6.5 6.5 0 1 0 15.8 6.7l1.4-1.4A8.5 8.5 0 1 1 6.8 5.3z"/></svg>'
    };

    // Deux rangees : grandes cartes, puis boutons secondaires
    var ROWS = [
        [
            { id: 'youtube', label: 'YouTube', sub: 'Sans pub · TizenTube', cls: 'yt', icon: 'play' },
            { id: 'twitch', label: 'Twitch', sub: 'Appli officielle', cls: 'tw', icon: 'live' },
            { id: 'orange', label: 'Orange TV', sub: 'Chaînes et matchs', cls: 'or', icon: 'tv' }
        ],
        [
            { id: 'apps', label: 'Applis installées', icon: 'grid' },
            { id: 'retest', label: 'Relancer les tests', icon: 'refresh' },
            { id: 'diag', label: 'Diagnostic', icon: 'info' },
            { id: 'exit', label: 'Quitter', icon: 'power' }
        ]
    ];
    var pos = { r: 0, c: 0 };
    var drawerOpen = false;
    var status = { page: 'wait', service: 'wait', ws: 'wait' };

    var appsOpen = false;
    var appsList = [];
    var appsIdx = 0;
    var keyHistory = [];

    // ---------- utilitaires ----------
    function $(id) { return document.getElementById(id); }

    function log(msg) {
        var el = $('log');
        var t = new Date();
        var line = pad(t.getHours()) + ':' + pad(t.getMinutes()) + ':' + pad(t.getSeconds()) + '  ' + msg;
        el.textContent = line + '\n' + el.textContent.split('\n').slice(0, 14).join('\n');
    }

    function pad(n) { return (n < 10 ? '0' : '') + n; }

    function setDiag(id, text, state) {
        var el = $(id);
        el.textContent = text;
        el.className = state || '';
        var key = { 'd-page': 'page', 'd-service': 'service', 'd-ws': 'ws' }[id];
        if (key) { status[key] = state; renderStatus(); }
    }

    function getJSON(url, cb) {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.timeout = 6000;
        xhr.onload = function () {
            var data = null;
            try { data = JSON.parse(xhr.responseText); } catch (e) { return cb('JSON invalide (' + xhr.status + ')'); }
            if (data && data.ok === false) return cb(data.error || 'erreur', data);
            cb(null, data);
        };
        xhr.onerror = function () { cb('injoignable'); };
        xhr.ontimeout = function () { cb('délai dépassé'); };
        xhr.send();
    }

    function pageHasTizen() {
        return typeof window.tizen !== 'undefined' && window.tizen && window.tizen.application;
    }

    // ---------- rendu ----------
    function renderTiles() {
        var html = '';
        var cards = ROWS[0];
        for (var i = 0; i < cards.length; i++) {
            var t = cards[i];
            html += '<div class="card ' + t.cls + (pos.r === 0 && pos.c === i ? ' focus' : '') + '">' +
                '<div class="icon">' + ICON[t.icon] + '</div>' +
                '<div><div class="title">' + t.label + '</div><div class="sub">' + t.sub + '</div></div></div>';
        }
        $('cards').innerHTML = html;

        html = '';
        var pills = ROWS[1];
        for (var j = 0; j < pills.length; j++) {
            html += '<div class="pill' + (pos.r === 1 && pos.c === j ? ' focus' : '') + '">' + ICON[pills[j].icon] + '<span>' + pills[j].label + '</span></div>';
        }
        $('pills').innerHTML = html;
    }

    function renderStatus() {
        var labels = { page: 'API page', service: 'Service', ws: 'TizenBrew' };
        var html = '';
        for (var k in labels) html += '<span><i class="dot ' + status[k] + '"></i>' + labels[k] + '</span>';
        $('status').innerHTML = html;
    }

    var toastTimer = null;
    function toast(msg) {
        var el = $('toast');
        el.textContent = msg;
        el.className = 'toast';
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.className = 'toast hidden'; }, 3500);
    }

    function toggleDrawer() {
        drawerOpen = !drawerOpen;
        $('drawer').className = 'drawer' + (drawerOpen ? ' open' : '');
    }

    function renderApps() {
        var html = '';
        var start = Math.max(0, appsIdx - 8);
        var slice = appsList.slice(start, start + 18);
        for (var i = 0; i < slice.length; i++) {
            var a = slice[i];
            html += '<li class="' + (start + i === appsIdx ? 'focus' : '') + '"><span>' + escapeHtml(a.name || '(sans nom)') +
                '</span><span class="id">' + escapeHtml(a.id) + '</span></li>';
        }
        $('apps-list').innerHTML = html || '<li>Aucune application trouvée.</li>';
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
    }

    var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
    var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    function tick() {
        var d = new Date();
        var h = d.getHours();
        $('clock').textContent = pad(h) + ':' + pad(d.getMinutes());
        $('greet').textContent = (h >= 18 || h < 5 ? 'Bonsoir' : 'Bonjour') + ' Antho';
        $('date').textContent = JOURS[d.getDay()] + ' ' + d.getDate() + ' ' + MOIS[d.getMonth()];
    }

    // ---------- tests ----------
    function runTests() {
        setDiag('d-ua', navigator.userAgent, 'small');

        if (pageHasTizen()) {
            var self = '';
            try { self = ' (' + tizen.application.getCurrentApplication().appInfo.id + ')'; } catch (e) { self = ' (appInfo refusé)'; }
            setDiag('d-page', 'oui' + self, 'ok');
        } else {
            setDiag('d-page', 'non', 'ko');
        }

        setDiag('d-service', 'test…', 'wait');
        setDiag('d-svc-tizen', 'test…', 'wait');
        pingService(0);
        testWs();
    }

    // Le service peut mettre quelques secondes a demarrer (telechargement depuis jsDelivr).
    function pingService(attempt) {
        getJSON(SERVICE + '/ping', function (err, data) {
            if (err) {
                if (attempt < 8) return setTimeout(function () { pingService(attempt + 1); }, 1500);
                setDiag('d-service', 'non (' + err + ')', 'ko');
                setDiag('d-svc-tizen', '—', 'ko');
                return log('Service injoignable : ' + err);
            }
            setDiag('d-service', 'oui · Node ' + data.node, 'ok');
            setDiag('d-svc-tizen', data.tizen ? 'oui' + (data.self ? ' (' + data.self + ')' : '') : 'non', data.tizen ? 'ok' : 'ko');
            log('Service OK : ' + JSON.stringify(data));
        });
    }

    function testWs() {
        setDiag('d-ws', 'test…', 'wait');
        tbRequestModules(function (err, modules) {
            if (err) { setDiag('d-ws', 'non (' + err + ')', 'ko'); return log('WebSocket TizenBrew : ' + err); }
            setDiag('d-ws', 'oui · ' + modules.length + ' module(s)', 'ok');
            log('Modules : ' + modules.map(function (m) { return m.fullName; }).join(', '));
        });
    }

    // ---------- TizenBrew (lancer TizenTube) ----------
    function tbRequestModules(cb, keepSocket) {
        var ws;
        var done = false;
        try { ws = new WebSocket(TB_WS); } catch (e) { return cb('WebSocket impossible : ' + e.message); }
        var timer = setTimeout(function () { finish('délai dépassé'); }, 15000);

        function finish(err, modules) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            if (!keepSocket || err) { try { ws.close(); } catch (e) { } }
            cb(err, modules, ws);
        }

        ws.onopen = function () { ws.send(JSON.stringify({ type: EV.GetModules, payload: true })); };
        ws.onerror = function () { finish('connexion refusée'); };
        ws.onmessage = function (ev) {
            var msg;
            try { msg = JSON.parse(ev.data); } catch (e) { return; }
            if (msg.type === EV.GetModules && msg.payload && msg.payload.length !== undefined) finish(null, msg.payload);
            // Les autres messages (evenements en file d'attente) sont ignores.
        };
    }

    function launchTizenTube() {
        log('Lancement de TizenTube…');
        tbRequestModules(function (err, modules, ws) {
            if (err) { toast('TizenTube : échec (voir Diagnostic)'); return log('Échec TizenTube : ' + err); }
            var mod = null;
            for (var i = 0; i < modules.length; i++) {
                if (/tizentube/i.test(modules[i].fullName) && modules[i].packageType === 'mods') { mod = modules[i]; break; }
            }
            if (!mod) { ws.close(); return log('Module TizenTube introuvable dans TizenBrew.'); }

            // Meme sequence que l'interface TizenBrew : enregistrer les touches, prevenir le service, naviguer.
            if (pageHasTizen() && tizen.tvinputdevice) {
                for (var k = 0; k < mod.keys.length; k++) { try { tizen.tvinputdevice.registerKey(mod.keys[k]); } catch (e) { } }
            }
            ws.send(JSON.stringify({ type: EV.LaunchModule, payload: mod }));
            log('Module : ' + mod.fullName + ' → ' + mod.appPath);
            setTimeout(function () { location.href = mod.appPath; }, 400);
        }, true);
    }

    // ---------- applis officielles ----------
    function fetchApps(cb) {
        if (pageHasTizen()) {
            try {
                return tizen.application.getAppsInfo(function (list) {
                    var out = [];
                    for (var i = 0; i < list.length; i++) out.push({ id: list[i].id, name: list[i].name, show: list[i].show });
                    cb(null, out, 'page');
                }, function (e) { fetchAppsViaService(cb, 'page: ' + e.message); });
            } catch (e) { return fetchAppsViaService(cb, 'page: ' + e.message); }
        }
        fetchAppsViaService(cb);
    }

    function fetchAppsViaService(cb, prevErr) {
        getJSON(SERVICE + '/apps', function (err, data) {
            if (err) return cb((prevErr ? prevErr + ' / ' : '') + 'service: ' + err);
            cb(null, data.apps, 'service');
        });
    }

    function launchApp(id) {
        log('Lancement de ' + id + '…');
        if (pageHasTizen()) {
            try {
                return tizen.application.launch(id, function () { log('Lancé (page) : ' + id); },
                    function (e) { log('Échec page (' + e.message + '), essai via service…'); launchViaService(id); });
            } catch (e) { log('Exception page : ' + e.message); }
        }
        launchViaService(id);
    }

    function launchViaService(id) {
        getJSON(SERVICE + '/launch?id=' + encodeURIComponent(id), function (err) {
            log(err ? 'Échec service : ' + err : 'Lancé (service) : ' + id);
        });
    }

    function launchByName(regex, label) {
        fetchApps(function (err, apps, via) {
            if (err) { toast('Impossible de lister les applis (voir Diagnostic)'); return log('Impossible de lister les applis : ' + err); }
            for (var i = 0; i < apps.length; i++) {
                if (regex.test(apps[i].name || '')) {
                    log(label + ' trouvé via ' + via + ' : ' + apps[i].name + ' [' + apps[i].id + ']');
                    return launchApp(apps[i].id);
                }
            }
            log(label + ' introuvable parmi ' + apps.length + ' applis. Ouvre « Applis installées ».');
            toast(label + ' introuvable : ouvre « Applis installées »');
        });
    }

    function openApps() {
        log('Récupération de la liste des applis…');
        fetchApps(function (err, apps, via) {
            if (err) return log('Liste impossible : ' + err);
            apps.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
            appsList = apps;
            appsIdx = 0;
            appsOpen = true;
            $('apps').className = 'overlay';
            renderApps();
            log(apps.length + ' applis (via ' + via + ').');
        });
    }

    function closeApps() {
        appsOpen = false;
        $('apps').className = 'overlay hidden';
    }

    function exitApp() {
        try { tizen.application.getCurrentApplication().exit(); }
        catch (e) { log('Sortie via tizen impossible (' + e.message + '), essai window.close()'); try { window.close(); } catch (e2) { } }
    }

    function activate(id) {
        if (id === 'youtube') { toast('Ouverture de YouTube…'); return launchTizenTube(); }
        if (id === 'twitch') return launchByName(/twitch/i, 'Twitch');
        if (id === 'orange') return launchByName(/orange/i, 'Orange TV');
        if (id === 'apps') return openApps();
        if (id === 'retest') { toast('Tests relancés'); return runTests(); }
        if (id === 'diag') return toggleDrawer();
        if (id === 'exit') return exitApp();
    }

    // ---------- telecommande ----------
    function recordKey(e) {
        var name = KEYS[e.keyCode] || ('code ' + e.keyCode);
        keyHistory.unshift(name + ' (' + e.keyCode + ')');
        keyHistory = keyHistory.slice(0, 6);
        $('keys').textContent = keyHistory.join('  ·  ');
    }

    document.addEventListener('keydown', function (e) {
        recordKey(e);
        var code = e.keyCode;

        if (appsOpen) {
            if (code === 38) appsIdx = Math.max(0, appsIdx - 1);
            else if (code === 40) appsIdx = Math.min(appsList.length - 1, appsIdx + 1);
            else if (code === 13 && appsList[appsIdx]) { var id = appsList[appsIdx].id; closeApps(); launchApp(id); return; }
            else if (code === 10009 || code === 8) { closeApps(); e.preventDefault(); return; }
            renderApps();
            e.preventDefault();
            return;
        }

        if (code === 406) { toggleDrawer(); e.preventDefault(); return; }
        if (code === 10009 && drawerOpen) { toggleDrawer(); e.preventDefault(); return; }

        var rowLen = ROWS[pos.r].length;
        if (code === 37 && pos.c > 0) pos.c--;
        else if (code === 39 && pos.c < rowLen - 1) pos.c++;
        else if (code === 38 && pos.r > 0) { pos.r--; pos.c = Math.min(pos.c, ROWS[pos.r].length - 1); }
        else if (code === 40 && pos.r < ROWS.length - 1) { pos.r++; pos.c = Math.min(pos.c, ROWS[pos.r].length - 1); }
        else if (code === 13) { activate(ROWS[pos.r][pos.c].id); return; }
        else if (code === 10009) { e.preventDefault(); log('Retour capté (pas d\'action en V0).'); return; }
        else return;

        e.preventDefault();
        renderTiles();
    });

    // ---------- demarrage ----------
    renderTiles();
    renderStatus();
    tick();
    setInterval(tick, 10000);
    log('Antho Hub V0 démarré.');
    runTests();
})();
