var jellyfin = 'http://jellyfin.example.invalid:8096';
var sessionKey = 'jellyfin.hbbtv.session';
var sessionCookie = 'jellyfin_hbbtv_session';
var deviceId = 'hbbtv-' + new Date().getTime();
var token = null;
var userId = null;
var restoringSession = false;
var reportQueue = [];
var reportInFlight = false;
var reportErrors = {};

function getCookie(name) {
    var cookies = document.cookie.split(';');
    var prefix = name + '=';
    for (var i = 0; i < cookies.length; i++) {
        var cookie = cookies[i].replace(/^\s+/, '');
        if (cookie.indexOf(prefix) === 0) {
            return cookie.substring(prefix.length);
        }
    }
    return null;
}

function getSessionCookie() {
    return getCookie(sessionCookie);
}

function clearSessionCookie() {
    document.cookie = sessionCookie + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax';
    if (getSessionCookie() !== null) {
        throw new Error('Cookie removal was rejected.');
    }
}

function clearSavedSession() {
    var errors = [];
    try {
        window.localStorage.removeItem(sessionKey);
    } catch (error) {
        reportException('remove-legacy-session');
        errors.push('Could not remove the local storage session.');
    }
    try {
        clearSessionCookie();
    } catch (error) {
        reportException('remove-session-cookie');
        errors.push('Could not remove the saved session cookie.');
    }
    return errors.length ? errors.join(' ') : null;
}

function readSavedSession() {
    var raw = null;
    try {
        var cookie = getSessionCookie();
        if (cookie !== null) {
            try {
                raw = decodeURIComponent(cookie);
            } catch (error) {
                reportException('decode-session-cookie');
                raw = '';
            }
        }
    } catch (error) {
        reportException('read-session-cookie');
        return { error: 'Saved sign-in is unavailable on this device. Please sign in.' };
    }
    if (raw === null) {
        return {};
    }
    var saved;
    try {
        saved = JSON.parse(raw);
    } catch (error) {
        reportException('parse-session-cookie');
        saved = null;
    }
    if (!saved || typeof saved.token !== 'string' || !saved.token ||
            typeof saved.userId !== 'string' || !saved.userId ||
            typeof saved.deviceId !== 'string' || !saved.deviceId) {
        var clearError = clearSavedSession();
        return { error: 'Saved sign-in was invalid. ' + (clearError || 'Please sign in again.') };
    }
    return { session: saved };
}

function saveSession() {
    var raw = JSON.stringify({
        token: token,
        userId: userId,
        deviceId: deviceId
    });
    try {
        var expires = new Date(new Date().getTime() + 365 * 24 * 60 * 60 * 1000);
        document.cookie = sessionCookie + '=' + encodeURIComponent(raw) +
            '; expires=' + expires.toUTCString() + '; path=/; SameSite=Lax';
        if (getSessionCookie() !== encodeURIComponent(raw)) {
            throw new Error('Cookie storage did not retain the session.');
        }
    } catch (error) {
        reportException('save-session-cookie');
        var clearError = clearSavedSession();
        return 'Signed in, but this device could not save your session.' +
            (clearError ? ' ' + clearError : '');
    }
    try {
        window.localStorage.removeItem(sessionKey);
    } catch (error) {
        reportException('remove-legacy-session');
        return 'Signed in, but could not remove the old local storage session.';
    }
    return null;
}

function request(method, path, body, done) {
    var xhr = new XMLHttpRequest();
    var auth = 'MediaBrowser Client="HbbTV Jellyfin", Device="HbbTV", DeviceId="' +
        deviceId + '", Version="1.0"';
    if (token) {
        auth += ', Token="' + token + '"';
    }
    xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) {
            return;
        }
        if (xhr.status < 200 || xhr.status >= 300) {
            done('Jellyfin request failed' + (xhr.status ? ' (HTTP ' + xhr.status + ')' : ' (network or CORS error)'), null, xhr.status);
            return;
        }
        var result = null;
        if (xhr.responseText) {
            try {
                result = JSON.parse(xhr.responseText);
            } catch (error) {
                reportException('parse-jellyfin-response');
                done('Jellyfin returned an invalid response.');
                return;
            }
        }
        done(null, result);
    };
    try {
        xhr.open(method, jellyfin + path, true);
        xhr.timeout = 15000;
        xhr.setRequestHeader('Authorization', auth);
        if (body !== null) {
            xhr.setRequestHeader('Content-Type', 'application/json');
        }
        xhr.send(body === null ? null : JSON.stringify(body));
    } catch (error) {
        reportException('send-jellyfin-request');
        done('Could not send Jellyfin request: ' + error.message);
    }
}

