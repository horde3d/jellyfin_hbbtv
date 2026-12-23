var receiverLines = null;
var receiverPage = 0;
var logRun = '';
var logSequence = 0;
var logState = 'off';
var lastStreamLog = '';
var testRun = null;
var testSummary = null;
var comparisonIds = [
    '00000000000000000000000000000001',
    '00000000000000000000000000000002',
    '00000000000000000000000000000003'
];
var comparison = null;
var diagnosticPage = null;
var manualVideo = null;
var lastVideo = null;

var profileIndex = 0;

var diagnosticCookie = 'hbbtv_error_diagnostics';
var diagnosticEvents = [];
var diagnosticsLoaded = false;
var diagnosticStorageError = false;

window.onerror = function (message, source, line, column) {
    reportException('uncaught', line, column);
    return false;
};
if ('onunhandledrejection' in window) {
    window.onunhandledrejection = function () {
        reportException('unhandled-rejection');
    };
}

function renderDiagnostics() {
    var output = element('errorDiagnostics');
    if (!output) {
        return;
    }
    output.textContent = diagnosticEvents.length ?
        'Errors (newest first): ' + diagnosticEvents.join(', ') : '';
    if (diagnosticStorageError) {
        output.textContent += ' Error log could not be saved or read.';
    }
    output.style.display = screen === 'profiles' && receiverLines && output.textContent ? 'block' : 'none';
}

function loadDiagnostics() {
    if (diagnosticsLoaded) {
        return;
    }
    diagnosticsLoaded = true;
    try {
        var saved = getCookie(diagnosticCookie);
        if (saved) {
            var events = decodeURIComponent(saved).split(',');
            var removedTestEvents = false;
            for (var i = 0; i < events.length && diagnosticEvents.length < 5; i++) {
                if (/^native-(seek|resume)-/.test(events[i])) {
                    removedTestEvents = true;
                    continue;
                }
                if (/^[a-z0-9-]+(?::[0-9]+(?::[0-9]+)?)?$/.test(events[i])) {
                    diagnosticEvents.push(events[i]);
                }
            }
            if (removedTestEvents) {
                var value = encodeURIComponent(diagnosticEvents.join(','));
                var expires = new Date(new Date().getTime() + 24 * 60 * 60 * 1000);
                document.cookie = diagnosticCookie + '=' + value +
                    '; expires=' + expires.toUTCString() + '; path=/; SameSite=Lax';
                if (getCookie(diagnosticCookie) !== value) {
                    throw new Error('Diagnostic cookie was rejected.');
                }
            }
        }
    } catch (error) {
        diagnosticEvents.push('diagnostics-read');
        diagnosticStorageError = true;
    }
}

function reportException(code, line, column) {
    if (currentVideo) {
        playbackLog('exception', code);
    }
    loadDiagnostics();
    if (typeof line === 'number' && isFinite(line) && line >= 0) {
        code += ':' + Math.floor(line);
        if (typeof column === 'number' && isFinite(column) && column >= 0) {
            code += ':' + Math.floor(column);
        }
    }
    diagnosticEvents.unshift(code);
    diagnosticEvents = diagnosticEvents.slice(0, 5);
    try {
        var value = encodeURIComponent(diagnosticEvents.join(','));
        var expires = new Date(new Date().getTime() + 24 * 60 * 60 * 1000);
        document.cookie = diagnosticCookie + '=' + value +
            '; expires=' + expires.toUTCString() + '; path=/; SameSite=Lax';
        if (getCookie(diagnosticCookie) !== value) {
            throw new Error('Diagnostic cookie was rejected.');
        }
    } catch (error) {
        diagnosticStorageError = true;
    }
    renderDiagnostics();
}

