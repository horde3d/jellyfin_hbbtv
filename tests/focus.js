var assert = require('assert');
var loadApp = require('./load-app');

function createApp(savedSession) {
    var elements = {};
    var document = {
        cookie: savedSession ? 'jellyfin_hbbtv_session=' + encodeURIComponent(JSON.stringify(savedSession)) : ''
    };
    var body = { tagName: 'BODY' };
    document.activeElement = body;

    function add(id, tagName, parent) {
        var node = {
            id: id,
            tagName: tagName || 'DIV',
            parentNode: parent || null,
            style: {},
            value: '',
            contains: function (other) {
                while (other) {
                    if (other === this) {
                        return true;
                    }
                    other = other.parentNode;
                }
                return false;
            },
            focus: function () { document.activeElement = this; },
            blur: function () {
                if (document.activeElement === this) {
                    document.activeElement = body;
                }
            }
        };
        elements[id] = node;
        return node;
    }

    var container = add('appContainer');
    var login = add('login', 'DIV', container);
    add('username', 'INPUT', login);
    add('password', 'INPUT', login);
    add('signIn', 'BUTTON', login);
    add('browser', 'DIV', container);
    add('homeThumb', 'DIV', container);
    add('homeScroll', 'DIV', container);
    add('greeting', 'H1', container);
    add('yellowAction', 'SPAN', container);
    add('profiles', 'DIV', container);
    var diagnosticSearch = add('diagnosticSearch', 'DIV', container);
    add('testTitle', 'INPUT', diagnosticSearch);
    add('testSearch', 'BUTTON', diagnosticSearch);
    add('errorDiagnostics', 'DIV', container);
    var filters = add('filters', 'DIV', container);
    add('filterSearch', 'INPUT', filters);
    ['status', 'video', 'codecInfo', 'playbackInfo', 'playerHelp', 'playerKeys', 'playerFormat', 'timeline'].forEach(function (id) {
        add(id, 'DIV', container);
    });
    document.getElementById = function (id) {
        assert.ok(elements[id], 'Unexpected element: ' + id);
        return elements[id];
    };
    var app = {
        document: document,
        window: { localStorage: { removeItem: function () {} } },
        setTimeout: function (fn, delay) { app.timer = { run: fn, delay: delay }; },
        clearTimeout: function () {},
        clearInterval: function () {}
    };
    loadApp(app);
    var requests = [];
    app.request = function (method, url, data, callback) {
        requests.push({ method: method, url: url, done: callback });
    };
    app.suspendBroadcast = function () {};
    app.releaseBroadcast = function () {};
    app.resizePosterImages = function () {};
    app.showSelectedTitle = function () {};
    app.renderItems = function () {};
    return { app: app, document: document, elements: elements, requests: requests, body: body };
}

function ok(app) {
    var prevented = false;
    app.handleKeyDown({ keyCode: 13, preventDefault: function () { prevented = true; } });
    assert.strictEqual(prevented, true);
}

var saved = { token: 'token', userId: 'user', deviceId: 'device' };
function remote(test, code) {
    var handled = false;
    test.app.handleKeyDown({ keyCode: code, preventDefault: function () { handled = true; } });
    return handled;
}

var root = createApp(saved);
var lifecycle = [];
root.app.appObject = {
    privateData: { keyset: { setValue: function (mask) { lifecycle.push(mask); return mask; } } },
    hide: function () { lifecycle.push('hide'); },
    destroyApplication: function () { lifecycle.push('destroy'); }
};
root.app.releaseBroadcast = function () { lifecycle.push('release'); };
root.app.setVisible(true);
root.requests[0].done(null, { Items: [] });
root.app.currentFolder = 'movies';
assert.strictEqual(remote(root, 403), true);
assert.strictEqual(remote(root, 39), false);
assert.strictEqual(remote(root, 403), true);
assert.deepStrictEqual(lifecycle, [63, 'release', 1, 63]);
root.app.currentFolder = null;
assert.strictEqual(remote(root, 403), true);
assert.strictEqual(root.elements.appContainer.style.display, 'none');
[403, 112, 461, 39, 13, 406, 417].forEach(function (code) {
    assert.strictEqual(remote(root, code), false);
});
assert.deepStrictEqual(lifecycle, [63, 'release', 1, 63, 'release', 0, 'hide', 'destroy']);

var delayed = createApp(saved);
delayed.app.appObject = root.app.appObject;
delayed.app.visible = true;
delayed.app.screen = 'browser';
delayed.app.loading = true;
assert.strictEqual(remote(delayed, 461), true);
assert.deepStrictEqual(lifecycle.slice(-3), [0, 'hide', 'destroy']);
assert.strictEqual(lifecycle.length, 11);
delayed.app.appObject.show = function () { lifecycle.push('show'); };
assert.strictEqual(delayed.app.timer.delay, 3000);
delayed.app.timer.run();
assert.deepStrictEqual(lifecycle.slice(-2), ['show', 1]);
assert.strictEqual(delayed.app.visible, false);
assert.strictEqual(remote(delayed, 39), false);
assert.strictEqual(remote(delayed, 403), true);

