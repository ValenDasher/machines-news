# machines-news

Lo que **Geometry Dash: Machines** lee de internet: las noticias que salen en el botón
NEWS del menú y los códigos extra del vault.

El mod solo lee de este repositorio, por HTTPS y con la dirección fijada al compilar. Esa
es la protección: para publicar algo hace falta entrar aquí con la cuenta de ValenDasher.
**Hay que tener 2FA puesto en esa cuenta**, porque es la única llave.

## Qué hay aquí

| Archivo | Para qué |
| --- | --- |
| `news/news.dat` | Las noticias, en el formato de GD (no se edita a mano) |
| `news/news_version.txt` | El número de versión; el juego lo mira antes de bajarse el .dat |
| `news/news_*.png` / `.jpg` | Las imágenes de las noticias |
| `noticias.json` | Lo que **sí** se edita: las noticias en texto normal |
| `news.json` | Los códigos extra del vault y los colores |
| `build.js` | Convierte `noticias.json` en `news/news.dat` |

## Publicar una noticia

1. Edita `noticias.json`: añade una entrada nueva con un `id` más alto que el anterior y
   **sube el `version` en uno**.
2. Genera los archivos:

   ```
   node build.js noticias.json .
   ```

3. Sube los cambios (`noticias.json`, `news/news.dat`, `news/news_version.txt` y las
   imágenes si las hay).

Si no subes el `version`, el juego se queda con la copia que ya tiene descargada.

El texto acepta los colores de GD: `<cy>amarillo</c>`, `<cg>verde</c>`, etc. Las imágenes
van con su tamaño real y se renombran solas al nombre que GD espera.

## Códigos del vault

Se editan en `news.json` y no necesitan generar nada:

```json
{
  "vault": {
    "codes": [
      { "code": "machines", "codeEs": "maquinas", "text": "La pista del Starlock", "color": "ff88cc", "orbs": 50 }
    ],
    "colors": [
      { "key": "machines-vault-ivy", "color": "ff0000" }
    ]
  }
}
```

`color` es hexadecimal sin `#`. `orbs` es lo que paga el código al acertarlo. `colors`
cambia el color de las pistas que ya trae el mod.