function diagnosticMenu() {
    comparison = null;
    receiverLines = null;
    testSummary = null;
    manualVideo = null;
    normalChoice = null;
    showScreen('profiles');
    var rows = [
        { label: 'Compare three movies', action: 'compare' },
        { label: 'Receiver capabilities and errors', action: 'receiver' },
        { label: 'Server logging', action: 'log' },
        { label: 'Search videos by title', action: 'search' }
    ];
    if (lastVideo) {
        rows.push({ label: 'Last played: ' + lastVideo.Name, item: lastVideo });
    }
    var page = { rows: rows, index: 0 };
    diagnosticPage = page;
    renderDiagnosticList();
    request('GET', '/Items?UserId=' + encodeURIComponent(userId) + '&Ids=' + comparisonIds.join(',') +
        '&EnableImages=false&EnableUserData=false', null, function (error, result) {
        if (page !== diagnosticPage || manualVideo || receiverLines || comparison) {
            return;
        }
        if (error || !result || !Array.isArray(result.Items)) {
            status(error || 'Could not load comparison movies.');
            return;
        }
        for (var i = 0; i < comparisonIds.length; i++) {
            for (var j = 0; j < result.Items.length; j++) {
                var item = result.Items[j];
                if (item.Id === comparisonIds[i] && item.MediaType === 'Video') {
                    rows.push({ label: 'Reference ' + (i + 1) + ': ' + item.Name, item: item });
                    break;
                }
            }
        }
        renderDiagnosticList();
    });
}

function renderDiagnosticList() {
    var page = diagnosticPage;
    var list = element('profileList');
    list.textContent = '';
    element('profileTitle').textContent = page.query ? 'Matches: ' + page.query : 'Diagnostics';
    status(page.query ? 'Videos ' + (page.offset + 1) + '-' + (page.offset + page.rows.length) +
        ' of ' + page.total : 'Choose a tool or a video to test.');
    for (var i = 0; i < page.rows.length; i++) {
        var row = document.createElement('div');
        row.textContent = page.rows[i].label;
        row.className = i === page.index ? 'selected' : '';
        list.appendChild(row);
    }
    element('profileControls').textContent = page.query ? 'Left/Right: previous or next page' : 'Server log: ' + logState;
    element('profileHelp').textContent = 'Up/Down: select    OK: open    Back: ' + (page.query ? 'search' : 'libraries');
}

function openDiagnosticSearch(message) {
    diagnosticPage = { search: true };
    element('diagnosticSearch').style.display = 'block';
    element('profileList').textContent = '';
    element('profileTitle').textContent = 'Search videos';
    status(message || 'Enter part of the title.');
    element('profileControls').textContent = '';
    element('profileHelp').textContent = 'Down: Search button    OK: select    Back: diagnostics';
    element('testTitle').focus();
}

function searchDiagnosticVideos(offset) {
    var page = diagnosticPage;
    if (!page || page.busy) {
        return;
    }
    var query = element('testTitle').value.replace(/^\s+|\s+$/g, '');
    if (!query) {
        openDiagnosticSearch('Enter at least one character.');
        return;
    }
    offset = typeof offset === 'number' ? offset : 0;
    page.busy = true;
    status('Searching...');
    request('GET', '/Items?UserId=' + encodeURIComponent(userId) +
        '&Recursive=true&MediaTypes=Video&IsFolder=false&EnableImages=false&EnableUserData=false' +
        '&SortBy=SortName&SortOrder=Ascending&EnableTotalRecordCount=true&Limit=8&StartIndex=' + offset +
        '&SearchTerm=' + encodeURIComponent(query), null, function (error, result) {
        if (diagnosticPage !== page) {
            return;
        }
        page.busy = false;
        if (error || !result || !Array.isArray(result.Items) || typeof result.TotalRecordCount !== 'number') {
            status(error || 'Invalid search results.');
            return;
        }
        if (!result.Items.length) {
            openDiagnosticSearch('No matching videos. Try another title.');
            return;
        }
        if (page.search) {
            document.activeElement.blur();
            element('diagnosticSearch').style.display = 'none';
        }
        var rows = [];
        for (var i = 0; i < result.Items.length; i++) {
            var item = result.Items[i];
            rows.push({ label: (item.SeriesName ? item.SeriesName + ' - ' : '') + item.Name +
                (item.ProductionYear ? ' (' + item.ProductionYear + ')' : ''), item: item });
        }
        diagnosticPage = { rows: rows, index: 0, query: query, offset: offset, total: result.TotalRecordCount };
        renderDiagnosticList();
    });
}

function openManualProfiles(item) {
    manualVideo = item;
    normalChoice = null;
    profileIndex = 0;
    nativeControls = false;
    testSummary = null;
    showScreen('profiles');
    element('profileTitle').textContent = item.Name;
    renderPlaybackChoices();
}

