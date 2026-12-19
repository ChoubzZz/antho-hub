/*
 * Antho Hub - V1
 * Page d'accueil affichee par TizenBrew. La page n'a pas acces a l'API tizen :
 * toutes les actions sur la TV et les appels Twitch passent par le service (127.0.0.1:8099).
 * YouTube passe par TizenBrew lui-meme (WebSocket 127.0.0.1:8081) pour ouvrir TizenTube.
 * ES5 volontairement.
 */
(function () {
    'use strict';

    var VERSION = '0.3.0';
    var SERVICE = 'http://127.0.0.1:8099';
    var TB_WS = 'ws://127.0.0.1:8081';
    var EV = { GetModules: 4, LaunchModule: 5 };
    var LIVE_REFRESH_MS = 60000;
    var LIVE_VISIBLE = 4;

    var KEYS = {
        13: 'OK', 37: 'Gauche', 38: 'Haut', 39: 'Droite', 40: 'Bas', 10009: 'Retour',
        403: 'Rouge', 404: 'Vert', 405: 'Jaune', 406: 'Bleu', 10252: 'Lecture/Pause'
    };

    // Icones generiques (pas de logos de marque)
    var ICON = {
        play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
        live: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M7.05 7.05l1.41 1.41a5 5 0 0 0 0 7.08l-1.41 1.41a7 7 0 0 1 0-9.9zm9.9 0a7 7 0 0 1 0 9.9l-1.41-1.41a5 5 0 0 0 0-7.08l1.41-1.41zM4.22 4.22l1.42 1.42a9 9 0 0 0 0 12.72l-1.42 1.42a11 11 0 0 1 0-15.56zm15.56 0a11 11 0 0 1 0 15.56l-1.42-1.42a9 9 0 0 0 0-12.72l1.42-1.42z"/></svg>',
        tv: '<svg viewBox="0 0 24 24"><path d="M3 5h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-6v2h3v2H6v-2h3v-2H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2v9h16V7H4z"/></svg>',
        grid: '<svg viewBox="0 0 24 24"><path d="M4 4h6v6H4V4zm10 0h6v6h-6V4zM4 14h6v6H4v-6zm10 0h6v6h-6v-6z"/></svg>',
        refresh: '<svg viewBox="0 0 24 24"><path d="M12 4a8 8 0 0 1 7.4 5H17v2h6V5h-2v2.3A10 10 0 1 0 22 12h-2a8 8 0 1 1-8-8z"/></svg>',
        info: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1 8v7h2v-7h-2zm0-3v2h2V7h-2z"/></svg>',
        user: '<svg viewBox="0 0 24 24"><path d="M12 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 12c5 0 9 2.5 9 5.5V22H3v-2.5C3 16.5 7 14 12 14z"/></svg>',
        power: '<svg viewBox="0 0 24 24"><path d="M11 2h2v10h-2V2zm-4.2 3.3 1.4 1.4A6.5 6.5 0 1 0 15.8 6.7l1.4-1.4A8.5 8.5 0 1 1 6.8 5.3z"/></svg>'
    };

    var CARDS = [
        { id: 'youtube', label: 'YouTube', sub: 'Sans pub', cls: 'yt', icon: 'play' },
        { id: 'twitch', label: 'Twitch', sub: 'Appli officielle', cls: 'tw', icon: 'live' },
        { id: 'orange', label: 'Orange TV', sub: 'Chaînes et matchs', cls: 'or', icon: 'tv' }
    ];

    function pills() {
        return [
            { id: 'refresh', label: 'Actualiser', icon: 'refresh' },
            { id: 'twitch-account', label: twitch.connected ? 'Twitch : ' + (twitch.login || 'connecté') : 'Connecter Twitch', icon: 'user' },
            { id: 'apps', label: 'Applis', icon: 'grid' },
            { id: 'diag', label: 'Diagnostic', icon: 'info' },
            { id: 'exit', label: 'Quitter', icon: 'power' }
        ];
    }

    // ---------------------------------------------------------------- etat
    var twitch = { connected: false, login: null, live: [], loaded: false, error: null };
    var pos = { r: 0, c: 0 };      // r = 0 cartes, 1 directs, 2 boutons
    var liveScroll = 0;
    var overlay = null;           // null | 'apps' | 'login'
    var drawerOpen = false;
    var appsList = [], appsIdx = 0;
    var keyHistory = [];
    var loginTimer = null;

    // ---------------------------------------------------------------- utilitaires
    function $(id) { return document.getElementById(id); }
    function pad(n) { return (n < 10 ? '0' : '') + n; }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
    }

    function log(msg) {
        var el = $('log');
        var t = new Date();
        el.textContent = pad(t.getHours()) + ':' + pad(t.getMinutes()) + ':' + pad(t.getSeconds()) + '  ' + msg + '\n' +
            el.textContent.split('\n').slice(0, 16).join('\n');
    }

    var toastTimer = null;
    function toast(msg) {
        var el = $('toast');
        el.textContent = msg;
        el.className = 'toast';
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.className = 'toast hidden'; }, 3500);
    }

    function setDiag(id, text, state) { var el = $(id); el.textContent = text; el.className = state || ''; }

    // Appel au service local. cb(err, data)
    function api(path, cb) {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', SERVICE + path, true);
        xhr.timeout = 15000;
        xhr.onload = function () {
            var json = null;
            try { json = JSON.parse(xhr.responseText); } catch (e) { return cb('réponse invalide (' + xhr.status + ')'); }
            if (!json.ok) return cb(json.error || 'erreur');
            cb(null, json.data !== undefined ? json.data : json);
        };
        xhr.onerror = function () { cb('service injoignable'); };
        xhr.ontimeout = function () { cb('délai dépassé'); };
        xhr.send();
    }

    function viewers(n) {
        if (n >= 1000) return (Math.round(n / 100) / 10).toString().replace('.', ',') + ' k';
        return String(n);
    }

    // ---------------------------------------------------------------- rendu
    function render() {
        var html = '', i;
        for (i = 0; i < CARDS.length; i++) {
            var c = CARDS[i];
            html += '<div class="card ' + c.cls + (pos.r === 0 && pos.c === i ? ' focus' : '') + '">' +
                '<div class="icon">' + ICON[c.icon] + '</div>' +
                '<div><div class="title">' + c.label + '</div><div class="sub">' + c.sub + '</div></div></div>';
        }
        $('cards').innerHTML = html;

        renderLive();

        html = '';
        var p = pills();
        for (i = 0; i < p.length; i++) {
            html += '<div class="pill' + (pos.r === 2 && pos.c === i ? ' focus' : '') + '">' + ICON[p[i].icon] + '<span>' + esc(p[i].label) + '</span></div>';
        }
        $('pills').innerHTML = html;
    }

    function liveItems() {
        if (!twitch.connected) return [{ empty: true, big: 'Connecte ton compte Twitch', small: 'OK pour afficher ici tes chaînes suivies en direct' }];
        if (twitch.error) return [{ empty: true, big: 'Directs indisponibles', small: twitch.error }];
        if (!twitch.loaded) return [{ empty: true, big: 'Chargement des directs…', small: '' }];
        if (!twitch.live.length) return [{ empty: true, big: 'Personne en direct', small: 'Aucune de tes chaînes suivies ne streame en ce moment' }];
        return twitch.live;
    }

    function renderLive() {
        var items = liveItems();
        var html = '';
        for (var i = 0; i < items.length; i++) {
            var s = items[i];
            var f = pos.r === 1 && pos.c === i ? ' focus' : '';
            if (s.empty) {
                html += '<div class="live empty' + f + '"><div class="big">' + esc(s.big) + '</div><div class="small2">' + esc(s.small) + '</div></div>';
                continue;
            }
            html += '<div class="live' + f + '">' +
                '<div class="thumb" style="background-image:url(\'' + esc(s.thumb) + '?t=' + thumbStamp + '\')">' +
                '<span class="badge">LIVE</span><span class="viewers">' + viewers(s.viewers) + ' spectateurs</span></div>' +
                '<div class="info"><div class="name">' + esc(s.name) + '</div><div class="game">' + esc(s.game || '—') + '</div>' +
                '<div class="title">' + esc(s.title) + '</div></div></div>';
        }
        $('live').innerHTML = html;
        $('live').style.transform = 'translateX(' + (-liveScroll * (392 + 32)) + 'px)';
        $('live-count').textContent = twitch.connected && twitch.loaded && !twitch.error ? '· ' + twitch.live.length + ' en direct' : '';
    }

    var thumbStamp = Date.now();

    var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
    var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    function tick() {
        var d = new Date(), h = d.getHours();
        $('clock').textContent = pad(h) + ':' + pad(d.getMinutes());
        $('greet').textContent = (h >= 18 || h < 5 ? 'Bonsoir' : 'Bonjour') + ' Antho';
        $('date').textContent = JOURS[d.getDay()] + ' ' + d.getDate() + ' ' + MOIS[d.getMonth()];
    }

    function toggleDrawer() {
        drawerOpen = !drawerOpen;
        $('drawer').className = 'drawer' + (drawerOpen ? ' open' : '');
    }

    // ---------------------------------------------------------------- service et diagnostic
    function checkService(attempt) {
        api('/ping', function (err, data) {
            if (err) {
                if (attempt < 10) return setTimeout(function () { checkService(attempt + 1); }, 1500);
                setDiag('d-service', 'non (' + err + ')', 'ko');
                toast('Service du hub injoignable : redémarre la TV');
                return log('Service injoignable : ' + err);
            }
            var same = data.version === VERSION;
            setDiag('d-service', 'v' + data.version + ' · Node ' + data.node, same ? 'ok' : 'ko');
            setDiag('d-svc-tizen', data.tizen ? 'oui' : 'non', data.tizen ? 'ok' : 'ko');
            if (!same) {
                // Le service reste en memoire tant que TizenBrew tourne : apres une mise a jour il faut redemarrer la TV.
                toast('Ancien service (v' + data.version + ') : redémarre la TV (Power maintenu)');
                log('Version du service ' + data.version + ' ≠ page ' + VERSION);
            }
            refreshTwitch();
        });
    }

    function testWs() {
        tbModules(function (err, modules) {
            if (err) { setDiag('d-ws', 'non (' + err + ')', 'ko'); return log('WebSocket TizenBrew : ' + err); }
            setDiag('d-ws', 'oui · ' + modules.length + ' module(s)', 'ok');
        });
    }

    // ---------------------------------------------------------------- Twitch
    function refreshTwitch() {
        api('/twitch/status', function (err, st) {
            if (err) { setDiag('d-twitch', err, 'ko'); return; }
            twitch.connected = st.connected;
            twitch.login = st.login;
            setDiag('d-twitch', st.connected ? (st.login || 'connecté') : 'non connecté', st.connected ? 'ok' : 'wait');
            if (!st.connected) { render(); return; }
            api('/twitch/live', function (e, list) {
                twitch.loaded = true;
                if (e) {
                    twitch.error = e;
                    log('Directs : ' + e);
                    if (/reconnecte|non connecte/.test(e)) { twitch.connected = false; twitch.error = null; }
                } else {
                    twitch.error = null;
                    list.sort(function (a, b) { return b.viewers - a.viewers; });
                    twitch.live = list;
                }
                thumbStamp = Date.now();
                clampFocus();
                render();
            });
        });
    }

    function startLogin() {
        overlay = 'login';
        $('login').className = 'overlay';
        $('login-code').textContent = '· · · · · · · ·';
        $('login-status').textContent = 'Demande de code…';
        api('/twitch/login', function (err, p) {
            if (err) { $('login-status').textContent = 'Erreur : ' + err; return; }
            $('login-url').textContent = (p.verification_uri || 'https://www.twitch.tv/activate').replace(/^https?:\/\/(www\.)?/, '').replace(/\?.*$/, '');
            $('login-code').textContent = p.user_code;
            $('login-status').textContent = 'En attente de validation…';
            pollLogin();
        });
    }

    function pollLogin() {
        clearTimeout(loginTimer);
        loginTimer = setTimeout(function () {
            if (overlay !== 'login') return;
            api('/twitch/status', function (err, st) {
                if (overlay !== 'login') return;
                if (!err && st.connected) {
                    closeOverlay();
                    toast('Twitch connecté' + (st.login ? ' : ' + st.login : ''));
                    twitch.loaded = false;
                    return refreshTwitch();
                }
                if (!err && st.pending && st.pending.error) { $('login-status').textContent = st.pending.error; return; }
                pollLogin();
            });
        }, 3000);
    }

    function cancelLogin() {
        clearTimeout(loginTimer);
        api('/twitch/cancel', function () { });
        closeOverlay();
    }

    function openChannel(s) {
        toast('Ouverture de ' + s.name + '…');
        api('/twitch/open?login=' + encodeURIComponent(s.login), function (err, r) {
            if (err) { toast('Twitch : ' + err); return log('Ouverture Twitch : ' + err); }
            log('Twitch ouvert (' + r.mode + ')' + (r.appcontrolError ? ' · lien profond refusé : ' + r.appcontrolError : ''));
        });
    }

    // ---------------------------------------------------------------- TizenBrew / TizenTube
    function tbModules(cb, keepSocket) {
        var ws, done = false;
        try { ws = new WebSocket(TB_WS); } catch (e) { return cb('WebSocket impossible'); }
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
        };
    }

    function launchTizenTube() {
        toast('Ouverture de YouTube…');
        tbModules(function (err, modules, ws) {
            if (err) { toast('YouTube : échec (' + err + ')'); return log('TizenTube : ' + err); }
            var mod = null;
            for (var i = 0; i < modules.length; i++) {
                if (/tizentube/i.test(modules[i].fullName) && modules[i].packageType === 'mods') { mod = modules[i]; break; }
            }
            if (!mod) { ws.close(); return toast('TizenTube introuvable dans TizenBrew'); }
            ws.send(JSON.stringify({ type: EV.LaunchModule, payload: mod }));
            setTimeout(function () { location.href = mod.appPath; }, 400);
        }, true);
    }

    // ---------------------------------------------------------------- applis
    function launchByName(regex, label) {
        toast('Ouverture de ' + label + '…');
        api('/apps', function (err, apps) {
            if (err) { toast(label + ' : ' + err); return log('Applis : ' + err); }
            for (var i = 0; i < apps.length; i++) {
                if (regex.test(apps[i].name || '')) {
                    return api('/launch?id=' + encodeURIComponent(apps[i].id), function (e) {
                        if (e) { toast(label + ' : ' + e); log('Lancement ' + apps[i].id + ' : ' + e); }
                    });
                }
            }
            toast(label + ' introuvable : voir « Applis »');
        });
    }

    function openApps() {
        api('/apps', function (err, apps) {
            if (err) return toast('Liste impossible : ' + err);
            apps.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
            appsList = apps;
            appsIdx = 0;
            overlay = 'apps';
            $('apps').className = 'overlay';
            renderApps();
        });
    }

    function renderApps() {
        var html = '';
        var start = Math.max(0, appsIdx - 8);
        var slice = appsList.slice(start, start + 18);
        for (var i = 0; i < slice.length; i++) {
            html += '<li class="' + (start + i === appsIdx ? 'focus' : '') + '"><span>' + esc(slice[i].name || '(sans nom)') +
                '</span><span class="id">' + esc(slice[i].id) + '</span></li>';
        }
        $('apps-list').innerHTML = html || '<li>Aucune application trouvée.</li>';
    }

    function closeOverlay() {
        overlay = null;
        $('apps').className = 'overlay hidden';
        $('login').className = 'overlay hidden';
    }

    function exitApp() {
        try { tizen.application.getCurrentApplication().exit(); } catch (e) { try { window.close(); } catch (e2) { } }
    }

    // ---------------------------------------------------------------- actions
    function activate() {
        if (pos.r === 0) {
            var id = CARDS[pos.c].id;
            if (id === 'youtube') return launchTizenTube();
            if (id === 'twitch') { toast('Ouverture de Twitch…'); return api('/twitch/open', function (e) { if (e) toast('Twitch : ' + e); }); }
            if (id === 'orange') return launchByName(/orange/i, 'Orange TV');
        }
        if (pos.r === 1) {
            var s = liveItems()[pos.c];
            if (s.empty) { if (!twitch.connected) startLogin(); else refreshTwitch(); return; }
            return openChannel(s);
        }
        if (pos.r === 2) {
            var p = pills()[pos.c].id;
            if (p === 'refresh') { toast('Actualisation…'); twitch.loaded = twitch.loaded && twitch.connected; return checkService(0); }
            if (p === 'twitch-account') {
                if (!twitch.connected) return startLogin();
                return api('/twitch/logout', function () { twitch = { connected: false, login: null, live: [], loaded: false, error: null }; toast('Twitch déconnecté'); clampFocus(); render(); refreshTwitch(); });
            }
            if (p === 'apps') return openApps();
            if (p === 'diag') return toggleDrawer();
            if (p === 'exit') return exitApp();
        }
    }

    function rowLength(r) {
        if (r === 0) return CARDS.length;
        if (r === 1) return liveItems().length;
        return pills().length;
    }

    function clampFocus() {
        pos.c = Math.min(pos.c, rowLength(pos.r) - 1);
        var n = liveItems().length;
        liveScroll = Math.max(0, Math.min(liveScroll, n - LIVE_VISIBLE));
    }

    function followLiveScroll() {
        if (pos.r !== 1) return;
        if (pos.c < liveScroll) liveScroll = pos.c;
        if (pos.c >= liveScroll + LIVE_VISIBLE) liveScroll = pos.c - LIVE_VISIBLE + 1;
    }

    // ---------------------------------------------------------------- telecommande
    document.addEventListener('keydown', function (e) {
        var code = e.keyCode;
        keyHistory.unshift((KEYS[code] || 'code') + ' (' + code + ')');
        keyHistory = keyHistory.slice(0, 6);
        $('keys').textContent = keyHistory.join('  ·  ');

        if (overlay === 'login') {
            if (code === 10009 || code === 8) cancelLogin();
            e.preventDefault();
            return;
        }
        if (overlay === 'apps') {
            if (code === 38) appsIdx = Math.max(0, appsIdx - 1);
            else if (code === 40) appsIdx = Math.min(appsList.length - 1, appsIdx + 1);
            else if (code === 13 && appsList[appsIdx]) { var id = appsList[appsIdx].id; closeOverlay(); api('/launch?id=' + encodeURIComponent(id), function (err) { if (err) toast(err); }); return; }
            else if (code === 10009 || code === 8) { closeOverlay(); e.preventDefault(); return; }
            renderApps();
            e.preventDefault();
            return;
        }

        if (code === 406) { toggleDrawer(); e.preventDefault(); return; }
        if (code === 10009) { if (drawerOpen) toggleDrawer(); e.preventDefault(); return; }

        var len = rowLength(pos.r);
        if (code === 37 && pos.c > 0) pos.c--;
        else if (code === 39 && pos.c < len - 1) pos.c++;
        else if (code === 38 && pos.r > 0) { pos.r--; pos.c = Math.min(pos.r === 1 ? Math.max(pos.c, liveScroll) : pos.c, rowLength(pos.r) - 1); }
        else if (code === 40 && pos.r < 2) { pos.r++; pos.c = Math.min(pos.r === 1 ? liveScroll + Math.min(pos.c, LIVE_VISIBLE - 1) : pos.c, rowLength(pos.r) - 1); }
        else if (code === 13) { activate(); return; }
        else return;

        e.preventDefault();
        followLiveScroll();
        render();
    });

    // ---------------------------------------------------------------- demarrage
    setDiag('d-page', 'v' + VERSION, 'ok');
    render();
    tick();
    setInterval(tick, 10000);
    setInterval(function () { if (twitch.connected && !overlay) refreshTwitch(); }, LIVE_REFRESH_MS);
    log('Antho Hub ' + VERSION + ' démarré.');
    checkService(0);
    testWs();
})();
