/*
 * Antho Hub - service (tourne en arriere-plan dans TizenBrew, Node.js 18 sur Tizen 9).
 * Expose une API HTTP locale sur 127.0.0.1:8099 :
 *   - applis de la TV (lister, lancer) via l'API tizen, inaccessible depuis la page ;
 *   - Twitch : connexion par code (Device Code Grant Flow, client public) et directs suivis.
 * Modules natifs uniquement (http, https, fs, url), aucune dependance.
 */
"use strict";

var http = require('http');
var https = require('https');
var fs = require('fs');
var urlLib = require('url');

var VERSION = '0.3.0';
var PORT = 8099;
var TWITCH_CLIENT_ID = '08azr824lubjfwo4xdv9rlchesckhr'; // identifiant public de l'appli, pas un secret
var TWITCH_SCOPES = 'user:read:follows';
// Dossier ou TizenBrew ecrit deja sa propre configuration (accessible en ecriture).
var STORE_FILE = '/home/owner/share/anthohub.json';

// ---------------------------------------------------------------- stockage
var store = loadStore();

function loadStore() {
    try { return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')); } catch (e) { return {}; }
}

function saveStore() {
    try { fs.writeFileSync(STORE_FILE, JSON.stringify(store)); } catch (e) { console.log('[antho-hub] ecriture impossible: ' + e.message); }
}

// ---------------------------------------------------------------- HTTP sortant
function request(method, url, opts, cb) {
    var u = urlLib.parse(url);
    var body = opts.form ? encodeForm(opts.form) : null;
    var headers = opts.headers || {};
    if (body) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
        headers['Content-Length'] = Buffer.byteLength(body);
    }
    var req = https.request({ method: method, hostname: u.hostname, path: u.path, headers: headers, timeout: 10000 }, function (res) {
        var chunks = [];
        res.on('data', function (c) { chunks.push(c); });
        res.on('end', function () {
            var text = Buffer.concat(chunks).toString('utf8');
            var json = null;
            try { json = JSON.parse(text); } catch (e) { }
            cb(null, res.statusCode, json, text);
        });
    });
    req.on('timeout', function () { req.destroy(new Error('delai depasse')); });
    req.on('error', function (e) { cb(e); });
    if (body) req.write(body);
    req.end();
}

function encodeForm(obj) {
    var parts = [];
    for (var k in obj) parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(obj[k]));
    return parts.join('&');
}

// ---------------------------------------------------------------- Twitch : connexion
var pending = null; // { device_code, user_code, verification_uri, expires_at, interval, error }

function twitchStartLogin(cb) {
    request('POST', 'https://id.twitch.tv/oauth2/device', { form: { client_id: TWITCH_CLIENT_ID, scopes: TWITCH_SCOPES } }, function (err, status, json) {
        if (err) return cb(err.message);
        if (status !== 200 || !json) return cb('Twitch a refuse la demande (' + status + ')');
        pending = {
            device_code: json.device_code,
            user_code: json.user_code,
            verification_uri: json.verification_uri,
            expires_at: Date.now() + json.expires_in * 1000,
            interval: Math.max(json.interval || 5, 2),
            error: null
        };
        pollToken(pending);
        cb(null, publicPending());
    });
}

function publicPending() {
    if (!pending) return null;
    return { user_code: pending.user_code, verification_uri: pending.verification_uri, expires_at: pending.expires_at, error: pending.error };
}

function pollToken(p) {
    if (pending !== p) return; // une nouvelle demande a remplace celle-ci
    if (Date.now() > p.expires_at) { p.error = 'Code expiré, recommence.'; return; }
    setTimeout(function () {
        if (pending !== p) return;
        request('POST', 'https://id.twitch.tv/oauth2/token', {
            form: { client_id: TWITCH_CLIENT_ID, scopes: TWITCH_SCOPES, device_code: p.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }
        }, function (err, status, json) {
            if (pending !== p) return;
            if (err) return pollToken(p); // erreur reseau passagere : on reessaie
            if (status === 200 && json && json.access_token) {
                store.twitch = { access_token: json.access_token, refresh_token: json.refresh_token };
                pending = null;
                return validateToken(function () { saveStore(); });
            }
            var msg = json && json.message;
            if (msg === 'authorization_pending') return pollToken(p);
            if (msg === 'slow_down') { p.interval += 5; return pollToken(p); }
            p.error = 'Connexion refusée (' + (msg || status) + ')';
        });
    }, p.interval * 1000);
}