function diagnosticKey(code, back) {
    var page = diagnosticPage;
    if (page.search) {
        if (back && !(code === 8 && document.activeElement === element('testTitle'))) {
            document.activeElement.blur();
            diagnosticMenu();
        } else if (code === 38 || code === 40) {
            element(code === 40 ? 'testSearch' : 'testTitle').focus();
        } else if (code === 13 && document.activeElement === element('testSearch')) {
            searchDiagnosticVideos();
        } else {
            return false;
        }
    } else if (back) {
        if (page.query) {
            openDiagnosticSearch();
        } else {
            diagnosticPage = null;
            showScreen('browser');
            status('Select an item.');
        }
    } else if (!page.busy && (code === 38 || code === 40)) {
        page.index = (page.index + page.rows.length + (code === 40 ? 1 : -1)) % page.rows.length;
        renderDiagnosticList();
    } else if (page.query && (code === 37 || code === 39)) {
        var offset = page.offset + (code === 37 ? -8 : 8);
        if (offset >= 0 && offset < page.total) {
            searchDiagnosticVideos(offset);
        }
    } else if (!page.busy && code === 13) {
        var row = page.rows[page.index];
        if (row.item) {
            openManualProfiles(row.item);
        } else if (row.action === 'search') {
            openDiagnosticSearch();
        } else if (row.action === 'compare') {
            openComparison();
        } else if (row.action === 'log') {
            togglePlaybackLog();
        } else if (row.action === 'receiver') {
            receiverLines = receiverReport();
            receiverPage = 0;
            renderReceiverPage();
        }
    }
    return true;
}

function renderPlaybackChoices() {
    var list = element('profileList');
    list.textContent = '';
    var first = Math.floor(profileIndex / 8) * 8;
    status('Playback profiles ' + (first / 8 + 1) + '/2 - Up from Automatic for diagnostics');
    element('profileHelp').textContent = 'Up/Down: select    OK: choose    Back: cancel    Log: ' + logState;
    for (var i = first; i < Math.min(first + 8, playbackChoices.length); i++) {
        var row = document.createElement('div');
        row.textContent = playbackChoices[i].label;
        row.className = i === profileIndex ? 'selected' : '';
        list.appendChild(row);
    }
    var choice = playbackChoices[profileIndex];
    element('profileControls').textContent = choice.sequence ?
        'OK: start at zero with logging' :
        choice.diagnostics ? 'OK: inspect receiver reports locally' :
        choice.container ?
        'Left/Right: seek and resume using ' + (nativeControls ? 'native player controls' : 'server restart') :
        (choice.direct ? 'Native player controls only. No transcoding or fallback.' :
            'Native controls for originals; server restart for generated streams.');
}

function logBufferState(state) {
    if (bufferState !== state) {
        if (state !== 'playing' || bufferState) {
            playbackLog('buffer', state, playbackPosition());
        }
        bufferState = state;
    }
}

function sampleClock(position, now) {
    if (playbackPaused()) {
        clockSample = null;
        return;
    }
    if (!clockSample) {
        clockSample = { position: position, moved: now, logged: now, stalled: false };
        return;
    }
    var sample = clockSample;
    if (position < sample.position - 0.5) {
        playbackLog('jump', 'backward from ' + sample.position.toFixed(1), position);
        if (testRun) {
            testRun.anomaly = 'Clock reset';
        }
    }
    if (Math.abs(position - sample.position) >= 0.1) {
        sample.moved = now;
        sample.position = position;
        sample.stalled = false;
    } else if (!sample.stalled && now - sample.moved >= 5000) {
        sample.stalled = true;
        playbackLog('stall', 'Clock unchanged for 5s', position);
        if (testRun) {
            testRun.anomaly = 'Clock stalled';
        }
    }
    if (now - sample.logged >= 3000) {
        sample.logged = now;
        playbackLog('position', bufferState || 'playing', position);
    }
}

function sequenceProfiles() {
    var profiles = [];
    for (var i = 0; i < playbackChoices.length; i++) {
        var choice = playbackChoices[i];
        if (!choice.diagnostics && !choice.sequence) {
            profiles.push(i);
        }
    }
    return profiles;
}

function focusedProfiles() {
    return [0, 5, 7];
}

function focusedChoice(index) {
    if (index !== 0) {
        return playbackChoices[index];
    }
    return preferredChoice();
}

