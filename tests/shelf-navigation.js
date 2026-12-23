var assert = require('assert');
var loadApp = require('./load-app');

function node() {
    var element = {
        children: [],
        style: {},
        attributes: {},
        appendChild: function (child) {
            child.parentNode = this;
            this.children.push(child);
        },
        setAttribute: function (name, value) { this.attributes[name] = value; }
    };
    Object.defineProperty(element, 'firstChild', {
        get: function () { return this.children[0]; }
    });
    Object.defineProperty(element, 'textContent', {
        get: function () { return this.text || ''; },
        set: function (value) {
            this.text = value;
            this.children = [];
        }
    });
    return element;
}

var elements = {
    browser: node(), items: node(), heading: node(), galleryInfo: node(),
    selectedTitle: node(), watchedHelp: node(), status: node(),
    openAction: node(), quickPlayHelp: node(), quickPlayAction: node(), yellowAction: node()
};
var app = {
    window: {},
    document: {
        getElementById: function (id) { return elements[id]; },
        createElement: node
    }
};
loadApp(app);
app.scrollHome = function () {};

function items(count) {
    var list = [];
    for (var i = 0; i < count; i++) {
        list.push({ Id: String(i), Name: 'Item ' + i });
    }
    return list;
}

var longRow = { title: 'Long row', list: items(6), cursor: 0, start: 0 };
var shortRow = { title: 'Short row', list: items(4), cursor: 0, start: 0 };
app.homeRows = [longRow, shortRow];
app.homeIndex = 0;
app.renderItems();

assert.strictEqual(longRow.section.className, 'shelf active');
assert.strictEqual(longRow.section.children.length, 6);
assert.strictEqual(longRow.count.textContent, '1 / 6  >');
assert.strictEqual(shortRow.count.textContent, '1 / 4  >');
assert.strictEqual(shortRow.section.className, 'shelf');
assert.strictEqual(shortRow.section.children.length, 5);

var firstCard = longRow.section.children[1];
app.moveHome(39);
assert.strictEqual(longRow.section.children[1], firstCard);
assert.strictEqual(longRow.count.textContent, '<  2 / 6  >');

for (var i = 0; i < 4; i++) {
    app.moveHome(39);
}
assert.strictEqual(longRow.cursor, 5);
assert.strictEqual(longRow.count.textContent, '<  6 / 6');
assert.strictEqual(longRow.section.children.length, 6);
assert.strictEqual(longRow.section.children[5].className, 'item selected');
app.moveHome(39);
assert.strictEqual(longRow.cursor, 5);

app.moveHome(40);
assert.strictEqual(shortRow.cursor, 3);
assert.strictEqual(longRow.section.className, 'shelf');
assert.strictEqual(shortRow.count.textContent, '<  4 / 4');
app.moveHome(37);
app.moveHome(38);
assert.strictEqual(longRow.start, 1);
assert.strictEqual(longRow.cursor, 3);
assert.strictEqual(longRow.section.children[3].className, 'item selected');
assert.strictEqual(longRow.count.textContent, '<  4 / 6  >');

app.setHomeItems(longRow, items(3));
app.renderItems();
assert.strictEqual(longRow.section.className, 'shelf active');
assert.strictEqual(longRow.section.children.length, 4);
app.setHomeItems(longRow, items(5));
app.renderItems();
assert.strictEqual(longRow.count.textContent, '<  3 / 5  >');
assert.strictEqual(app.shelfPosition({ list: [] }), '');
assert.strictEqual(app.shelfPosition({ list: items(1), cursor: 0 }), '1 / 1');

app.visible = true;
app.screen = 'browser';
app.userId = 'user';
var requests = [];
app.request = function (method, path, data, done) {
    requests.push([method, path]);
    done(null, { Played: method === 'POST' });
};
app.refreshHome = function () {};
function checkBlue(enabled) {
    var handled = false;
    var count = requests.length;
    var status = elements.status.textContent;
    assert.strictEqual(elements.watchedHelp.style.display, enabled ? '' : 'none');
    assert.strictEqual(elements.quickPlayHelp.style.display, enabled ? '' : 'none');
    assert.strictEqual(elements.openAction.textContent, enabled ? 'Details' : 'Open');
    app.handleKeyDown({ keyCode: 406, preventDefault: function () { handled = true; } });
    assert.strictEqual(handled, enabled);
    assert.strictEqual(requests.length, count + (enabled ? 1 : 0));
    if (!enabled) {
        assert.strictEqual(elements.status.textContent, status);
    }
}

app.setHomeItems(longRow, [{ Id: 'series', Type: 'Series', MediaType: 'Video' }]);
app.setHomeItems(shortRow, [{ Id: 'episode', Type: 'Episode' }]);
app.renderItems();
checkBlue(false);
app.moveHome(40);
checkBlue(true);
checkBlue(true);
assert.deepStrictEqual(requests, [
    ['POST', '/Users/user/PlayedItems/episode'],
    ['DELETE', '/Users/user/PlayedItems/episode']
]);
app.moveHome(38);
checkBlue(false);

app.currentFolder = 'library';
app.items = [{ Id: 'movie', Type: 'Movie' }, { IsFolder: true, MediaType: 'Video' }, { Type: 'Season' }];
app.renderItems();
checkBlue(true);
app.selectOnPage(1);
checkBlue(false);
app.selectOnPage(2);
checkBlue(false);
app.items = [];
app.renderItems();
checkBlue(false);

