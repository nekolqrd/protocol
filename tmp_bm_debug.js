const https = require('https');
const ip = '185.207.214.49';
const urls = [
    `https://api.battlemetrics.com/servers?filter[game]=squad&filter[search]=${ip}&page[size]=50`,
    `https://api.battlemetrics.com/servers?filter[game]=squad&filter[address]=${ip}&page[size]=50`,
];
const headers = {
    'User-Agent': 'protocol-debug/1.0',
    Accept: 'application/json',
};
function run(url) {
    return new Promise((resolve, reject) => {
        const req = https.get(url, { headers }, (res) => {
            let body = '';
            res.on('data', (chunk) => (body += chunk));
            res.on('end', () => {
                try {
                    resolve({ statusCode: res.statusCode, body: JSON.parse(body) });
                } catch (e) {
                    reject(e);
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(10000, () => {
            req.destroy();
            reject(new Error('timeout'));
        });
    });
}
(async () => {
    for (const url of urls) {
        console.log('URL:', url);
        try {
            const result = await run(url);
            console.log('HTTP', result.statusCode);
            console.log('data count', result.body.data && result.body.data.length);
            console.log(JSON.stringify(result.body.data && result.body.data.slice(0, 10).map((item) => ({
                name: item.attributes.name,
                status: item.attributes.status,
                ip: item.attributes.ip,
                port: item.attributes.port,
                portQuery: item.attributes.portQuery,
                players: item.attributes.players,
                maxPlayers: item.attributes.maxPlayers,
                map: item.attributes.details && item.attributes.details.map,
            })), null, 2));
        } catch (e) {
            console.error('ERROR', e.message);
        }
        console.log('---');
    }
})();