function openComparison() {
    var page = { movies: [], movie: 0, profile: 0, focused: true, profiles: focusedProfiles() };
    comparison = page;
    showScreen('profiles');
    status('Checking the three test movies...');
    element('profileTitle').textContent = 'Run test sequence';
    element('profileList').textContent = '';
    element('profileControls').textContent = '';
    element('profileHelp').textContent = 'Back: libraries';
    request('GET', '/Items?UserId=' + encodeURIComponent(userId) + '&Ids=' + comparisonIds.join(',') +
        '&EnableImages=false&EnableUserData=false', null, function (error, result) {
        if (comparison !== page) {
            return;
        }
        if (error || !result || !Array.isArray(result.Items)) {
            status(error || 'Could not read the test movies. Press Back.');
            return;
        }
        var movies = [];
        for (var i = 0; i < comparisonIds.length; i++) {
            for (var j = 0; j < result.Items.length; j++) {
                var movie = result.Items[j];
                if (movie.Id === comparisonIds[i] && movie.MediaType === 'Video') {
                    movies.push(movie);
                    break;
                }
            }
            if (movies.length !== i + 1) {
                status('Test movie ' + (i + 1) + ' is unavailable for this account. Press Back.');
                return;
            }
        }
        page.movies = movies;
        renderComparison();
    });
}

function renderComparison() {
    var page = comparison;
    var count = page.profiles.length;
    var remaining = (page.movies.length - page.movie) * count - page.profile;
    status('Run test sequence - ' + remaining + ' tests from selected starting point');
    element('profileTitle').textContent = page.focused ? 'Native seek and pause - Yellow: switch to full comparison' :
        'All profiles - Yellow: switch to native seek test';
    var list = element('profileList');
    list.textContent = '';
    for (var i = 0; i < page.movies.length; i++) {
        var row = document.createElement('div');
        row.textContent = (i + 1) + '. ' + page.movies[i].Name;
        row.className = i === page.movie ? 'selected' : '';
        list.appendChild(row);
    }
    var index = page.profiles[page.profile];
    var choice = page.focused ? focusedChoice(index) : playbackChoices[index];
    element('profileControls').textContent = 'Start at ' + (page.profile + 1) + '/' + count + ': ' + choice.label;
    element('profileHelp').textContent = 'Up/Down: movie    Left/Right: profile    OK: run from here    Back: libraries';
}

function startTestSequence() {
    if (broadcastState === 'pending') {
        status('Waiting for live TV to stop. Press OK to try again.');
        return;
    }
    var profiles = comparison ? comparison.profiles : sequenceProfiles();
    if (comparison) {
        nativeControls = false;
    }
    testRun = { profiles: profiles, menu: profileIndex, results: [], focused: !!(comparison && comparison.focused),
        movies: comparison ? comparison.movies : [manualVideo],
        start: comparison ? comparison.movie * profiles.length + comparison.profile : 0,
        help: element('playerHelp').textContent, temporaryLog: !logRun, timer: null };
    if (!logRun) {
        togglePlaybackLog();
    }
    startTestStep();
}

function startTestStep() {
    var run = testRun;
    var index = run.start + run.results.length;
    var count = run.profiles.length;
    var movie = Math.floor(index / count);
    run.item = run.movies[movie];
    profileIndex = run.profiles[index % count];
    run.choice = run.focused ? focusedChoice(profileIndex) : playbackChoices[profileIndex];
    run.checks = [];
    run.anomaly = '';
    run.observation = '';
    run.step = (index + 1) + '/' + (run.movies.length * count);
    if (comparison) {
        run.step += ' M' + (movie + 1) + ' P' + (index % count + 1);
        if (run.focused) {
            run.step = 'Seek ' + run.step;
        }
    }
    element('playerHelp').textContent = run.step + '  OK: picture + sound   Up: black   Down: silent   Right: skip   Back: cancel';
    run.timer = setTimeout(function () { finishTestStep('Start timeout'); }, 35000);
    playVideo(run.item, false, null, 0, 'Test ' + run.step);
}