// Recupere l'identifiant et le pseudo associes au jeton.
function validateToken(cb) {
    request('GET', 'https://id.twitch.tv/oauth2/validate', { headers: { Authorization: 'OAuth ' + store.twitch.access_token } }, function (err, status, json) {
        if (!err && status === 200 && json) {
            store.twitch.user_id = json.user_id;
            store.twitch.login = json.login;
        }
        cb(err ? err.message : (status === 200 ? null : 'validate ' + status));
    });
}

// Jetons d'un client public : acces valable 4 h, rafraichissement a usage unique.
function refreshToken(cb) {
    if (!store.twitch || !store.twitch.refresh_token) return cb('non connecte');
    request('POST', 'https://id.twitch.tv/oauth2/token', {
        form: { client_id: TWITCH_CLIENT_ID, grant_type: 'refresh_token', refresh_token: store.twitch.refresh_token }
    }, function (err, status, json) {
        if (err) return cb(err.message);
        if (status !== 200 || !json || !json.access_token) {
            delete store.twitch; // rafraichissement refuse : il faut se reconnecter
            saveStore();
            return cb('session expirée, reconnecte Twitch');
        }
        store.twitch.access_token = json.access_token;
        store.twitch.refresh_token = json.refresh_token;
        saveStore();
        cb(null);
    });
}

function helix(path, cb, retried) {
    if (!store.twitch) return cb('non connecte');
    request('GET', 'https://api.twitch.tv/helix' + path, {
        headers: { 'Client-Id': TWITCH_CLIENT_ID, Authorization: 'Bearer ' + store.twitch.access_token }
    }, function (err, status, json) {
        if (err) return cb(err.message);
        if (status === 401 && !retried) {
            return refreshToken(function (e) { if (e) return cb(e); helix(path, cb, true); });
        }
        if (status !== 200 || !json) return cb('Twitch API ' + status);
        cb(null, json);
    });
}

function twitchLive(cb) {
    if (!store.twitch) return cb('non connecte');
    var go = function () {
        helix('/streams/followed?first=100&user_id=' + encodeURIComponent(store.twitch.user_id), function (err, json) {
            if (err) return cb(err);
            var out = [];
            var list = json.data || [];
            for (var i = 0; i < list.length; i++) {
                var s = list[i];
                out.push({
                    login: s.user_login, name: s.user_name, game: s.game_name, title: s.title,
                    viewers: s.viewer_count, started_at: s.started_at,
                    thumb: (s.thumbnail_url || '').replace('{width}', '440').replace('{height}', '248')
                });
            }
            cb(null, out);
        });
    };
    if (store.twitch.user_id) return go();
    validateToken(function (e) { if (e) return cb(e); saveStore(); go(); });
}

// ---------------------------------------------------------------- applis de la TV
function hasTizen() {
    return typeof tizen !== 'undefined' && !!tizen && !!tizen.application;
}

function errMsg(e) {
    if (!e) return 'erreur inconnue';
    return (e.name ? e.name + ': ' : '') + (e.message || String(e));
}

function listApps(cb) {
    tizen.application.getAppsInfo(function (list) {
        var apps = [];
        for (var i = 0; i < list.length; i++) apps.push({ id: list[i].id, name: list[i].name, packageId: list[i].packageId, show: list[i].show });
        cb(null, apps);
    }, function (e) { cb(errMsg(e)); });
}

var twitchAppId = null;
function findTwitchApp(cb) {
    if (twitchAppId) return cb(null, twitchAppId);
    listApps(function (err, apps) {
        if (err) return cb(err);
        for (var i = 0; i < apps.length; i++) {
            if (/twitch/i.test(apps[i].name || '')) { twitchAppId = apps[i].id; return cb(null, twitchAppId); }
        }
        cb('appli Twitch introuvable');
    });
}

