// Reads how many times the counter files were downloaded and writes the figures down.
//
// The game asks GitHub for two files attached to the "contador" release: "arranque"
// once each time it opens, and "latido" every five minutes while it runs. GitHub counts
// those downloads, and this script turns the counts into numbers that can be read:
//
//   ahora          how many were playing between the last two readings
//   picoMes        the most that were playing at once this month
//   picoHistorico  the most ever
//   partidasMes    games played this month
//   horasMes       hours played this month
//
// It runs from .github/workflows/contador.yml every ten minutes. Nothing here knows
// anything about any player; a count of downloads is all it reads.

const fs = require('fs');
const path = require('path');

const repo = process.env.GITHUB_REPOSITORY;
const token = process.env.GITHUB_TOKEN;
const tag = 'contador';
const files = { arranque: 'arranque.txt', latido: 'latido.txt' };
const beatMinutes = 5;
const quietMinutes = 20;
const statsDir = 'stats';
const history = path.join(statsDir, 'jugadores.csv');
const summary = path.join(statsDir, 'jugadores.json');

const api = async (url, options = {}) => {
    const answer = await fetch(url.startsWith('http') ? url : `https://api.github.com${url}`, {
        ...options,
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'machines-counter',
            ...(options.headers ?? {}),
        },
    });
    if (!answer.ok && answer.status !== 404) {
        throw new Error(`${options.method ?? 'GET'} ${url}: ${answer.status} ${await answer.text()}`);
    }
    return answer.status === 404 ? null : answer.json();
};

async function release() {
    const found = await api(`/repos/${repo}/releases/tags/${tag}`);
    if (found) return found;
    return api(`/repos/${repo}/releases`, {
        method: 'POST',
        body: JSON.stringify({
            tag_name: tag,
            name: 'Contador de jugadores',
            body: 'El juego descarga estos archivos para que se pueda contar cuanta gente juega. No contienen nada.',
            prerelease: true,
            make_latest: 'false',
        }),
    });
}

async function ensureAssets(current) {
    const assets = current.assets ?? [];
    for (const name of Object.values(files)) {
        if (assets.some((asset) => asset.name === name)) continue;
        const upload = current.upload_url.split('{')[0];
        await api(`${upload}?name=${name}`, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: '1',
        });
    }
    return api(`/repos/${repo}/releases/tags/${tag}`);
}

function readHistory() {
    if (!fs.existsSync(history)) return [];
    return fs.readFileSync(history, 'utf8').split('\n').slice(1).filter(Boolean).map((line) => {
        const [when, arranques, latidos] = line.split(',');
        return { when, arranques: Number(arranques), latidos: Number(latidos) };
    });
}

// between two readings every player sends one beat per five minutes, so the beats in
// that gap divided by how many each player sent is how many were playing
function playersBetween(before, after) {
    const minutes = (new Date(after.when) - new Date(before.when)) / 60000;
    const expected = Math.max(minutes / beatMinutes, 1);
    return Math.max(Math.round((after.latidos - before.latidos) / expected), 0);
}

function summarise(rows) {
    const month = new Date().toISOString().slice(0, 7);
    const inMonth = rows.filter((row) => row.when.startsWith(month));

    let ahora = 0;
    let picoMes = 0;
    let picoHistorico = 0;
    for (let i = 1; i < rows.length; i++) {
        const players = playersBetween(rows[i - 1], rows[i]);
        picoHistorico = Math.max(picoHistorico, players);
        if (rows[i].when.startsWith(month)) picoMes = Math.max(picoMes, players);
        if (i === rows.length - 1) ahora = players;
    }

    // nothing has been downloaded for a while, so nobody is playing right now
    const lastSeen = rows.length ? new Date(rows[rows.length - 1].when) : null;
    if (!lastSeen || Date.now() - lastSeen > quietMinutes * 60000) ahora = 0;

    const first = inMonth[0];
    const last = inMonth[inMonth.length - 1];
    const partidasMes = first && last ? Math.max(last.arranques - first.arranques, 0) : 0;
    const latidosMes = first && last ? Math.max(last.latidos - first.latidos, 0) : 0;

    return {
        actualizado: new Date().toISOString(),
        mes: month,
        ahora,
        picoMes,
        picoHistorico,
        partidasMes,
        horasMes: Math.round((latidosMes * beatMinutes) / 60),
        totalPartidas: last ? last.arranques : 0,
    };
}

// two summaries say the same thing when only the hour they were written apart
function sameFigures(one, other) {
    const bare = (figures) => JSON.stringify({ ...figures, actualizado: '' });
    return one && other && bare(one) === bare(other);
}

async function main() {
    const current = await ensureAssets(await release());
    const count = (name) => (current.assets.find((asset) => asset.name === name) ?? {}).download_count ?? 0;

    fs.mkdirSync(statsDir, { recursive: true });
    if (!fs.existsSync(history)) fs.writeFileSync(history, 'cuando,arranques,latidos\n');

    // Nothing is written down while the counts stand still: this runs every ten minutes
    // and each writing is a commit, which would leave the news folder out of date on the
    // machine the news are published from.
    const before = readHistory();
    const last = before[before.length - 1];
    const moved = !last || last.arranques !== count(files.arranque) || last.latidos !== count(files.latido);
    if (moved) {
        fs.appendFileSync(history, `${new Date().toISOString()},${count(files.arranque)},${count(files.latido)}\n`);
    }

    const figures = summarise(readHistory());
    const stored = fs.existsSync(summary) ? JSON.parse(fs.readFileSync(summary, 'utf8')) : null;
    if (!moved && sameFigures(figures, stored)) {
        console.log('nadie jugando y nada que cambiar');
        return;
    }

    fs.writeFileSync(summary, JSON.stringify(figures, null, 2) + '\n');
    console.log(fs.readFileSync(summary, 'utf8'));
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