// Native controls only. A successful API call alone does not count as a working seek.
function testNativeControls() {
    var run = testRun;
    var generation = playbackGeneration;
    function active() {
        return run === testRun && generation === playbackGeneration && currentVideo;
    }
    function later(fn, delay) {
        if (active()) {
            run.timer = setTimeout(function () {
                if (active()) {
                    fn();
                }
            }, delay);
        }
    }
    function record(name, result) {
        run.checks.push(name + ': ' + result);
        playbackLog('control', name + ': ' + result, playbackPosition());
    }
    function verify(name, target, next) {
        var first = null;
        var polls = 0;
        function poll() {
            var position = playbackPosition();
            var playing = oipfVideo ? oipfVideo.playState === 1 : !playbackPaused();
            if (playing && name === 'Resume' && position < target - 1) {
                record(name, 'not verified - reset');
                later(next, 2000);
                return;
            }
            if (playing && first === null && Math.abs(position - target) <= 3) {
                first = position;
            }
            if (playing && first !== null && position >= first + 1 && position <= first + 4) {
                record(name, 'clock OK');
            } else if (++polls < 9) {
                later(poll, 1000);
                return;
            } else {
                record(name, 'not verified');
            }
            later(next, 2000);
        }
        later(poll, 1000);
    }
    function done() {
        finishTestStep('Unrated');
    }
    function jump(name, target, next) {
        status('Test ' + run.step + ': ' + name + ' to ' + formatTime(target));
        if (seekPlayback(target, false)) {
            verify(name, target, next);
        } else if (active()) {
            record(name, 'rejected');
            later(next, 1000);
        }
    }
    function backward() {
        if (playbackPosition() < 16) {
            record('Back', 'not enough progress');
            later(done, 1000);
        } else {
            jump('Back', 5, done);
        }
    }
    function forward() {
        var duration = playbackDuration();
        var target = Math.floor(playbackPosition()) + 30;
        if (duration && target + 5 >= duration) {
            record('Forward', 'too short');
            later(backward, 1000);
        } else {
            jump('Forward', target, backward);
        }
    }
    function pause() {
        var before = playbackPosition();
        status('Test ' + run.step + ': pausing for 2 seconds');
        try {
            if (oipfVideo) {
                if (oipfVideo.play(0) === false) {
                    record('Pause', 'rejected');
                    later(forward, 1000);
                    return;
                }
            } else {
                element('video').pause();
            }
        } catch (error) {
            reportException('test-pause');
            record('Pause', 'error');
            later(forward, 1000);
            return;
        }
        later(function () {
            var held = playbackPaused() && Math.abs(playbackPosition() - before) <= 1;
            record('Pause', held ? 'held' : 'not verified');
            tryPlayVideo();
            if (active()) {
                verify('Resume', before, forward);
            }
        }, 2000);
    }
    later(pause, 6000);
}

function finishTestStep(result, cancel) {
    var run = testRun;
    if (!run) {
        return;
    }
    clearTimeout(run.timer);
    if (currentVideo) {
        var outcome = run.observation || result;
        if (run.focused && run.observation && result !== 'Unrated') {
            outcome += ' / ' + result;
        }
        if (run.anomaly) {
            outcome += ' / ' + run.anomaly;
        }
        playbackLog('test-result', run.step + ' ' + outcome, playbackPosition());
        var row = run.choice.label.slice(0, 42) + ': ' + outcome;
        if (run.checks.length) {
            row += '\n  ' + run.checks.slice(0, 2).join('   ') + '\n  ' + run.checks.slice(2).join('   ');
        }
        run.results.push(row);
        stopVideo();
    }
    if (!cancel && run.start + run.results.length < run.movies.length * run.profiles.length) {
        status('Next test...');
        run.timer = setTimeout(startTestStep, 1000);
        return;
    }
    testRun = null;
    profileIndex = run.menu;
    element('playerHelp').textContent = run.help;
    showScreen('profiles');
    testSummary = run.results;
    if (comparison) {
        comparison.start = run.start;
        comparison.cancelled = cancel;
        comparison.log = logState;
        comparison.last = Math.floor((run.start + run.results.length - 1) / run.profiles.length);
    }
    renderTestSummary(cancel);
    if (run.temporaryLog && logRun) {
        togglePlaybackLog();
    }
}

