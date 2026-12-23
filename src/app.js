var broadcastState = 'idle';
var broadcastTimer = null;
var broadcastGeneration = 0;
var pendingVideo = null;
var pendingStart;

var appObject = null;
var visible = false;
var exiting = false;
var screen = 'login';

var loading = false;

function element(id) {
    return document.getElementById(id);
}

function status(message) {
    element('status').textContent = message;
    if (screen === 'player' && visible) {
        showPlayerOverlay();
    }
}

function requestKeys() {
    if (!appObject) {
        return;
    }
    try {
        // VCR (0x20) includes the transport keys, not just navigation.
        var keys = exiting ? 0 : (visible ? 63 : 1);
        var accepted = appObject.privateData.keyset.setValue(keys);
        if (typeof accepted === 'number' && (accepted & keys) !== keys) {
            status('Warning: the TV did not grant all requested remote keys.');
        }
    } catch (error) {
        reportException('register-remote-keys');
        status('Remote key registration failed: ' + error.message);
    }
}

function configurePasswordField() {
    var password = element('password');
    var hint = element('loginHint');
    if (!('webkitTextSecurity' in password.style)) {
        hint.textContent = 'This receiver may not support its password keyboard.';
        return;
    }
    try {
        password.style.webkitTextSecurity = 'disc';
        if (password.style.webkitTextSecurity !== 'disc') {
            hint.textContent = 'This receiver may not support its password keyboard.';
            return;
        }
        password.type = 'text';
        password.setAttribute('autocomplete', 'off');
        hint.textContent = 'Use OK to enter text, then select Sign in. The receiver keyboard may show your password.';
    } catch (error) {
        reportException('configure-password-field');
        hint.textContent = 'Could not enable the receiver password keyboard: ' + error.message;
    }
}

function initHbbTV() {
    loadDiagnostics();
    renderDiagnostics();
    document.addEventListener('keydown', handleKeyDown, false);
    element('signIn').onclick = signIn;
    element('filterApply').onclick = applyFilters;
    element('filterReset').onclick = resetFilterForm;
    element('filterCancel').onclick = cancelFilters;
    element('testSearch').onclick = searchDiagnosticVideos;
    element('video').addEventListener('playing', videoPlaying, false);
    element('video').addEventListener('waiting', function () {
        if (currentVideo && !oipfVideo) {
            logBufferState('waiting');
        }
    }, false);
    element('video').addEventListener('ended', videoEnded, false);
    element('video').addEventListener('error', videoError, false);
    configurePasswordField();
    try {
        var manager = element('applicationManager');
        if (manager && manager.getOwnerApplication) {
            appObject = manager.getOwnerApplication(document);
            if (appObject) {
                appObject.show();
            }
        }
    } catch (error) {
        reportException('hbbtv-initialization');
        status('HbbTV initialization failed: ' + error.message);
    }
    renderVideoCapabilities();
    requestKeys();
}

function setVisible(value) {
    if (!value) {
        cancelBrowserOperation();
        if (detailPage) {
            clearDetails();
        }
        if (testRun) {
            finishTestStep('Cancelled', true);
        }
        comparison = null;
        testSummary = null;
        pendingVideo = null;
        if (currentVideo) {
            stopVideo();
        }
        diagnosticPage = null;
        manualVideo = null;
        receiverLines = null;
        element('errorDiagnostics').style.display = 'none';
        if (element('appContainer').contains(document.activeElement)) {
            document.activeElement.blur();
        }
    }
    visible = value;
    element('appContainer').style.display = value ? 'block' : 'none';
    if (value) {
        suspendBroadcast();
        if (token && !restoringSession) {
            showScreen('browser');
        } else if (restoringSession || element('signIn').disabled) {
            showScreen('login');
        } else {
            showScreen('login');
            var saved = readSavedSession();
            if (saved.session) {
                restoreSession(saved.session);
            } else {
                element('username').focus();
                status(saved.error || 'Sign in to Jellyfin.');
            }
        }
    } else {
        releaseBroadcast();
    }
    requestKeys();
}

function exitApplication() {
    // A desktop preview has no HbbTV lifecycle; keep F1 available there.
    exiting = !!appObject;
    setVisible(false);
    if (!appObject) {
        return;
    }
    try {
        appObject.hide();
    } catch (error) {
        reportException('application-hide');
    }
    try {
        appObject.destroyApplication();
    } catch (error) {
        reportException('application-destroy');
        recoverExit();
        return;
    }
    // A destroyed application cannot run this timer. Some receivers silently ignore destruction.
    setTimeout(recoverExit, 3000);
}

function recoverExit() {
    if (!exiting) {
        return;
    }
    exiting = false;
    try {
        appObject.show();
    } catch (error) {
        reportException('application-restore');
    }
    requestKeys();
}

