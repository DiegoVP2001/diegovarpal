# Sitio de Diego Vargas Palominos (web/)

Sitio estático: `public/` es lo que se publica. Se genera con Python (biblioteca estándar, más Pillow y Playwright que ya están instalados). **No hay nada desplegado ni subido.**

## Una sola fuente de datos
- `data/site.json`: dominio (**el único lugar donde se escribe**), correo, LinkedIn, interruptor de fotos con estudiantes, enlace de Drive del kit.
- `data/content.json`: todos los textos en inglés y español (hitos, textos de interfaz, bios, referencias, carrusel, fototeca).
- De ahí salen las dos páginas (`/` en inglés y `/es/`), el JSON-LD, `llms.txt`, `diego.md` (EN) y `es/diego.md`, `diego.json`, el sitemap, `robots.txt`, los dos CV en PDF y el ZIP del kit de prensa.

## Comandos
```
py tools/fetch_fonts.py     # una sola vez: descarga las fuentes a src/fonts/ (ya hecho)
py make.py                  # todo en orden: imágenes, páginas, kit, CV, vista previa y revisión de privacidad
py tools/privacy_check.py --publish   # revisión estricta antes de publicar (falla si falta confirmar el consentimiento de fotos)
```
Vista previa local: `py -m http.server -d public` y abrir http://localhost:8000
Las imágenes se leen de `../diseno/img/` y `../kit-de-prensa/fotos/` (carpeta del proyecto, fuera de este repo).

## Archivos
- `build.py`, `agent_files.py`: generador de páginas y de archivos para agentes.
- `src/styles.css`, `src/site.js`: estilos (dirección «Foto a sangre», valores aprobados) y comportamiento.
- `tools/`: `optimize_images.py`, `make_cv.py`, `make_press_kit.py`, `make_social_assets.py`, `privacy_check.py`, `fetch_fonts.py`, `migrate_content.js` (migración única desde la maqueta; no volver a correr con `--force`).
- `vercel.json`: configuración lista (`public/` como salida, sin build, cabeceras y caché). Falta decidir el despliegue: ver `../notas/plan-publicacion.md`.

## Reglas que el código hace cumplir
Nunca RUT, teléfono, `firma.png` ni datos bancarios; la revisión de privacidad falla si aparecen o si un archivo es copia exacta de uno privado. Las fotos de los CV y del kit salen sin metadatos (GPS).

## Contacto y agentes
- `worker/`: buzón en Cloudflare (`contact.diegovarpal.com`) que envía el formulario y los mensajes directos de agentes. Ver `worker/README.md`.
- `middleware.js`: entrega `diego.md` a quien pide Markdown y a asistentes conocidos; `?form` muestra la página normal.
