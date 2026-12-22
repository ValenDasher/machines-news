// Cloudflare Worker: hands the game the newest news there is, with no waiting.
//
// raw.githubusercontent keeps a copy of each file for up to five minutes and answers
// with it, so a news published a moment ago can arrive as the one before it. GitHub
// Pages purges its own copy on every deploy, which takes around a minute. This Worker
// reads the repository through GitHub's interface the moment it is asked, from a
// machine that can reach it, and answers in milliseconds with no copy kept anywhere.
//
// Deploying it (free plan, no card):
//   1. dash.cloudflare.com -> Workers & Pages -> Create -> Worker. Paste this in.
//   2. Deploy, and copy the address it gives you (something.workers.dev).
//   3. Give that address to Claude: one line in the mod changes and it's done.
//
// What it answers:
//   /news/news.dat, /news/news_version.txt, /news/<picture>   the news
//   /news.json                                               the vault codes
//   /ping/arranque.txt, /ping/latido.txt                     the player counter

const REPO = 'ValenDasher/machines-news';
const BRANCH = 'main';
const COUNTER_TAG = 'contador';

const fromGitHub = (path) =>
    fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=${BRANCH}`, {
        headers: {
            Accept: 'application/vnd.github.raw',
            'User-Agent': 'machines-news-worker',
        },
        cf: { cacheTtl: 0, cacheEverything: false },
    });

// the counter files live in a release, and GitHub counts every download of them
const fromRelease = (file) =>
    fetch(`https://github.com/${REPO}/releases/download/${COUNTER_TAG}/${file}`, {
        headers: { 'User-Agent': 'machines-news-worker' },
        cf: { cacheTtl: 0, cacheEverything: false },
    });

export default {
    async fetch(request) {
        const path = new URL(request.url).pathname.replace(/^\/+/, '');
        const answer = (body, type, status = 200) =>
            new Response(body, {
                status,
                headers: {
                    'Content-Type': type,
                    'Cache-Control': 'no-store, max-age=0',
                    'Access-Control-Allow-Origin': '*',
                },
            });

        if (path.startsWith('ping/')) {
            const file = path.slice('ping/'.length);
            if (file !== 'arranque.txt' && file !== 'latido.txt') return answer('no', 'text/plain', 404);
            const counted = await fromRelease(file);
            return answer(counted.ok ? '1' : 'no', 'text/plain', counted.ok ? 200 : 502);
        }

        const wanted = path === 'news.json' || path.startsWith('news/');
        if (!wanted || path.includes('..')) return answer('no', 'text/plain', 404);

        const file = await fromGitHub(path);
        if (!file.ok) return answer('no', 'text/plain', file.status);

        const picture = /\.(png|jpg|jpeg|gif)$/i.test(path);
        return answer(await file.arrayBuffer(), picture ? 'image/png' : 'text/plain');
    },
};