function showScreen(value) {
    if (value !== screen && (screen === 'login' || screen === 'filters') &&
            element(screen).contains(document.activeElement)) {
        document.activeElement.blur();
    }
    screen = value;
    if (value === 'login') {
        element('greeting').textContent = 'Jellyfin';
    }
    element('login').style.display = value === 'login' ? 'block' : 'none';
    element('browser').style.display = value === 'browser' ? 'block' : 'none';
    element('profiles').style.display = value === 'profiles' ? 'block' : 'none';
    element('filters').style.display = value === 'filters' ? 'block' : 'none';
    element('codecInfo').style.display = 'none';
    element('errorDiagnostics').style.display = 'none';
    element('diagnosticSearch').style.display = 'none';
    element('video').style.display = value === 'player' && !oipfVideo ? 'block' : 'none';
    element('playbackInfo').style.display = value === 'player' && !normalChoice ? 'block' : 'none';
    element('playerHelp').style.display = value === 'player' && testRun ? 'block' : 'none';
    element('playerKeys').style.display = value === 'player' && !testRun ? 'block' : 'none';
    element('timeline').style.display = value === 'player' ? 'block' : 'none';
    element('appContainer').className = value === 'player' ? 'playing' : value === 'details' ? 'details' : '';
    if (value === 'player') {
        element('playerKeys').className = 'hint ' + (normalChoice ? 'normal' : 'manual');
        showPlayerOverlay();
    } else {
        clearTimeout(overlayTimer);
        clearInterval(timelineTimer);
        overlayTimer = null;
        timelineTimer = null;
    }
    if (value === 'browser') {
        resizePosterImages();
        showSelectedTitle();
    }
    element('status').className = value === 'browser' && !currentFolder ? 'homeStatus' : '';
}

function finishBroadcastStop() {
    if (broadcastState !== 'pending') {
        return;
    }
    clearTimeout(broadcastTimer);
    broadcastTimer = null;
    broadcastState = 'stopped';
    if (pendingVideo && visible) {
        var item = pendingVideo;
        pendingVideo = null;
        playVideo(item, false, null, pendingStart);
    }
}

function failBroadcastStop(code) {
    if (broadcastState !== 'pending') {
        return;
    }
    clearTimeout(broadcastTimer);
    broadcastTimer = null;
    broadcastState = 'failed';
    reportException(code);
    try {
        element('broadcast').release();
    } catch (error) {
        reportException('broadcast-release');
    }
    status('Could not stop live TV; its audio may continue.');
    if (pendingVideo && visible) {
        var item = pendingVideo;
        pendingVideo = null;
        playVideo(item, false, null, pendingStart);
    }
}

function stopBroadcast() {
    if (broadcastState !== 'pending') {
        return;
    }
    try {
        var broadcast = element('broadcast');
        broadcast.stop();
        if (broadcast.playState === 3) {
            finishBroadcastStop();
        }
    } catch (error) {
        failBroadcastStop('broadcast-stop');
    }
}

function scheduleBroadcastTimeout() {
    var generation = broadcastGeneration;
    broadcastTimer = setTimeout(function () {
        if (generation === broadcastGeneration) {
            failBroadcastStop('broadcast-timeout');
        }
    }, 5000);
}

function broadcastStateChanged(state) {
    if (!visible || (broadcastState !== 'pending' && broadcastState !== 'stopped')) {
        return;
    }
    if (state === 1 || state === 2) {
        if (broadcastState === 'stopped') {
            broadcastState = 'pending';
            scheduleBroadcastTimeout();
        }
        stopBroadcast();
    } else if (state === 3) {
        finishBroadcastStop();
    } else if (state === 0) {
        failBroadcastStop('broadcast-bind');
    }
}

function suspendBroadcast() {
    if (broadcastState !== 'idle') {
        return;
    }
    broadcastState = 'pending';
    var generation = ++broadcastGeneration;
    scheduleBroadcastTimeout();
    try {
        var broadcast = element('broadcast');
        broadcast.onPlayStateChange = function (state) {
            if (generation === broadcastGeneration) {
                broadcastStateChanged(state);
            }
        };
        broadcast.bindToCurrentChannel();
        if (broadcastState === 'pending') {
            if (broadcast.playState === 1 || broadcast.playState === 2) {
                stopBroadcast();
            } else if (broadcast.playState === 3) {
                finishBroadcastStop();
            }
        }
    } catch (error) {
        failBroadcastStop('broadcast-bind');
    }
}

function releaseBroadcast() {
    broadcastGeneration++;
    clearTimeout(broadcastTimer);
    broadcastTimer = null;
    if (broadcastState === 'idle') {
        return;
    }
    broadcastState = 'idle';
    try {
        var broadcast = element('broadcast');
        broadcast.onPlayStateChange = null;
        broadcast.release();
    } catch (error) {
        reportException('broadcast-release');
    }
}