// Tente d'ouvrir l'appli Twitch sur une chaine. Le support des liens profonds par l'appli
// officielle n'est pas documente : si l'appli refuse, on l'ouvre simplement.
function openTwitch(login, cb) {
    findTwitchApp(function (err, appId) {
        if (err) return cb(err);
        if (!login) {
            return tizen.application.launch(appId, function () { cb(null, { mode: 'launch' }); }, function (e) { cb(errMsg(e)); });
        }
        try {
            var ctl = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/view', 'https://www.twitch.tv/' + login, null, null,
                [new tizen.ApplicationControlData('channel', [login]), new tizen.ApplicationControlData('PAYLOAD', [login])]);
            tizen.application.launchAppControl(ctl, appId,
                function () { cb(null, { mode: 'appcontrol' }); },
                function (e) {
                    tizen.application.launch(appId, function () { cb(null, { mode: 'launch', appcontrolError: errMsg(e) }); }, function (e2) { cb(errMsg(e2)); });
                }, null);
        } catch (e) {
            tizen.application.launch(appId, function () { cb(null, { mode: 'launch', appcontrolError: errMsg(e) }); }, function (e2) { cb(errMsg(e2)); });
        }
    });
}

// ---------------------------------------------------------------- serveur local
function headers(extra) {
    var h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': '*', 'Cache-Control': 'no-store' };
    if (extra) { for (var k in extra) h[k] = extra[k]; }
    return h;
}

function send(res, code, obj) {
    res.writeHead(code, headers({ 'Content-Type': 'application/json; charset=utf-8' }));
    res.end(JSON.stringify(obj));
}

function reply(res) {
    return function (err, data) {
        if (err) return send(res, 500, { ok: false, error: String(err) });
        var out = { ok: true };
        if (data !== undefined) out.data = data;
        send(res, 200, out);
    };
}

function handle(req, res) {
    var u = urlLib.parse(req.url, true);
    var p = u.pathname;
    var q = u.query || {};

    if (req.method === 'OPTIONS') { res.writeHead(204, headers()); return res.end(); }

    if (p === '/ping') {
        var info = { ok: true, version: VERSION, node: process.version, tizen: hasTizen() };
        try { info.self = tizen.application.getAppInfo().id; } catch (e) { }
        return send(res, 200, info);
    }

    // --- Twitch (ne depend pas de l'API tizen)
    if (p === '/twitch/status') {
        return send(res, 200, { ok: true, data: { connected: !!store.twitch, login: store.twitch ? store.twitch.login : null, pending: publicPending() } });
    }
    if (p === '/twitch/login') return twitchStartLogin(reply(res));
    if (p === '/twitch/cancel') { pending = null; return send(res, 200, { ok: true }); }
    if (p === '/twitch/logout') { delete store.twitch; pending = null; saveStore(); return send(res, 200, { ok: true }); }
    if (p === '/twitch/live') return twitchLive(reply(res));

    // --- applis de la TV
    if (!hasTizen()) return send(res, 500, { ok: false, error: 'API tizen indisponible dans le service' });

    if (p === '/apps') return listApps(reply(res));
    if (p === '/launch') {
        if (!q.id) return send(res, 400, { ok: false, error: 'parametre id manquant' });
        return tizen.application.launch(q.id, function () { send(res, 200, { ok: true }); }, function (e) { send(res, 500, { ok: false, error: errMsg(e) }); });
    }
    if (p === '/twitch/open') return openTwitch(q.login || '', reply(res));

    send(res, 404, { ok: false, error: 'route inconnue: ' + p });
}

var server = http.createServer(function (req, res) {
    try { handle(req, res); } catch (e) { send(res, 500, { ok: false, error: errMsg(e) }); }
});

server.on('error', function (e) { console.log('[antho-hub] erreur serveur: ' + errMsg(e)); });
server.listen(PORT, '127.0.0.1', function () { console.log('[antho-hub] service ' + VERSION + ' pret sur 127.0.0.1:' + PORT); });