var html = loadApp.html;
html.replace(/id="(detail\w+)"/g, function (match, id) { elements[id] = node(); });
app.showScreen = function (screen) { app.screen = screen; };
var played = [];
app.playVideo = function (item, force, container, start) { played.push([item.Id, start]); };
var pending = [];
app.request = function (method, url, data, done) { pending.push({ url: url, done: done }); };
function key(code) {
    var handled = false;
    app.handleKeyDown({ keyCode: code, preventDefault: function () { handled = true; } });
    return handled;
}
var movie = {
    Id: 'film', Name: 'Movie', Type: 'Movie', Overview: 'Story',
    UserData: { PlaybackPositionTicks: 650000000 },
    People: [{ Id: 'actor', Name: 'Actor', Role: 'Captain', Type: 'Actor' }],
    RemoteTrailers: [{ Url: 'https://www.youtube.com/watch?v=abcdefghijk&t=1' }],
    MediaStreams: [{ Type: 'Video', Width: 1920, Height: 1080 }, { Type: 'Audio', Language: 'ger' }]
};
app.items = [{ Type: 'Series' }, movie];
app.selected = 0;
app.renderItems();
assert.strictEqual(key(415), false);
app.selectOnPage(1);
assert.strictEqual(elements.quickPlayAction.textContent, 'Resume');
app.window.KeyEvent = { VK_PLAY_PAUSE: 999 };
key(999);
assert.deepStrictEqual(played, [['film', undefined]]);
assert.strictEqual(pending.length, 0);
key(13);
assert.strictEqual(app.screen, 'details');
assert.strictEqual(pending[0].url, '/Items/film?UserId=user');
pending.shift().done(null, movie);
assert.strictEqual(played.length, 1);
assert.strictEqual(elements.detailOverview.textContent, 'Story');
assert.strictEqual(elements.detailStreams.textContent, '1920x1080  |  Audio: DE');
assert.strictEqual(elements.detailOK.textContent, 'Resume 1:05');
assert.ok(pending[0].url.indexOf('/Items/film/Similar?') === 0);
var similar = items(7);
similar.forEach(function (video) { video.Type = 'Movie'; });
pending.shift().done(null, { Items: similar });
key(39);
key(13);
assert.deepStrictEqual(played.pop(), ['film', 0]);
key(39);
key(13);
assert.strictEqual(elements.detailContent.firstChild.src,
    'https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1&playsinline=1');
assert.ok(/^Loading YouTube/.test(elements.detailOverlayHelp.textContent));
var frame = elements.detailContent.firstChild;
frame.onload();
assert.ok(/^YouTube: youtu.be/.test(elements.detailOverlayHelp.textContent));
assert.strictEqual(app.youtubeTrailer([{ Url: 'https://notyoutube.com/watch?v=abcdefghijk' }]), '');
key(461);
assert.strictEqual(elements.detailContent.children.length, 0);
assert.strictEqual(frame.onload, null);
key(39);
key(13);
assert.ok(elements.detailContent.textContent.indexOf('Story') !== -1);
key(461);
key(40);
assert.strictEqual(elements.detailWatched.style.display, 'none');
assert.strictEqual(key(415), false);
key(13);
pending.shift().done(null, { Id: 'actor', Name: 'Actor', Overview: 'Biography' });
assert.ok(pending[0].url.indexOf('PersonIds=actor') !== -1);
pending.shift().done(null, { Items: [movie] });
assert.strictEqual(elements.detailOverview.textContent, 'Biography');
key(40);
key(415);
assert.deepStrictEqual(played.pop(), ['film', undefined]);
key(461);
assert.strictEqual(app.detailPage.row, 1);
key(40);
for (var move = 0; move < 6; move++) {
    key(39);
}
key(415);
assert.deepStrictEqual(played.pop(), ['6', undefined]);
key(13);
assert.ok(pending[0].url.indexOf('/Items/6?') === 0);
key(461);
pending.shift().done(null, similar[6]);
assert.strictEqual(app.detailPage.item.Id, 'film');
assert.strictEqual(app.focusedDetailVideo(app.detailPage).Id, '6');
app.refreshDetailProgress(similar[6], null);
pending.shift().done(null, { Id: '6', UserData: { PlaybackPositionTicks: 900000000 } });
assert.strictEqual(elements.detailPlayLabel.textContent, 'Resume');
key(406);
assert.strictEqual(pending[0].url, '/Users/user/PlayedItems/6');
pending.shift().done(null, { Played: true });
assert.strictEqual(app.focusedDetailVideo(app.detailPage).UserData.Played, true);
key(461);
assert.strictEqual(app.screen, 'browser');
assert.strictEqual(app.selected, 1);
assert.ok(pending[0].url.indexOf('ParentId=library') !== -1);
pending.shift().done(null, { Items: app.items, TotalRecordCount: 2 });
key(13);
pending.shift().done('Offline');
assert.ok(elements.status.textContent.indexOf('Offline') !== -1);
key(415);
assert.deepStrictEqual(played.pop(), ['film', undefined]);
key(406);
assert.strictEqual(app.loading, true);
var abandoned = pending.shift();
key(461);
assert.strictEqual(app.screen, 'browser');
assert.strictEqual(app.loading, false);
key(406);
abandoned.done('Late error');
assert.strictEqual(app.loading, true);
assert.notStrictEqual(elements.status.textContent, 'Late error');
pending.shift().done(null, { Played: true });

for (var depth = 0; depth < 16; depth++) {
    app.openDetails(movie, false);
    pending.shift().done(null, movie);
    pending.shift().done(null, { Items: [] });
}
var historyDepth = 0;
for (var page = app.detailPage; page; page = page.parent) {
    historyDepth++;
}
assert.strictEqual(historyDepth, 12);
app.refreshDetailProgress(movie, null);
var progress = pending.shift();
key(461);
var previousStatus = elements.status.textContent;
progress.done('Obsolete progress');
assert.strictEqual(elements.status.textContent, previousStatus);

console.log('Shelf navigation and details tests passed.');
