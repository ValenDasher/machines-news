// Interfaz para publicar las noticias y los codigos del vault sin tocar archivos.
//
//   node publicar-ui.js      (o doble clic en Publicar.cmd)
//
// Abre una pagina en el navegador. Al pulsar "Publicar en el juego" guarda los
// archivos, genera el news.dat y sube todo al repositorio.

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const raiz = __dirname;
const inicial = 4545;
let puerto = inicial;

// Nada de esto debe tumbar el programa mientras se esta publicando: lo que falle se
// anota en publicar.log y la ventana sigue abierta.
const registro = path.join(raiz, 'publicar.log');
function anotar(texto) {
    try { fs.appendFileSync(registro, new Date().toLocaleString() + "  " + texto + String.fromCharCode(10)); } catch {}
}

process.on('uncaughtException', (error) => {
    anotar('ERROR ' + (error && error.stack ? error.stack : error));
    console.log('Hubo un error, pero sigo abierto. Mira publicar.log si algo no cuadra.');
});
process.on('unhandledRejection', (error) => {
    anotar('ERROR (promesa) ' + (error && error.stack ? error.stack : error));
});
const leerJSON = (archivo, porDefecto) => {
    try { return JSON.parse(fs.readFileSync(path.join(raiz, archivo), 'utf8')); }
    catch { return porDefecto; }
};

// El juego avisa cuando el numero de la noticia es mayor que el ultimo que vio, asi que
// el de una noticia borrada no se vuelve a usar.
function ultimoNumero(guardado) {
    return Math.max(0, Number(guardado.ultimo) || 0, ...(guardado.news ?? []).map((noticia) => Number(noticia.id) || 0));
}

function estado() {
    const noticias = leerJSON('noticias.json', { news: [] });
    const vault = leerJSON('news.json', { vault: { codes: [], colors: [] } });
    // los codigos tal cual se escriben solo estan en este ordenador; lo que se publica
    // va cifrado (ver codigosParaPublicar)
    const privados = leerJSON(archivoPrivado, null);
    return {
        noticias: noticias.news ?? [],
        ultimo: ultimoNumero(noticias),
        codigos: privados ?? (vault.vault?.codes ?? []).filter((c) => c.code),
        colores: vault.vault?.colors ?? [],
        cargas: vault.loading ?? [],
    };
}

// ---- Codigos del vault -------------------------------------------------------------
// news.json lo puede abrir cualquiera, asi que ahi va solo la huella (SHA-256) de cada
// codigo. El juego hace la misma cuenta con lo que se escribe (VaultAnswer.hpp): si se
// cambia aqui, hay que cambiarlo alli. Los codigos de verdad se guardan en un archivo
// que git ignora; sin el no se pueden recuperar.
const archivoPrivado = 'codigos-privados.json';

function huella(codigo) {
    const limpio = String(codigo ?? '').replace(/^ +| +$/g, '').replace(/:/g, '').replace(/[A-Z]/g, (l) => l.toLowerCase());
    return limpio ? crypto.createHash('sha256').update('machines-vault:' + limpio, 'utf8').digest('hex') : '';
}

function guardarCodigos(codigos) {
    const validos = (codigos ?? []).filter((c) => String(c.code ?? '').trim());
    const ignorados = path.join(raiz, '.gitignore');
    const lineas = fs.existsSync(ignorados) ? fs.readFileSync(ignorados, 'utf8') : '';
    // antes que nada: Publicar sube todo lo que git no ignore
    if (!lineas.split(/\r?\n/).includes(archivoPrivado)) {
        fs.writeFileSync(ignorados, lineas + (lineas && !lineas.endsWith('\n') ? '\n' : '') + archivoPrivado + '\n');
    }
    fs.writeFileSync(path.join(raiz, archivoPrivado), JSON.stringify(validos, null, 2));
    return validos.map((c) => ({
        hash: huella(c.code), hashEs: huella(c.codeEs), hashPt: huella(c.codePt),
        text: String(c.text ?? ''), orbs: Number(c.orbs) || 0, color: String(c.color ?? 'ffffff'),
    }));
}

const esImagen = (nombre) => /\.(png|jpe?g|gif|webp)$/i.test(nombre);