function renderTestSummary(cancel) {
    var rows = testSummary;
    var state = logState;
    if (comparison) {
        var count = comparison.profiles.length;
        var offset = comparison.movie * count - comparison.start;
        rows = rows.slice(Math.max(0, offset), offset + count);
        element('profileTitle').textContent = comparison.movies[comparison.movie].Name;
        state = comparison.log;
        cancel = comparison.cancelled;
    }
    var list = element('profileList');
    list.textContent = '';
    var text = document.createElement('pre');
    text.textContent = rows.join('\n');
    list.appendChild(text);
    status('Test sequence ' + (cancel ? 'cancelled' : 'complete') + ' - log: ' + state);
    element('profileControls').textContent = comparison && comparison.focused ?
        'Clock OK does not verify picture or sound. Unrated means no remote feedback.' :
        'Unrated means the player reported playing, not that picture and sound worked.';
    element('profileHelp').textContent = comparison ? 'Left/Right: movie results    OK or Back: diagnostics' :
        'OK or Back: return to profiles';
}

function testFailure(message) {
    if (testRun) {
        finishTestStep('Error');
    } else {
        status(message);
    }
}

function receiverReport() {
    var lines = [];
    function add(value) {
        var text = String(value).replace(/\s+/g, ' ');
        while (text.length) {
            lines.push(text.slice(0, 78));
            text = text.slice(78);
        }
    }
    var video = element('video');
    var mse = window.MediaSource || window.WebKitMediaSource;
    add('UA: ' + navigator.userAgent);
    var detectedProfiles = devicePlaybackProfile().DirectPlayProfiles;
    var dtsFormats = [];
    for (var d = 0; d < detectedProfiles.length; d++) {
        if (detectedProfiles[d].AudioCodec === 'dts') {
            dtsFormats.push(detectedProfiles[d].Container + '/' + detectedProfiles[d].VideoCodec);
        }
    }
    add('DTS profiles: ' + (dtsFormats.join('; ') || 'none detected'));
    add('Default player: ' + (usesOipfPlayer() ? 'OIPF' : 'HTML5') + ' | HTML5 play: ' + typeof video.play);
    add('MediaSource: ' + !!window.MediaSource + ' | WebKitMediaSource: ' + !!window.WebKitMediaSource);
    add('Script integrity: ' + ('integrity' in document.createElement('script')) + ' | Promise: ' + !!window.Promise);
    var caps = element('capabilities');
    var xml;
    try {
        xml = caps && caps.xmlCapabilities;
        if (xml) {
            var groups = ['video_profile', 'audio_profile', 'profilelist', 'video_display_format'];
            for (var g = 0; g < groups.length; g++) {
                var nodes = xml.getElementsByTagName(groups[g]);
                add('OIPF ' + groups[g] + ': ' + nodes.length);
                for (var n = 0; n < nodes.length; n++) {
                    var node = nodes[n];
                    var fields = [node.getAttribute('name') || node.textContent || '-'];
                    var attrs = node.attributes || [];
                    for (var a = 0; a < attrs.length; a++) {
                        if (attrs[a].name !== 'name') {
                            fields.push(attrs[a].name + '=' + attrs[a].value);
                        }
                    }
                    add(fields.join(' '));
                }
            }
        } else {
            add('OIPF XML unavailable');
        }
    } catch (error) {
        add('OIPF capability query failed');
    }
    var types = ['video/mpeg', 'video/mp2t', 'video/mp4',
        'video/x-matroska', 'video/webm',
        'video/mp4; codecs="avc1.640029, mp4a.40.2"', 'video/mp4; codecs="avc1.4d401f"',
        'video/mp4; codecs="mp4v.61"', 'video/mp4; codecs="hvc1.1.6.L93.B0"',
        'video/mp4; codecs="hev1.1.6.L93.B0"', 'video/webm; codecs="vp9"',
        'audio/mp4; codecs="mp4a.40.2"', 'audio/mp4; codecs="mp4a.40.5"',
        'audio/mp4; codecs="ac-3"', 'audio/mp4; codecs="ec-3"', 'audio/mpeg',
        'video/mp4; codecs="avc1.640029, dtsc"', 'video/mp2t; codecs="avc1.640029, dtsc"'];
    add('MIME type | HTML5 canPlayType | MSE (- = API missing)');
    for (var i = 0; i < types.length; i++) {
        var html = '-';
        var media = '-';
        try {
            if (video.canPlayType) {
                html = video.canPlayType(types[i]) || 'no';
            }
        } catch (htmlError) {
            html = 'error';
        }
        try {
            if (mse && mse.isTypeSupported) {
                media = mse.isTypeSupported(types[i]);
            }
        } catch (mseError) {
            media = 'error';
        }
        add(types[i] + ' | ' + html + ' | ' + media);
    }
    return lines;
}

