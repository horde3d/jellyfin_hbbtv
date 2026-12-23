var fs = require('fs');
var path = require('path');
var vm = require('vm');

var root = path.join(__dirname, '..', 'src');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var scripts = [];
html.replace(/<script\b[^>]*\bsrc="\/([^"]+\.js)"/g, function (match, file) {
    scripts.push(new vm.Script(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file }));
});

module.exports = function (app) {
    vm.createContext(app);
    scripts.forEach(function (script) { script.runInContext(app); });
};
module.exports.html = html;