var failedExit = createApp(null);
failedExit.app.appObject = {
    privateData: delayed.app.appObject.privateData,
    show: delayed.app.appObject.show,
    hide: function () {},
    destroyApplication: function () { throw new Error('Unsupported'); }
};
failedExit.app.exitApplication();
assert.strictEqual(failedExit.app.exiting, false);
assert.deepStrictEqual(lifecycle.slice(-3), [0, 'show', 1]);
assert.strictEqual(remote(failedExit, 403), true);

var restored = createApp(saved);
restored.app.setVisible(true);
assert.strictEqual(restored.document.activeElement, restored.body);
assert.strictEqual(restored.requests[0].url, '/Users/user/Views');
restored.elements.username.focus();
restored.requests[0].done(null, { Items: [{ Id: 'library' }] });
assert.strictEqual(restored.app.screen, 'browser');
assert.strictEqual(restored.requests[1].url, '/Users/Me');
restored.requests[1].done(null, { Name: 'Example User' });
assert.strictEqual(restored.elements.greeting.textContent, 'Hi Example User');
assert.strictEqual(restored.elements.codecInfo.style.display, 'none');
assert.strictEqual(restored.elements.yellowAction.textContent, 'Diagnostics');
assert.strictEqual(restored.document.activeElement, restored.body);
var opened = false;
restored.app.openSelected = function () { opened = true; };
ok(restored.app);
assert.strictEqual(opened, true);

var manual = createApp(null);
manual.app.setVisible(true);
assert.strictEqual(manual.document.activeElement, manual.elements.username);
manual.app.handleKeyDown({ keyCode: 112, preventDefault: function () {
    throw new Error('Typing p must not trigger Red');
} });
assert.strictEqual(manual.app.visible, true);
manual.elements.username.value = 'user';
manual.app.saveSession = function () { return null; };
manual.app.signIn();
manual.requests[0].done(null, { AccessToken: 'token', User: { Id: 'user', Name: 'User' } });
manual.requests[1].done(null, { Items: [] });
assert.strictEqual(manual.app.screen, 'browser');
assert.strictEqual(manual.elements.greeting.textContent, 'Hi User');
assert.strictEqual(manual.document.activeElement, manual.body);

var failed = createApp(saved);
failed.app.setVisible(true);
failed.requests[0].done('offline', null, 0);
assert.strictEqual(failed.document.activeElement, failed.elements.username);

var closed = createApp(saved);
closed.app.setVisible(true);
closed.elements.username.focus();
closed.app.setVisible(false);
assert.strictEqual(closed.document.activeElement, closed.body);
closed.requests[0].done('offline', null, 0);
assert.strictEqual(closed.document.activeElement, closed.body);

var closedSuccess = createApp(saved);
closedSuccess.app.setVisible(true);
closedSuccess.app.setVisible(false);
closedSuccess.requests[0].done(null, { Items: [] });
closedSuccess.app.setVisible(true);
assert.strictEqual(closedSuccess.app.screen, 'browser');
assert.strictEqual(closedSuccess.document.activeElement, closedSuccess.body);

var browsing = createApp(saved);
browsing.app.visible = true;
browsing.app.screen = 'browser';
browsing.app.currentFolder = 'movies';
browsing.app.navigationHistory = [{ folder: null, title: 'Libraries', selection: 0 }];
browsing.app.loadFolder('child', 'Child', 0);
assert.strictEqual(remote(browsing, 461), true);
assert.strictEqual(browsing.app.loading, false);
browsing.app.openFilters();
browsing.requests[0].done(null, { Items: [], TotalRecordCount: 0 });
assert.strictEqual(browsing.app.currentFolder, 'movies');
assert.strictEqual(browsing.app.loading, true);
browsing.requests[1].done(null, { Items: [] });
assert.strictEqual(remote(browsing, 461), true);
browsing.requests[2].done(null, { AudioLanguages: ['eng'] });
assert.strictEqual(browsing.requests.length, 3);
assert.strictEqual(browsing.app.screen, 'browser');
assert.strictEqual(browsing.app.loading, false);

restored.app.showScreen('filters');
assert.strictEqual(restored.elements.codecInfo.style.display, 'none');
restored.elements.filterSearch.focus();
restored.app.cancelFilters();
assert.strictEqual(restored.document.activeElement, restored.body);