function renderReceiverPage() {
    element('codecInfo').style.display = 'block';
    renderDiagnostics();
    var pages = Math.ceil(receiverLines.length / 14);
    receiverPage = (receiverPage + pages) % pages;
    status('Receiver diagnostics ' + (receiverPage + 1) + '/' + pages);
    var list = element('profileList');
    list.textContent = '';
    var text = document.createElement('pre');
    text.textContent = receiverLines.slice(receiverPage * 14, receiverPage * 14 + 14).join('\n');
    list.appendChild(text);
    element('profileControls').textContent = 'Reported capabilities are not a playback guarantee.';
    showLogState();
}

function showLogState() {
    if (screen === 'profiles' && receiverLines) {
        element('profileHelp').textContent = 'Arrows: page    Back: profiles    OK: toggle server log (' + logState + ')';
    } else if (screen === 'profiles' && diagnosticPage && diagnosticPage.rows && !diagnosticPage.query &&
            !comparison && !manualVideo) {
        element('profileControls').textContent = 'Server log: ' + logState;
    }
}

function togglePlaybackLog() {
    if (logRun) {
        logRun = '';
        logState = 'off';
    } else {
        logRun = new Date().getTime().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
        logSequence = 0;
        logState = 'testing';
        playbackLog('enabled');
    }
    showLogState();
}

// Do not use request(): Jellyfin credentials and playback URLs must stay out of diagnostics.
function playbackLog(event, detail, position) {
    if (!logRun) {
        return;
    }
    var run = logRun;
    var xhr;
    var timer;
    var finished = false;
    function complete(code) {
        if (finished || run !== logRun) {
            return;
        }
        finished = true;
        clearTimeout(timer);
        if (code === 204) {
            logState = 'on';
        } else {
            logRun = '';
            logState = code ? 'failed HTTP ' + code : 'connection failed';
        }
        showLogState();
    }
    try {
        var choice = activeChoice();
        var receiver = /(?:DMR-|TX-|DIGA|VIERA)[a-z0-9-]*/i.exec(navigator.userAgent);
        var record = { run: run, seq: ++logSequence, event: event, receiver: receiver ? receiver[0] : 'unknown' };
        function field(name, value) {
            if (typeof value === 'string' && /^[a-zA-Z0-9 .,():_/-]+$/.test(value)) {
                record[name] = value.slice(0, 256);
            }
        }
        field('deviceId', deviceId);
        if (currentVideo) {
            record.attempt = playbackGeneration;
            field('item', currentVideo.Id);
            field('source', currentMediaSourceId);
            if (currentMediaSourceId) {
                field('playSessionId', playSessionId);
            }
            field('profile', choice.label);
            record.player = usesOipfPlayer() ? 'OIPF' : 'HTML5';
        }
        field('detail', detail);
        if (typeof position === 'number' && isFinite(position)) {
            record.position = Math.max(0, Math.floor(position));
        }
        if (event === 'selected') {
            var source = playbackInfoSource;
            field('method', currentPlayMethod);
            field('video', sourceCodecs(source, 'Video'));
            field('audio', sourceCodecs(source, 'Audio'));
            if (currentPlayMethod === 'DirectPlay') {
                field('container', source.Container);
            } else {
                field('container', source.TranscodingContainer || currentTranscodeContainer);
                field('targetVideo', requestedStreamCodec(source, 'VideoCodec'));
                field('targetAudio', requestedStreamCodec(source, 'AudioCodec'));
                field('reasons', requestedStreamCodec(source, 'TranscodeReasons'));
            }
        }
        xhr = new XMLHttpRequest();
        xhr.open('POST', '/playback-log.php', true);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.onreadystatechange = function () {
            if (xhr.readyState === 4) {
                complete(xhr.status);
            }
        };
        timer = setTimeout(function () {
            complete(0);
            xhr.abort();
        }, 8000);
        xhr.send(JSON.stringify(record));
    } catch (error) {
        complete(0);
    }
}
