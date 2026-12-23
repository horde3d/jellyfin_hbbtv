var assert = require('assert');
var loadApp = require('./load-app');

function createNode() {
    return {
        children: [],
        style: {},
        clientWidth: 180,
        clientHeight: 165,
        appendChild: function (child) {
            child.parentNode = this;
            this.children.push(child);
        }
    };
}

function renderPoster(pixelRatio, item) {
    var elements = {
        browser: createNode(),
        items: createNode(),
        heading: createNode(),
        galleryInfo: createNode()
    };
    var app = {
        window: { devicePixelRatio: pixelRatio },
        document: {
            getElementById: function (id) { return elements[id]; },
            createElement: createNode
        }
    };
    loadApp(app);
    app.items = [item || { Id: 'item', Name: 'Poster', ImageTags: { Primary: 'tag' } }];
    app.totalItems = 1;
    app.token = 'token';
    app.showSelectedTitle = function () {};
    app.renderItems();
    return { app: app, frame: elements.items.children[0].children[0] };
}

[
    { ratio: undefined, size: '180&maxHeight=165' },
    { ratio: 1, size: '180&maxHeight=165' },
    { ratio: 1.5, size: '270&maxHeight=248' },
    { ratio: 3, size: '540&maxHeight=495' },
    { ratio: 0, size: '180&maxHeight=165' },
    { ratio: NaN, size: '180&maxHeight=165' },
    { ratio: Infinity, size: '180&maxHeight=165' }
].forEach(function (test) {
    var result = renderPoster(test.ratio);
    var image = result.frame.children[0];
    assert.ok(image.src.indexOf('?maxWidth=' + test.size + '&tag=tag&ApiKey=token') !== -1);
    image.naturalWidth = 165;
    image.naturalHeight = 248;
    image.onload();
    assert.strictEqual(image.style.width, '110px');
    assert.strictEqual(image.style.height, '165px');
});

var episode = renderPoster(1.5, {
    Id: 'episode',
    Name: 'Episode',
    SeriesId: 'series',
    SeriesPrimaryImageTag: 'series-tag'
});
assert.ok(episode.frame.children[0].src.indexOf('/Items/series/Images/Primary?maxWidth=270') !== -1);
assert.ok(episode.frame.children[0].src.indexOf('&tag=series-tag&') !== -1);
assert.strictEqual(renderPoster(3, { Id: 'item', Name: 'No artwork' }).frame.children[0].textContent, 'No artwork');

console.log('Poster density tests passed.');