// Las noticias que llegan de la pagina: una imagen es siempre un archivo de esta carpeta
// y con nombre de imagen. Si no, se podria pisar un programa o publicar otro archivo.
function limpiarNoticia(noticia) {
    const copia = { ...noticia };
    if (copia.image && !copia.imagenNueva) {
        const nombre = path.basename(String(copia.image.file ?? copia.image));
        if (!esImagen(nombre)) throw new Error('eso no es una imagen: ' + nombre);
        copia.image = typeof copia.image === 'object' ? { ...copia.image, file: nombre } : nombre;
    }
    return copia;
}

// Los logos que se ponen encima de las imagenes. Los que se suben desde la pagina se
// quedan en la carpeta "logos" para la proxima vez.
const carpetaLogos = path.join(raiz, 'logos');

function logos() {
    if (!fs.existsSync(carpetaLogos)) return [];
    return fs.readdirSync(carpetaLogos).filter(esImagen).sort();
}

function guardarLogo(imagen) {
    const nombre = path.basename(String(imagen.nombre)).replace(/[^A-Za-z0-9 ._-]/g, '_');
    const partes = /^data:image\/(?:png|jpeg|webp);base64,(.+)$/.exec(String(imagen.datos));
    if (!esImagen(nombre) || !partes) throw new Error('eso no es una imagen: ' + nombre);
    fs.mkdirSync(carpetaLogos, { recursive: true });
    fs.writeFileSync(path.join(carpetaLogos, nombre), Buffer.from(partes[1], 'base64'));
    return nombre;
}

function guardarImagen(imagen) {
    const coma = imagen.datos.indexOf(',');
    const bytes = Buffer.from(imagen.datos.slice(coma + 1), 'base64');
    const nombre = path.basename(imagen.nombre).replace(/[^A-Za-z0-9._-]/g, '_');
    if (!esImagen(nombre)) throw new Error('eso no es una imagen: ' + nombre);
    fs.writeFileSync(path.join(raiz, nombre), bytes);
    return nombre;
}

