/*
 * Antho Hub - service (tourne en arriere-plan dans TizenBrew, Node.js).
 * Expose une petite API HTTP locale sur 127.0.0.1:8099 pour que la page
 * puisse lister et lancer les applis de la TV via l'API tizen.
 * Volontairement en ES5 + modules natifs uniquement (pas de dependances).
 */
"use strict";

var http = require('http');
var urlLib = require('url');
var PORT = 8099;

function headers(extra) {
    var h = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': '*'
    };
    if (extra) { for (var k in extra) { h[k] = extra[k]; } }
    return h;
}

function send(res, code, obj) {
    res.writeHead(code, headers({ 'Content-Type': 'application/json; charset=utf-8' }));
    res.end(JSON.stringify(obj));
}

function errMsg(e) {
    if (!e) return 'unknown error';
    return (e.name ? e.name + ': ' : '') + (e.message || String(e));
}

function hasTizen() {
    return typeof tizen !== 'undefined' && !!tizen && !!tizen.application;
}

function handle(req, res) {
    var u = urlLib.parse(req.url, true);
    var p = u.pathname;
    var q = u.query || {};

    if (req.method === 'OPTIONS') {
        res.writeHead(204, headers());
        return res.end();
    }

    if (p === '/ping') {
        var info = { ok: true, node: process.version, tizen: hasTizen(), version: '0.1.0' };
        try { info.self = tizen.application.getAppInfo().id; } catch (e) { info.selfError = errMsg(e); }
        return send(res, 200, info);
    }

    if (!hasTizen()) return send(res, 500, { ok: false, error: 'API tizen indisponible dans le service' });

    if (p === '/apps') {
        return tizen.application.getAppsInfo(function (list) {
            var apps = [];
            for (var i = 0; i < list.length; i++) {
                apps.push({ id: list[i].id, name: list[i].name, packageId: list[i].packageId, show: list[i].show });
            }
            send(res, 200, { ok: true, apps: apps });
        }, function (e) { send(res, 500, { ok: false, error: errMsg(e) }); });
    }

    if (p === '/launch') {
        if (!q.id) return send(res, 400, { ok: false, error: 'parametre id manquant' });
        return tizen.application.launch(q.id,
            function () { send(res, 200, { ok: true, id: q.id }); },
            function (e) { send(res, 500, { ok: false, id: q.id, error: errMsg(e) }); });
    }

    if (p === '/appcontrol') {
        // Test de lien profond : /appcontrol?id=APPID&op=...&uri=...&data=...
        var data = q.data ? [new tizen.ApplicationControlData('PAYLOAD', [q.data])] : null;
        var ctl = new tizen.ApplicationControl(q.op || 'http://tizen.org/appcontrol/operation/view', q.uri || null, null, null, data);
        return tizen.application.launchAppControl(ctl, q.id || null,
            function () { send(res, 200, { ok: true }); },
            function (e) { send(res, 500, { ok: false, error: errMsg(e) }); },
            null);
    }

    send(res, 404, { ok: false, error: 'route inconnue: ' + p });
}

var server = http.createServer(function (req, res) {
    try { handle(req, res); } catch (e) { send(res, 500, { ok: false, error: errMsg(e) }); }
});

server.on('error', function (e) {
    // EADDRINUSE : le service tourne deja (module relance), on ignore.
    console.log('[antho-hub] erreur serveur: ' + errMsg(e));
});

server.listen(PORT, '127.0.0.1', function () {
    console.log('[antho-hub] service pret sur 127.0.0.1:' + PORT);
});
