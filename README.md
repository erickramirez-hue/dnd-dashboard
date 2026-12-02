# Panel de aventurero · D&D 5e

Interfaz estilo RPG para llevar tu personaje de D&D durante la partida. Es una web 100 % estática (HTML + CSS + JavaScript con módulos ES): **no necesita servidor ni dependencias** y funciona en GitHub Pages.

La ficha inicial se extrajo de Level20 (Nivel20) y vive en [`data/character.json`](data/character.json), separada de la interfaz. Después de cargada, la app **no depende de Level20**.

## Qué incluye
Inicio · Perfil · Estadísticas · Habilidades · Combate · Conjuros · Inventario · Recursos · Dados · Historia, más **Ajustes** (⚙).

- Dados d4–d100, varios dados, modificadores, expresiones (`2d6+1d4+3`), **ventaja/desventaja** (se muestran ambos d20 y se resalta el usado), críticos y pifias, historial, animación.
- Tiradas de habilidad, salvación, iniciativa, ataque y daño (con daño crítico: dados ×2) directamente desde la ficha.
- PG actuales/temporales (el daño consume primero los temporales), salvaciones de muerte, dados de golpe, condiciones, cansancio.
- Espacios de conjuro, recursos con contadores, **descanso corto y largo** con las reglas de 5e (ver abajo).
- Conjuros por nivel (expandibles), preparados/conocidos, clase/otras fuentes, lanzar gastando espacio.
- Inventario con cantidades, equipado, armas con ataque/daño y monedas.
- **Todo se puede editar desde el hub**: perfil, características, competencias, combate, conjuros, objetos, recursos, rasgos, subida de nivel y JSON completo.
- **Crear / actualizar personaje con prompt** (Ajustes): la app genera un prompt para tu IA favorita y valida el JSON que te devuelva. No llama a ninguna IA ni guarda claves.
- **App instalable (PWA)**: en Android (Chrome → ⋮ → *Instalar app*), iPhone (Safari → Compartir → *Añadir a pantalla de inicio*) o PC (icono de instalar en la barra de direcciones). Se abre a pantalla completa y **funciona sin conexión** (`sw.js` guarda la app, las fichas, las fuentes y Three.js). Con internet siempre carga la última versión publicada.
- **Favorito «⚄ Sincronizar D&D» (un clic)**: en ⟳ Actualizar, arrastra el botón a tu barra de favoritos (en el móvil, copia su dirección y créalo a mano). Estando en Level20 con tu sesión iniciada, púlsalo: lee tus personajes, abre el panel y se los entrega directamente con `postMessage` (de pestaña a pestaña, sin servidores ni copiar/pegar). El panel solo acepta datos de la ventana que lo abrió y con origen `https://*.nivel20.com`. Si el navegador bloquea la ventana, el favorito muestra el texto para pegarlo como antes.
- **Botón ⟳ Actualizar** (cabecera): sincroniza **todos tus personajes desde tu cuenta de Level20**, solo con tu sesión. La app no puede (ni debe) iniciar sesión por ti: copias el código que muestra el diálogo, lo pegas en la consola de Level20 (con tu sesión iniciada, desde un ordenador) y pegas el resultado en el panel. Añade los personajes nuevos y actualiza los existentes sin duplicar, conservando PG, usos e historial. El código (`js/extractor.js`) solo lee tu lista «Mis personajes» y la vista `.json` de cada ficha; no toca contraseñas ni envía nada a terceros. Los personajes de otros juegos se omiten. Hay también un atajo «Usar la copia guardada en la biblioteca».
- **Personaje por defecto**: una instalación nueva abre con Zyron (nivel 9, `data/characters/zyron.json`); a quien ya tenía fichas guardadas se le añade una sola vez y se abre. Se cambia con `default` en `data/characters/index.json`.
- **Selector de personajes** en la cabecera (toca el nombre) y **subir a cualquier nivel hasta el 20** (competencia, dados de golpe, PG y, en lanzadores completos, espacios de conjuro).
- **Modelo 3D** (zorro forajido con cartas mágicas, Three.js) para Zyron y nombres parecidos; se puede forzar o quitar en Perfil → Editar → Modelo 3D. Three.js se carga desde cdnjs solo cuando hace falta.
- **Biblioteca de Level20** (selector → «Biblioteca de Level20»): carga con un toque tus personajes guardados en `data/characters/` (Zyron, Bob, Eryn y Zyron prueba). «Actualizar» cambia solo la ficha y **conserva tus PG, usos e historial**; no crea duplicados.
- **Importar desde Level20**: con tu sesión iniciada, abre tu personaje en Level20, añade `.json` al final de la dirección, copia el texto y pégalo en «Importar desde Level20…». Se convierte en el navegador; si ya existe, se actualiza. La app nunca pide contraseñas ni se conecta a Level20.
- **Multiclase**: dados de golpe por tipo (p. ej. 4 d6 + 5 d8), CD/ataque de conjuro por clase, bonos extra de habilidad/salvación y conjuros «siempre preparados» (no cuentan contra el límite).
- Guardado automático en el navegador (`localStorage`), exportar/importar respaldo, reiniciar la sesión, varios personajes.