function guardarSinSubir(datos) {
    const anterior = leerJSON('noticias.json', { version: 0 });
    const noticias = (datos.noticias ?? []).map((noticia) => {
        const copia = limpiarNoticia(noticia);
        if (copia.imagenNueva) {
            const nombre = guardarImagen(copia.imagenNueva);
            copia.image = { file: nombre, width: 800, height: 454 };
            delete copia.imagenNueva;
        }
        return copia;
    });
    fs.writeFileSync(path.join(raiz, 'noticias.json'), JSON.stringify({ version: Number(anterior.version ?? 0), ultimo: Math.max(ultimoNumero(anterior), ultimoNumero({ news: noticias })), news: noticias }, null, 2));

    const vault = leerJSON('news.json', { vault: {} });
    vault.vault = {
        codes: guardarCodigos(datos.codigos),
        colors: datos.colores ?? vault.vault.colors ?? [],
    };
    // las lineas que salen en la pantalla de carga del juego
    vault.loading = (datos.cargas ?? []).map((linea) => String(linea).trim()).filter(Boolean);
    fs.writeFileSync(path.join(raiz, 'news.json'), JSON.stringify(vault, null, 2));
}
async function publicar(datos) {
    const lineas = [];
    const correr = (programa, args) => {
        const salida = execFileSync(programa, args, { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
        if (salida.trim()) lineas.push(salida.trim());
    };

    // las noticias, con el numero de version subido para que el juego se las baje
    const anterior = leerJSON('noticias.json', { version: 0 });
    const noticias = (datos.noticias ?? []).map((noticia) => {
        const copia = limpiarNoticia(noticia);
        if (copia.imagenNueva) {
            const nombre = guardarImagen(copia.imagenNueva);
            copia.image = { file: nombre, width: 800, height: 454 };
            lineas.push('Imagen guardada: ' + nombre);
            delete copia.imagenNueva;
        }
        return copia;
    });
    // por encima de las de RobTop (iban por la 8): GD solo se baja el archivo si el
    // numero es mayor que el que ya tiene guardado
    const version = Math.max(Number(anterior.version ?? 0) + 1, 1000);
    fs.writeFileSync(path.join(raiz, 'noticias.json'), JSON.stringify({ version, ultimo: Math.max(ultimoNumero(anterior), ultimoNumero({ news: noticias })), news: noticias }, null, 2));
    lineas.push('Version de las noticias: ' + version);

    // los codigos del vault
    const vault = leerJSON('news.json', { vault: {} });
    vault.vault = {
        codes: guardarCodigos(datos.codigos),
        colors: datos.colores ?? vault.vault.colors ?? [],
    };
    // las lineas que salen en la pantalla de carga del juego
    vault.loading = (datos.cargas ?? []).map((linea) => String(linea).trim()).filter(Boolean);
    fs.writeFileSync(path.join(raiz, 'news.json'), JSON.stringify(vault, null, 2));
    lineas.push('Codigos del vault: ' + vault.vault.codes.length);

    correr(process.execPath, ['build.js', 'noticias.json', '.']);
    correr('git', ['add', '-A']);
    try { correr("git", ["commit", "-m", "Actualizar noticias y codigos"]); }
    catch (error) {
        const texto = String(error.stdout ?? "") + String(error.stderr ?? "");
        // git sale con error tambien cuando no hay nada que guardar, y eso no es un fallo
        if (!/nothing to commit|nada para hacer commit|working tree clean/i.test(texto)) throw error;
        lineas.push("No habia nada nuevo que guardar.");
    }
    // El contador de jugadores escribe sus cifras en el repositorio por su cuenta, asi
    // que lo de alla puede ir por delante de lo de aqui: se trae antes de subir, y si
    // aun asi llega algo entre medias, se trae otra vez y se sube.
    try { correr('git', ['pull', '--rebase']); }
    catch (error) { lineas.push('No se pudo traer lo del repositorio, sigo igualmente.'); }
    try { correr('git', ['push']); }
    catch (error) {
        correr('git', ['pull', '--rebase']);
        correr('git', ['push']);
    }

    lineas.push('');
    await esperarAGitHub(version, lineas);
    return lineas.join('\n');
}

// GitHub tarda alrededor de un minuto en rehacer la pagina desde la que lee el juego,
// y hasta entonces sigue dando la version anterior. En vez de decir que ya esta, se
// mira la direccion de verdad hasta que aparece el numero nuevo.
async function esperarAGitHub(version, lineas) {
    const direccion = 'https://valendasher.github.io/machines-news/news/news_version.txt';
    const hasta = Date.now() + 240000;

    while (Date.now() < hasta) {
        try {
            const respuesta = await fetch(direccion + '?t=' + Date.now());
            if (respuesta.ok && (await respuesta.text()).trim() === String(version)) {
                lineas.push('Ya esta puesto. Abre las noticias en el juego y sale.');
                return;
            }
        } catch {}
        await new Promise((seguir) => setTimeout(seguir, 5000));
    }
    lineas.push('Subido, pero GitHub todavia no lo ha puesto. Suele tardar un minuto.');
}

// Las cifras de jugadores las escribe el contador de GitHub cada diez minutos
// (contador.js); aqui solo se leen, del repositorio o de la copia que haya en disco.
async function leerJugadores() {
    const direccion = 'https://raw.githubusercontent.com/ValenDasher/machines-news/main/stats/jugadores.json';
    try {
        const respuesta = await fetch(direccion + '?t=' + Date.now());
        if (respuesta.ok) return await respuesta.json();
    } catch {}
    const copia = path.join(raiz, 'stats', 'jugadores.json');
    if (fs.existsSync(copia)) return JSON.parse(fs.readFileSync(copia, 'utf8'));
    return { error: 'sin-datos' };
}

// Mientras esto esta abierto, cualquier pagina que se visite puede mandarle peticiones a
// este ordenador. Solo se atiende a la propia: el navegador siempre dice desde que pagina
// se pide (Origin), y el Host descarta los dominios que se hacen pasar por este.
const maximo = 40 * 1024 * 1024;

function permitido(pedido) {
    const casas = ['127.0.0.1:' + puerto, 'localhost:' + puerto];
    if (!casas.includes(pedido.headers.host)) return false;
    const origen = pedido.headers.origin;
    if (origen !== undefined && !casas.some((casa) => origen === 'http://' + casa)) return false;
    if (pedido.method === 'GET') return true;
    return pedido.method === 'POST' && /^application\/json\b/i.test(pedido.headers['content-type'] ?? '');
}

const servidor = http.createServer((pedido, respuesta) => {
    respuesta.setHeader('X-Frame-Options', 'DENY');
    respuesta.setHeader('X-Content-Type-Options', 'nosniff');
    respuesta.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    if (!permitido(pedido)) {
        anotar('peticion rechazada: ' + pedido.method + ' ' + String(pedido.url).slice(0, 80) + ' desde ' + String(pedido.headers.origin ?? pedido.headers.host).slice(0, 80));
        respuesta.writeHead(403);
        respuesta.end('no');
        pedido.resume();
        return;
    }
    let recibido = 0;
    if (pedido.method === 'POST') pedido.on('data', (trozo) => {
        recibido += trozo.length;
        if (recibido > maximo) pedido.destroy();
    });
    pedido.on('error', (error) => anotar('peticion cortada: ' + error.message));
    respuesta.on('error', (error) => anotar('respuesta cortada: ' + error.message));
    if (pedido.url === '/' || pedido.url === '/index.html') {
        respuesta.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        respuesta.end(fs.readFileSync(path.join(raiz, 'ui.html')));
        return;
    }
    if (pedido.url === '/api/estado') {
        respuesta.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        respuesta.end(JSON.stringify(estado()));
        return;
    }
    if (pedido.url === '/api/logos') {
        respuesta.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        respuesta.end(JSON.stringify(logos()));
        return;
    }
    if (pedido.method === 'GET' && pedido.url.startsWith('/logos/')) {
        // solo los de la lista: el nombre no sirve para salir de la carpeta
        const nombre = logos().find((logo) => '/logos/' + encodeURIComponent(logo) === pedido.url);
        if (nombre) {
            respuesta.writeHead(200, { 'Content-Type': /\.jpe?g$/i.test(nombre) ? 'image/jpeg' : /\.webp$/i.test(nombre) ? 'image/webp' : /\.gif$/i.test(nombre) ? 'image/gif' : 'image/png' });
            respuesta.end(fs.readFileSync(path.join(carpetaLogos, nombre)));
            return;
        }
    }
    if (pedido.url === '/api/logo' && pedido.method === 'POST') {
        let cuerpo = '';
        pedido.on('data', (trozo) => { cuerpo += trozo; });
        pedido.on('end', () => {
            let resultado;
            try { resultado = { ok: true, nombre: guardarLogo(JSON.parse(cuerpo)) }; }
            catch (error) { resultado = { ok: false, log: String(error.message) }; }
            respuesta.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            respuesta.end(JSON.stringify(resultado));
        });
        return;
    }
    if (pedido.url === '/api/jugadores') {
        leerJugadores().then((cifras) => {
            respuesta.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            respuesta.end(JSON.stringify(cifras));
        });
        return;
    }
    if (pedido.url === '/api/guardar' && pedido.method === 'POST') {
        let cuerpo = '';
        pedido.on('data', (trozo) => { cuerpo += trozo; });
        pedido.on('end', () => {
            let resultado;
            try { guardarSinSubir(JSON.parse(cuerpo)); resultado = { ok: true }; }
            catch (error) { resultado = { ok: false, log: String(error.message) }; }
            respuesta.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            respuesta.end(JSON.stringify(resultado));
        });
        return;
    }
    if (pedido.url === '/api/publicar' && pedido.method === 'POST') {
        let cuerpo = '';
        pedido.on('data', (trozo) => { cuerpo += trozo; });
        pedido.on('end', async () => {
            let resultado;
            try { resultado = { ok: true, log: await publicar(JSON.parse(cuerpo)) }; }
            catch (error) {
                const detalle = error.stderr ? String(error.stderr) : String(error.message);
                resultado = { ok: false, log: 'No se pudo publicar:\n\n' + detalle };
            }
            respuesta.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            respuesta.end(JSON.stringify(resultado));
        });
        return;
    }
    respuesta.writeHead(404);
    respuesta.end('no hay nada aqui');
});

// si el puerto esta ocupado (por ejemplo, la interfaz ya estaba abierta) prueba el siguiente
servidor.on('error', (error) => {
    if (error.code !== 'EADDRINUSE') throw error;
    const direccion = 'http://127.0.0.1:' + puerto;
    console.log('La interfaz ya estaba abierta en ' + direccion + ', uso esa.');
    try { execFileSync('cmd', ['/c', 'start', '', direccion], { stdio: 'ignore' }); } catch {}
    process.exit(0);
});

servidor.on('listening', () => {
    const direccion = 'http://127.0.0.1:' + puerto;
    console.log('Interfaz abierta en ' + direccion);
    console.log('Cierra esta ventana cuando termines.');
    if (!process.argv.includes('--sin-navegador')) {
        try { execFileSync('cmd', ['/c', 'start', '', direccion], { stdio: 'ignore' }); } catch {}
    }
});

servidor.on('clientError', (error, socket) => {
    anotar('cliente raro: ' + error.message);
    try { socket.destroy(); } catch {}
});

servidor.listen(puerto, '127.0.0.1');