restored.app.clearSavedSession = function () { return null; };
restored.app.signOut();
restored.app.setVisible(false);
restored.requests[restored.requests.length - 1].done(null);
assert.strictEqual(restored.elements.greeting.textContent, 'Jellyfin');
assert.strictEqual(restored.document.activeElement, restored.body);

var home = createApp(saved);
home.app.setVisible(true);
var libraries = [
    { Id: 'm', Name: 'Filme', CollectionType: 'movies', IsFolder: true },
    { Id: 's', Name: 'Serien', CollectionType: 'tvshows', IsFolder: true },
    { Id: '3' }, { Id: '4' }, { Id: '5' }, { Id: '6' }
];
home.requests[0].done(null, { Items: libraries });
function homeKey(code) {
    home.app.handleKeyDown({ keyCode: code, preventDefault: function () {} });
}
assert.ok(home.requests[2].url.indexOf('/UserItems/Resume?') === 0);
assert.ok(home.requests[3].url.indexOf('ParentId=m') !== -1);
assert.ok(home.requests[4].url.indexOf('ParentId=s') !== -1);
assert.strictEqual(home.app.homeRows[2].title, 'Recently added in Filme');
assert.strictEqual(home.app.homeRows[3].title, 'Recently added in Serien');
function checkShelf(start, cursor) {
    var row = home.app.homeRows[0];
    assert.deepStrictEqual([row.start, row.cursor], [start, cursor]);
}
checkShelf(0, 0);
var viewport = { clientHeight: 470, children: [{ offsetHeight: 188 }] };
home.app.scrollHome(viewport);
assert.strictEqual(viewport.scrollTop, 0);
assert.strictEqual(home.elements.homeThumb.style.height, '62.5%');
for (var k = 0; k < 5; k++) {
    homeKey(39);
}
checkShelf(1, 5);
for (var left = 0; left < 4; left++) {
    homeKey(37);
}
checkShelf(1, 1);
for (var right = 0; right < 4; right++) {
    homeKey(39);
}
checkShelf(1, 5);
assert.strictEqual(home.app.selectedItem().Id, '6');
home.requests[4].done(null, [
    { Type: 'Episode', Id: 'episode', SeriesId: 'show', SeriesName: 'Example' },
    { Type: 'Series', Id: 'show', Name: 'Example' },
    { Type: 'Season', Id: 'season', SeriesId: 'other', SeriesName: 'Other' }
]);
assert.strictEqual(home.app.homeRows[3].list.length, 2);
homeKey(40);
assert.strictEqual(home.app.selectedItem().Id, 'other');
homeKey(37);
assert.strictEqual(home.app.selectedItem().Id, 'show');
home.app.scrollHome(viewport);
assert.strictEqual(viewport.scrollTop, 282);
assert.strictEqual(home.elements.homeThumb.style.top, '37.5%');
home.requests[3].done(null, [{ Id: 'film', Type: 'Movie' }]);
home.requests[2].done(null, { Items: [{ Id: 'resume', Type: 'Episode', UserData: { PlaybackPositionTicks: 500000000 } }] });
assert.strictEqual(home.app.selectedItem().Id, 'show');
homeKey(13);
assert.ok(home.requests[5].url.indexOf('ParentId=show') !== -1);
home.requests[5].done(null, { Items: [], TotalRecordCount: 0 });
homeKey(461);
home.requests[6].done(null, { Items: libraries });
assert.strictEqual(home.app.selectedItem().Id, 'show');
homeKey(38);
assert.strictEqual(home.app.selectedItem().Id, 'film');
home.app.scrollHome(viewport);
assert.strictEqual(viewport.scrollTop, 188);
homeKey(38);
assert.strictEqual(home.app.selectedItem().Id, 'resume');
homeKey(38);
assert.strictEqual(home.app.selectedItem().Id, 's');
homeKey(40);
home.app.playVideo = function (item) { home.played = item; };
homeKey(415);
assert.strictEqual(home.played.UserData.PlaybackPositionTicks, 500000000);
home.requests[7].done(null, { Items: [] });
assert.strictEqual(home.app.shelfVisible(home.app.homeRows[1]), false);
homeKey(40);
assert.strictEqual(home.app.selectedItem().Id, 'film');
home.app.scrollHome(viewport);
assert.strictEqual(viewport.scrollTop, 0);
assert.strictEqual(home.elements.homeScroll.style.visibility, 'visible');
homeKey(40);
home.app.scrollHome(viewport);
assert.strictEqual(viewport.scrollTop, 94);
home.requests[8].done(null, []);
home.app.scrollHome(viewport);
assert.strictEqual(viewport.scrollTop, 0);
assert.strictEqual(home.elements.homeScroll.style.visibility, 'hidden');
assert.strictEqual(home.app.selectedItem().Id, 'show');
console.log('Focus tests passed.');
