const https = require('https');
const token = 'invalidtoken123';
function httpsGet(url, timeoutMs = 8000, useAuth = true) {
    const headers = { 'User-Agent': 'protocol-debug', 'Accept': 'application/json' };
    if (useAuth && token) headers.Authorization = 'Bearer ' + token;
    return new Promise((resolve, reject) => {
        const req = https.get(url, { headers }, (res) => {
            let body = '';
            res.on('data', c => body += c);
            res.on('end', () => {
                console.log('status code', res.statusCode, 'useAuth', useAuth);
                if (res.statusCode === 401 && useAuth && token) {
                    console.log('retry without token');
                    return resolve(httpsGet(url, timeoutMs, false));
                }
                if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
                try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
            });
        });
        req.on('error', reject);
        req.setTimeout(timeoutMs, () => { req.destroy(); reject(new Error('timeout')); });
    });
}
httpsGet('https://api.battlemetrics.com/servers?filter[game]=squad&filter[search]=185.207.214.49&page[size]=10')
    .then(json => { console.log('ok', json.data.length); })
    .catch(err => { console.error('err', err.message); });