function signIn() {
    if (loading || element('signIn').disabled) {
        return;
    }
    var username = element('username').value;
    var password = element('password').value;
    if (!username) {
        status('Enter a username.');
        return;
    }
    element('signIn').disabled = true;
    status('Signing in...');
    request('POST', '/Users/AuthenticateByName', { Username: username, Pw: password }, function (error, result) {
        element('password').value = '';
        element('signIn').disabled = false;
        if (error || !result || !result.AccessToken || !result.User || !result.User.Id) {
            status(error || 'Jellyfin did not return a valid session.');
            return;
        }
        token = result.AccessToken;
        userId = result.User.Id;
        navigationHistory = [];
        var warning = saveSession();
        loadFolder(null, 'Libraries', 0, function () {
            element('greeting').textContent = 'Hi ' + (result.User.Name || username);
        }, warning, function () {
            token = null;
            userId = null;
            showScreen('login');
        }, emptyFilters());
    });
}

function restoreSession(saved) {
    token = saved.token;
    userId = saved.userId;
    deviceId = saved.deviceId;
    navigationHistory = [];
    restoringSession = true;
    element('signIn').disabled = true;
    loadFolder(null, 'Libraries', 0, function () {
        restoringSession = false;
        element('signIn').disabled = false;
        request('GET', '/Users/Me', null, function (error, user) {
            if (token !== saved.token || userId !== saved.userId) {
                return;
            }
            if (error || !user || !user.Name) {
                reportException('restore-greeting');
                return;
            }
            element('greeting').textContent = 'Hi ' + user.Name;
        });
    }, null, function (error, httpStatus) {
        restoringSession = false;
        element('signIn').disabled = false;
        token = null;
        userId = null;
        showScreen('login');
        if (httpStatus === 401 || httpStatus === 403) {
            var clearError = clearSavedSession();
            status('Saved sign-in expired. ' + (clearError || 'Please sign in again.'));
        } else {
            status('Could not restore sign-in: ' + error + ' Close and reopen to retry, or sign in.');
        }
        if (visible) {
            element('username').focus();
        }
    }, emptyFilters());
}

function signOut() {
    if (loading || !token) {
        return;
    }
    loading = true;
    lastVideo = null;
    element('testTitle').value = '';
    if (logRun) {
        togglePlaybackLog();
    }
    var clearError = clearSavedSession();
    status('Signing out...');
    request('POST', '/Sessions/Logout', null, function (error) {
        loading = false;
        token = null;
        userId = null;
        homeRows = null;
        homeIndex = 0;
        navigationHistory = [];
        element('username').value = '';
        element('password').value = '';
        showScreen('login');
        var message = error ? 'Signed out locally, but server sign-out failed: ' + error : 'Signed out.';
        status(clearError ? message + ' ' + clearError : message);
        if (visible) {
            element('username').focus();
        }
    });
}

function sendNextReport() {
    if (reportInFlight || !reportQueue.length) {
        return;
    }
    reportInFlight = true;
    var report = reportQueue[0];
    request('POST', report.path, report.body, function (error) {
        reportInFlight = false;
        reportQueue.shift();
        if (error) {
            reportErrors[report.body.PlaySessionId] = error;
            if (report.body.PlaySessionId === playSessionId && currentVideo) {
                status('Playback progress not saved: ' + error);
            }
        }
        if (report.done) {
            report.done(error);
        }
        sendNextReport();
    });
}

function playbackReport(path, item, position, paused, sessionId, done) {
    reportQueue.push({ path: path, body: {
        ItemId: item.Id,
        MediaSourceId: currentMediaSourceId,
        PositionTicks: Math.max(0, Math.floor(position * 10000000)),
        IsPaused: paused,
        CanSeek: true,
        PlayMethod: currentPlayMethod,
        AudioStreamIndex: selectedAudioIndex === null ? undefined : selectedAudioIndex,
        PlaySessionId: sessionId
    }, done: done });
    sendNextReport();
}
