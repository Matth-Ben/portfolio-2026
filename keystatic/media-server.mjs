/**
 * Médiathèque du back-office (développement uniquement).
 *
 * Plugin Vite chargé par astro.config.mjs avec `astro dev` : deux routes,
 * utilisées par le champ média de Keystatic (keystatic/media-field.ts).
 *
 *   GET  /__media/list?folder=danka                fichiers de public/images/danka
 *   POST /__media/upload?folder=danka&name=a.mp4   enregistre le fichier envoyé
 *                                                  et renvoie { path: "/images/danka/a.mp4" }
 *
 * Les fichiers sont écrits dans public/images/<dossier>/ avec un nom nettoyé
 * (minuscules, sans accents ni espaces) ; un fichier existant n'est jamais
 * écrasé (-2, -3… sont ajoutés au nom).
 */
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';

const ROOT = path.resolve('public/images');
const EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'svg', 'mp4', 'webm'];
const MAX_SIZE = 500 * 1024 * 1024; // 500 Mo
const FOLDER = /^[a-z0-9][a-z0-9_-]*$/i;

const extension = (name) => name.split('.').pop().toLowerCase();

/** "Capture d'écran 01.PNG" → "capture-d-ecran-01.png" */
function cleanName(name) {
    const base = path.basename(name).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return base.replace(/[^a-z0-9.]+/g, '-').replace(/-+\./g, '.').replace(/^-+|-+$/g, '');
}

function uniquePath(directory, name) {
    const ext = path.extname(name);
    const stem = name.slice(0, -ext.length);
    let candidate = name;
    for (let i = 2; fs.existsSync(path.join(directory, candidate)); i++) candidate = `${stem}-${i}${ext}`;
    return path.join(directory, candidate);
}

function send(res, status, body) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
}

/** Requête venue d'une autre origine que le serveur de dev : refusée. */
function foreignOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return false;
    try {
        return new URL(origin).host !== req.headers.host;
    } catch {
        return true;
    }
}

async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const folder = url.searchParams.get('folder') || 'uploads';
    if (!FOLDER.test(folder)) return send(res, 400, { error: 'Nom de dossier invalide.' });
    const directory = path.join(ROOT, folder);

    if (req.method === 'GET' && url.pathname === '/list') {
        const files = fs.existsSync(directory)
            ? fs
                  .readdirSync(directory)
                  .filter((file) => EXTENSIONS.includes(extension(file)))
                  .sort()
                  .map((file) => `/images/${folder}/${file}`)
            : [];
        return send(res, 200, { folder, files });
    }

    if (req.method === 'POST' && url.pathname === '/upload') {
        if (foreignOrigin(req) || req.headers['x-media-upload'] !== '1') {
            return send(res, 403, { error: 'Requête refusée.' });
        }
        const name = cleanName(url.searchParams.get('name') || '');
        if (!name || !EXTENSIONS.includes(extension(name))) {
            return send(res, 400, { error: `Format non pris en charge. Formats acceptés : ${EXTENSIONS.join(', ')}.` });
        }

        fs.mkdirSync(directory, { recursive: true });
        const target = uniquePath(directory, name);
        let size = 0;
        const limit = new Transform({
            transform(chunk, _encoding, callback) {
                size += chunk.length;
                callback(size > MAX_SIZE ? new Error('too-large') : null, chunk);
            },
        });

        try {
            await pipeline(req, limit, fs.createWriteStream(target));
        } catch (error) {
            fs.rmSync(target, { force: true });
            const tooLarge = error.message === 'too-large';
            return send(res, tooLarge ? 413 : 500, { error: tooLarge ? 'Fichier trop lourd (500 Mo maximum).' : 'Enregistrement impossible.' });
        }
        return send(res, 200, { path: `/images/${folder}/${path.basename(target)}` });
    }

    return send(res, 404, { error: 'Route inconnue.' });
}

export function mediaServer() {
    return {
        name: 'portfolio-media-server',
        apply: 'serve',
        configureServer(server) {
            server.middlewares.use('/__media', (req, res) => {
                handle(req, res).catch((error) => {
                    console.error('[media]', error);
                    send(res, 500, { error: 'Erreur du serveur de médias.' });
                });
            });
        },
    };
}