## Reglas de descanso implementadas
- **Corto**: no cura por sí solo. Gastas dados de golpe (dado + mod. CON, mínimo 0) y se recuperan los recursos marcados «descanso corto».
- **Largo**: PG al máximo, recuperas la mitad de tus dados de golpe totales (mínimo 1), todos los espacios de conjuro, los recursos de descanso corto o largo y −1 de cansancio. Los PG temporales **no** se pierden. Los recursos «manuales» no se restauran nunca solos.

## Publicar en GitHub Pages
1. Sube el contenido de esta carpeta a un repositorio (raíz del repo).
2. En GitHub: **Settings → Pages → Build and deploy → Deploy from a branch**, rama `main`, carpeta `/ (root)`.
3. Tras un minuto estará en `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/`.

Probar en local (necesario un servidor porque se cargan módulos y un JSON):
```bash
python3 -m http.server 8000   # y abre http://localhost:8000
```

## Privacidad
- No se guardan contraseñas ni tokens en ningún sitio.
- Tus cambios de partida viven solo en tu navegador. **Lo que subas al repositorio es público si el repo es público**: `data/character.json` contiene la ficha inicial (si no quieres exponerla, usa un repo privado o sustituye el JSON por uno genérico e importa tu respaldo desde Ajustes).
- Los datos importados o generados por IA se pintan siempre como texto (nunca como HTML).

## Estructura
```
index.html            punto de entrada
manifest.webmanifest  datos de la app instalable (nombre, colores, iconos)
sw.js                 service worker: uso sin conexión
icons/                iconos de la app (192, 512, maskable, iOS)
css/style.css         tema oscuro/dorado
data/character.json   ficha inicial (editable)
data/characters/      biblioteca de Level20: index.json + una ficha por personaje
js/dice.js            motor de dados (puro)
js/rules.js           reglas 5e: modificadores, descansos, subida de nivel, validación
js/store.js           persistencia local, exportar/importar, biblioteca (añadir/actualizar)
js/extractor.js       código que el usuario ejecuta en Level20 con su sesión (consola o favorito de un clic)
js/level20sync.js     importa el paquete: valida, convierte y añade/actualiza
js/nivel20.js         conversor puro de la vista JSON de una ficha de Level20 al formato del panel
js/generator.js       prompts de creación/actualización + extracción de JSON
js/model3d.js         modelo 3D del zorro (carga Three.js bajo demanda)
js/core.js            estado compartido y tiradas con animación
js/forms.js           formularios de edición
js/views.js           vistas
js/main.js            arranque y navegación
tests/unit.mjs        pruebas de lógica   → node tests/unit.mjs
tests/ui.py           pruebas de interfaz → python3 tests/ui.py (Playwright)
```

## Datos pendientes de la ficha original
Retrato, experiencia, subclase, descripción/personalidad/historia, rango de *Llama sagrada*, trucos y conjuros preparados que la ficha indica pero no lista, estadísticas de la maza y pesos. Aparecen marcados como «Pendiente» y se completan desde la propia app.

## Sobre las fichas de la Biblioteca
- Son **copias**: se extrajeron el 2026-12-01 de la cuenta del usuario con su propia sesión iniciada. Para refrescarlas usa «Importar desde Level20…».
- Los textos largos de conjuros y rasgos están **resumidos** (terminan en «…»); el texto completo está en Level20.
- Level20 no entrega estructurados los usos de recursos por descanso (p. ej. Forma salvaje, puntos de hechicería): aparecen en *pendientes*; añádelos en Recursos.
- En conjuros, «preparado» sigue las marcas de la ficha (preparado o concedido por rasgo/dote/subclase); el resto de la lista figura como «conocido».
- Los retratos son direcciones de imagen de Level20: se ven solo con conexión y si el entorno las permite; si no, se muestra la inicial. Las fichas de `data/characters/` incluyen esos enlaces: **si publicas el repo, serán públicos**; usa un repo privado o bórralos.
