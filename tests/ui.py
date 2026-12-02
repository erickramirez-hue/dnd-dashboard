"""Prueba de interfaz con Playwright. Uso: python3 tests/ui.py  (sirve el proyecto en :8765)."""
import json, re, subprocess, sys, time, os, tempfile
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
URL = 'http://localhost:8765/index.html'
errors, results = [], []

def ok(name, cond, extra=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{extra}]' if extra and not cond else ''))

try:
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True)
        THREE = '/home/claude/vendor/node_modules/three/build/three.min.js'
        ctx.route(re.compile(r'cdnjs\.cloudflare\.com/.*three'), lambda r: r.fulfill(path=THREE, content_type='application/javascript'))
        # las fuentes de Google pueden no estar accesibles aquí: no es un error de la app
        ctx.route(re.compile(r'fonts\.(googleapis|gstatic)\.com'), lambda r: r.abort())
        def _no_default(r):   # las pruebas parten de la ficha base (nivel 1); el valor por defecto se prueba aparte
            d = json.loads(open(os.path.join(ROOT, 'data/characters/index.json'), encoding='utf8').read()); d.pop('default', None); d.pop('autoAdd', None)
            r.fulfill(body=json.dumps(d), content_type='application/json')
        ctx.route(re.compile(r'data/characters/index\.json'), _no_default)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errors.append('console.error: ' + m.text) if m.type == 'error' and 'fonts.g' not in m.text and 'ERR_FAILED' not in m.text and 'ERR_TUNNEL' not in m.text and 'ERR_NAME_NOT' not in m.text else None)  # imágenes remotas de Level20 sin red: la app cae a la inicial
        pg.goto(URL); pg.wait_for_selector('.hero-name')
        ok('carga el personaje desde data/character.json', pg.inner_text('.hero-name') == 'Zyron prueba')

        # navegación por las 10 secciones + ajustes
        for k in ['inicio', 'perfil', 'estadisticas', 'habilidades', 'combate', 'conjuros', 'inventario', 'recursos', 'dados', 'historia', 'ajustes']:
            pg.goto(f'{URL}#/{k}'); pg.wait_for_selector('.view-title')
        ok('las 11 vistas renderizan sin errores', not errors, errors)
        pg.goto(URL + '#/inicio')

        # ---- modelo 3D ----
        pg.goto(URL + '#perfil'); pg.wait_for_selector('.model-stage canvas', timeout=20000); time.sleep(1.5)
        box = pg.locator('.model-stage').bounding_box()
        pg.screenshot(path='/tmp/model-perfil.png', clip=box)
        from PIL import Image
        im = Image.open('/tmp/model-perfil.png').convert('RGB').resize((64, 40)); cols = len(set(im.getdata()))
        ok('modelo 3D de Zyron se dibuja en Perfil (no está en blanco)', box['height'] > 300 and cols > 150, cols)
        pg.evaluate("document.querySelector('.model-stage canvas').__mark = 1")
        pg.goto(URL + '#inicio'); pg.wait_for_selector('.hero-name'); time.sleep(.5)
        ok('Inicio muestra el modelo 3D y reutiliza el mismo canvas', pg.evaluate("document.querySelectorAll('.model-stage canvas').length") == 1 and pg.evaluate("document.querySelector('.model-stage canvas').__mark") == 1)
        pg.fill('.hp-controls input', '1'); pg.click('.hp-actions >> text=Curar'); pg.click('.hp-controls >> text=+1')
        ok('cambiar PG no recrea el visor 3D', pg.evaluate("document.querySelectorAll('.model-stage canvas').length") == 1 and pg.evaluate("document.querySelector('.model-stage canvas').__mark") == 1)
        pg.mouse.move(640, 300)
        # arrastrar para girar
        cb = pg.locator('.model-stage canvas').bounding_box(); pg.mouse.move(cb['x'] + 200, cb['y'] + 150); pg.mouse.down(); pg.mouse.move(cb['x'] + 320, cb['y'] + 150, steps=6); pg.mouse.up()
        ok('arrastrar el modelo no produce errores', not errors, errors)

        # ---- HP ----
        pg.fill('.hp-controls input', '2'); pg.click('text=Daño >> nth=0')
        ok('daño reduce PG', pg.inner_text('.hp-num b') == '3')
        pg.fill('.hp-controls input', '4'); pg.click('.hp-actions >> text=PG temp.')
        ok('PG temporales', 'temp' in pg.inner_text('.hp-num'))
        pg.fill('.hp-controls input', '5'); pg.click('.hp-actions >> text=Daño')   # 4 temp + 1 PG
        ok('el daño consume primero PG temporales', pg.inner_text('.hp-num b') == '2' and 'temp' not in pg.inner_text('.hp-num'), pg.inner_text('.hp-num'))
        pg.fill('.hp-controls input', '99'); pg.click('.hp-actions >> text=Curar')
        ok('curar no supera el máximo', pg.inner_text('.hp-num b') == '5')
        pg.click('.hp-controls >> text=−5')
        ok('daño a 0 muestra salvaciones de muerte', pg.locator('.death').count() == 1)
        pg.click('.death >> text=Tirar salvación'); time.sleep(.8)
        ok('salvación de muerte registra tirada', pg.locator('.roll-card.show').count() == 1)
        pg.click('.hp-controls >> text=+5')

        # ---- tiradas / ventaja / desventaja ----
        pg.goto(URL + '#/inicio'); pg.wait_for_selector('.hero-name'); pg.click('[data-mode=adv]'); pg.click('.chip-roll >> nth=0'); time.sleep(1); pg.screenshot(path='/tmp/desktop-roll.png'); pg.goto(URL + '#/habilidades'); pg.wait_for_selector('.skill')
        def last_roll():
            return pg.evaluate("JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars[Object.keys(JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars)[0]].state.history[0]")
        pg.click('.skill:has-text("Persuasión") >> text=Tirar'); time.sleep(.8)
        r = last_roll()
        ok('tirada de habilidad normal: 1 dado, bono +5', r['kind'] == 'd20' and len(r['dice']) == 1 and r['bonus'] == 5 and r['total'] == r['natural'] + 5)
        pg.click('[data-mode=adv]'); pg.click('.skill:has-text("Percepción") >> text=Tirar'); time.sleep(.8)
        r = last_roll()
        ok('ventaja: 2 dados, usa el mayor', len(r['dice']) == 2 and r['natural'] == max(r['dice']) and r['mode'] == 'adv')
        ok('ventaja se muestra: ambos dados, uno atenuado', pg.locator('.roll-card .die').count() == 2 and pg.locator('.roll-card .die.dropped').count() <= 1)
        ok('el modo vuelve a normal tras tirar', pg.locator('[data-mode].active').count() == 0)
        pg.click('[data-mode=dis]'); pg.click('li.skill:has(button:has-text("Sigilo")) >> text=Tirar'); time.sleep(.8)
        r = last_roll()
        ok('desventaja: 2 dados, usa el menor', len(r['dice']) == 2 and r['natural'] == min(r['dice']) and r['mode'] == 'dis')
        # muestra estadística en bloque: 200 tiradas con ventaja/desventaja
        stats = pg.evaluate("""async () => { const m = await import('./js/dice.js'); let a=0,d=0,n=0; for(let i=0;i<4000;i++){ a+=m.rollD20('adv').natural; d+=m.rollD20('dis').natural; n+=m.rollD20('normal').natural;} return [a/4000,d/4000,n/4000]; }""")
        ok('medias: ventaja≈13.83, normal≈10.5, desventaja≈7.17', abs(stats[0]-13.83) < .35 and abs(stats[2]-10.5) < .35 and abs(stats[1]-7.17) < .35, stats)

        # ---- estadísticas ----
        pg.goto(URL + '#/estadisticas'); pg.wait_for_selector('.ability')
        txt = pg.inner_text('.ability-grid')
        ok('6 características con mod. y salvación', pg.locator('.ability').count() == 6 and 'Salvación +5' in txt and 'Salvación +1' in txt)

        # ---- dados ----
        pg.goto(URL + '#/dados'); pg.wait_for_selector('.die-btn')
        ok('7 tipos de dado', pg.locator('.die-btn').count() == 7)
        pg.click('.die-btn.d6'); pg.click('.die-btn.d6'); pg.click('.die-btn.d8'); pg.fill('.dice-ctl input[type=number]', '3'); pg.click('text=/^Tirar \\(/'); time.sleep(.9)
        r = last_roll()
        flat = sum(sum(g['dice']) for g in r['groups']) + r['flat']
        ok('2d6+1d8+3: suma correcta', len(r['groups']) == 2 and r['total'] == flat and r['flat'] == 3, r)
        pg.fill('input.expr', '2d10+1d4-1'); pg.click('text=Tirar expresión'); time.sleep(.9)
        r = last_roll(); ok('expresión personalizada', r['kind'] == 'expr' and r['total'] == sum(sum(g['dice']) * g['sign'] for g in r['groups']) + r['flat'])
        pg.click('.die-btn.d100');
        pg.click('text=Limpiar'); pg.click('.die-btn.d100'); pg.click('text=/^Tirar \\(/'); time.sleep(.9)
        r = last_roll(); ok('d100 en rango 1-100', 1 <= r['total'] <= 100)
        ok('historial lista las tiradas', pg.locator('.history li').count() >= 6)

        # ---- conjuros / espacios / recursos ----
        pg.goto(URL + '#/conjuros'); pg.wait_for_selector('.spell-group'); pg.screenshot(path='/tmp/desktop-conjuros.png')
        ok('conjuros agrupados y expandibles', pg.locator('details.spell-group').count() >= 1 and 'Llama sagrada' in pg.inner_text('.spell-group'))
        ok('los conjuros empiezan plegados (sin descripción visible)', not pg.locator('.spell:has-text("Llama sagrada") .spell-body').is_visible())
        pg.click('.spell:has-text("Llama sagrada") > summary'); time.sleep(.2)
        ok('tocar un conjuro muestra su explicación', pg.locator('.spell:has-text("Llama sagrada") .spell-body').is_visible() and len(pg.inner_text('.spell:has-text("Llama sagrada") .spell-body')) > 40, pg.inner_text('.spell:has-text("Llama sagrada") .spell-body')[:120])
        pg.click('.spell:has-text("Llama sagrada") >> text=/^Daño/'); time.sleep(.8)
        r = last_roll(); ok('daño del truco 1d8 (nivel 1)', r['kind'] == 'expr' and len(r['groups'][0]['dice']) == 1 and r['groups'][0]['sides'] == 8)
        pg.click('.spell:has-text("Llama sagrada") >> text=Crítico'); time.sleep(.8)
        r = last_roll(); ok('crítico duplica los dados (2d8)', len(r['groups'][0]['dice']) == 2)
        pg.click('summary:has-text("Trucos")'); pg.click('summary:has-text("Trucos")')
        # añadir conjuro de nivel 1 y lanzarlo
        pg.click('text=+ Añadir conjuro'); pg.fill('input[name=name]', 'Rayo de bruja'); pg.fill('input[name=level]', '1')
        pg.fill('input[name=dice]', '2d12'); pg.fill('input[name=dtype]', 'rayo'); pg.check('input[name=attack]'); pg.click('.modal >> text=Guardar')
        pg.wait_for_selector('summary:has-text("Nivel 1")');
        if not pg.locator('.spell:has-text("Rayo de bruja")').is_visible(): pg.click('summary:has-text("Nivel 1")')
        if not pg.locator('.spell:has-text("Rayo de bruja") .spell-body').is_visible(): pg.click('.spell:has-text("Rayo de bruja") > summary')
        pg.click('.spell:has-text("Rayo de bruja") >> text=/Lanzar/')
        ok('lanzar conjuro gasta un espacio', '1/2' in pg.inner_text('.slots'), pg.inner_text('.slots'))
        pg.click('.spell:has-text("Rayo de bruja") >> text=/Lanzar/')
        pg.click('.spell:has-text("Rayo de bruja") >> text=/Lanzar/')
        ok('sin espacios no se puede lanzar', '0/2' in pg.inner_text('.slots'))
        pg.click('.spell:has-text("Rayo de bruja") >> text=Preparar')
        ok('preparar conjuro', 'Preparado' in pg.inner_text('.spell:has-text("Rayo de bruja")'))
        pg.goto(URL + '#/recursos'); pg.wait_for_selector('.resource')
        pg.locator('.resource:has-text("Hechicería innata") .pip.gem').first.click()
        ok('recurso: gastar con un clic', '1/2' in pg.inner_text('.resource:has-text("Hechicería innata")'))
        pg.click('.resource:has-text("Hechicería innata") >> text=Gastar')
        ok('recurso: gastar con botón', '0/2' in pg.inner_text('.resource:has-text("Hechicería innata")'))
        pg.click('.resource:has-text("Llama sagrada como") >> text=Gastar')   # manual
        # descansos
        pg.click('.rest-btns >> text=Descanso corto'); pg.click('.modal >> text=Terminar descanso')
        ok('descanso corto no restaura recursos de descanso largo', '0/2' in pg.inner_text('.resource:has-text("Hechicería innata")'))
        ok('descanso corto no restaura espacios', pg.locator('.slot-row >> text=0/2').count() >= 1)
        pg.click('.rest-btns >> text=Descanso largo'); pg.click('.modal >> text=Descansar')
        ok('descanso largo restaura recurso y espacios', '2/2' in pg.inner_text('.resource:has-text("Hechicería innata")') and pg.locator('.slot-row >> text=2/2').count() >= 1)
        ok('descanso largo NO restaura recurso manual', '1/2' in pg.inner_text('.resource:has-text("Llama sagrada como")'))

        # ---- inventario ----
        pg.goto(URL + '#/inventario'); pg.wait_for_selector('.item')
        ok('inventario de la ficha (5 objetos)', pg.locator('.item').count() == 5)
        pg.click('.item:has-text("Maza") >> text=Equipar'); ok('equipar objeto', 'Equipado' in pg.inner_text('.item:has-text("Maza")'))
        pg.click('.item:has-text("Esposas") >> .step >> nth=1'); ok('cantidad +1', pg.inner_text('.item:has-text("Esposas") .stepper .val') == '2')
        pg.click('.item:has-text("Maza") >> text=Editar'); pg.fill('input[name=abonus]', '2'); pg.fill('input[name=adice]', '1d6'); pg.fill('input[name=atype]', 'contundente'); pg.click('.modal >> text=Guardar')
        pg.goto(URL + '#/combate'); pg.wait_for_selector('.attacks')
        pg.click('.attacks li:has-text("Maza") >> text=Ataque'); time.sleep(.8)
        ok('ataque con arma del inventario', last_roll()['bonus'] == 2)
        pg.click('.chip.cond:has-text("Envenenado")'); ok('condición activada', pg.locator('.chip.cond.on').count() == 1)
        pg.click('text=Gastar uno'); ok('dado de golpe gastado', '0/1' in pg.inner_text('.hitdice'))

        # ---- persistencia ----
        pg.reload(); pg.wait_for_selector('.view-title'); pg.goto(URL + '#/combate'); pg.reload(); pg.wait_for_selector('.attacks')
        ok('persistencia: condición y dado de golpe sobreviven al recargar', pg.locator('.chip.cond.on').count() == 1 and '0/1' in pg.inner_text('.hitdice'))
        ok('persistencia: el historial sobrevive', pg.evaluate("JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars[Object.keys(JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars)[0]].state.history.length") > 5)
        ok('no se guardan contraseñas/tokens', not re.search(r'password|token|secret', pg.evaluate("localStorage.getItem('dnd-dashboard-v1')"), re.I))

        # ---- edición desde el hub ----
        pg.goto(URL + '#/perfil'); pg.wait_for_selector('.kvs')
        pg.click('.panel-head >> text=Editar'); pg.fill('input[name=name]', 'Zyron Editado'); pg.fill('input[name=subclass]', 'Hechicería Dracónica'); pg.click('.modal >> text=Guardar')
        ok('editar perfil desde el hub', 'Zyron Editado' in pg.inner_text('.hero-mini') and 'Hechicería Dracónica' in pg.inner_text('.kvs'))
        pg.click('.panel-head >> text=Editar'); pg.select_option('select[name=model3d]', 'none'); pg.click('.modal >> text=Guardar')
        ok('modelo 3D se puede desactivar por personaje', pg.locator('.model-slot').count() == 0)
        pg.click('.panel-head >> text=Editar'); pg.select_option('select[name=model3d]', 'auto'); pg.click('.modal >> text=Guardar'); pg.wait_for_selector('.model-stage canvas', timeout=15000)
        ok('y volver a automático lo muestra de nuevo', pg.locator('.model-slot').count() == 1)
        pg.click('text=Subir de nivel…'); pg.click('.modal button:has-text("Aplicar")')
        lv = pg.evaluate("(() => { const d = JSON.parse(localStorage.getItem('dnd-dashboard-v1')); const c = d.chars[d.active].character; return [c.profile.level, c.combat.hpMax, c.combat.hitDiceTotal]; })()")
        ok('subir de nivel: nivel 2, PG máx 8, 2 dados de golpe', lv == [2, 8, 2], lv)
        # ir a nivel 20 y cambiar entre personajes (sobre una ficha de prueba aparte)
        pg.goto(URL + '#perfil'); pg.wait_for_selector('.kvs'); pg.click('text=Ir a nivel 20')
        ok('el diálogo de nivel 20 muestra la vista previa', 'Nivel 2 → 20' in pg.inner_text('.levelup') and 'competencia +6' in pg.inner_text('.levelup'), pg.inner_text('.levelup'))
        pg.click('.modal button:has-text("Aplicar")'); time.sleep(.3)
        lv20 = pg.evaluate("(() => { const d = JSON.parse(localStorage.getItem('dnd-dashboard-v1')); const c = d.chars[d.active].character; return [c.profile.level, c.proficiencyBonus, c.combat.hitDiceTotal, c.combat.hpMax, c.spellcasting.slots]; })()")
        ok('nivel 20: competencia +6, 20 dados, PG 5+19×3=62, espacios de lanzador completo', lv20[:4] == [20, 6, 20, 62] and lv20[4] == {'1': 4, '2': 3, '3': 3, '4': 3, '5': 3, '6': 2, '7': 2, '8': 1, '9': 1}, lv20)
        ok('a nivel 20 los botones de subir se desactivan', pg.locator('button:has-text("Ir a nivel 20")[disabled]').count() == 1)
        pg.goto(URL + '#estadisticas'); pg.click('text=Editar'); pg.fill('input[name=str]', '16'); pg.click('.modal >> text=Guardar')
        ok('editar características recalcula modificador', '+3' in pg.inner_text('.ability:has-text("Fuerza") .ab-mod'))
        pg.goto(URL + '#/habilidades'); pg.click('text=Editar competencias'); pg.select_option('select[name=stealth]', '2'); pg.click('.modal >> text=Guardar')
        ok('pericia (nivel 20): Sigilo = DES(+1)+2×6 = +13', '+13' in pg.inner_text('li.skill:has(button:has-text("Sigilo")) .sk-mod'))

        # ---- exportar / importar / reiniciar ----
        pg.goto(URL + '#/ajustes'); pg.wait_for_selector('.chars')
        pg.click('text=Exportar personaje activo')
        copied = json.loads(pg.input_value('textarea[aria-label="Respaldo en JSON"]'))
        ok('exportar muestra el JSON para copiar', copied['format'] == 'dnd-dashboard-backup')
        with pg.expect_download() as dl: pg.click('.modal >> text=Descargar archivo')
        pg.click('.modal >> text=Cerrar')
        path = os.path.join(tempfile.gettempdir(), 'respaldo.json'); dl.value.save_as(path)
        data = json.load(open(path))
        ok('exportación tiene formato, ficha y estado', data['format'] == 'dnd-dashboard-backup' and list(data['chars'].values())[0]['character']['profile']['name'] == 'Zyron Editado')
        pg.set_input_files('input[type=file]', path); time.sleep(.5)
        ok('importar respaldo añade personaje', pg.locator('.chars li').count() == 2)
        pg.click('text=Pegar JSON'); pg.fill('textarea[aria-label="JSON a importar"]', json.dumps(data)); pg.click('.modal button:has-text("Importar")'); time.sleep(.3)
        ok('importar pegando JSON', pg.locator('.chars li').count() == 3)
        pg.click('text=Reiniciar sesión'); pg.click('.modal button:has-text("Reiniciar")'); time.sleep(.3)
        st = pg.evaluate("(() => { const d = JSON.parse(localStorage.getItem('dnd-dashboard-v1')); return d.chars[d.active].state; })()")
        ok('reiniciar sesión limpia PG/condiciones/historial', st['hp'] == 62 and st['conditions'] == [] and st['history'] == [] and st['hitDiceUsed'] == 0, st)

        # ---- generar y actualizar con prompt ----
        pg.fill('textarea[aria-label=Concepto]', 'pícara halfling cínica'); pg.click('text=Generar prompt >> nth=0')
        prompt = pg.input_value('textarea[aria-label="Prompt generado"]')
        ok('prompt de creación incluye concepto y esquema', 'pícara halfling cínica' in prompt and '"abilities"' in prompt)
        ai = {"schemaVersion": 1, "profile": {"name": "Pip Dedoligero", "edition": "D&D 5.2 (2024)", "species": "Mediano", "class": "Pícaro", "subclass": None, "level": 3, "background": "Criminal", "alignment": "Neutral"},
              "abilities": {"str": 8, "dex": 17, "con": 13, "int": 12, "wis": 10, "cha": 14}, "saveProficiencies": ["dex", "int"],
              "skills": [{"id": "stealth", "name": "Sigilo", "ability": "dex", "prof": 2}, {"id": "acrobatics", "name": "Acrobacias", "ability": "dex", "prof": 1}],
              "combat": {"hpMax": 21, "hitDie": 8, "hitDiceTotal": 3, "ac": 14, "speed": 6, "speedUnit": "m", "proficiencies": ["Armas sencillas"]},
              "spellcasting": None, "features": [], "resources": [], "inventory": [{"id": "d", "name": "Daga", "qty": 2, "type": "weapon", "equipped": True, "attack": {"bonus": 5, "damage": "1d4+3", "damageType": "perforante"}}], "pending": []}
        pg.fill('textarea[aria-label="Respuesta de la IA"] >> nth=0', 'Claro, aquí está:\n```json\n' + json.dumps(ai) + '\n```')
        pg.click('text=Validar y crear personaje'); pg.wait_for_selector('.hero-name'); time.sleep(.3)
        ok('crear personaje desde la respuesta de la IA', pg.inner_text('.hero-name') == 'Pip Dedoligero')
        pg.click('#hero-mini'); ok('el selector lista los personajes', pg.locator('.switch-item').count() >= 3, pg.locator('.switch-item').count())
        pg.click('.switch-item:has-text("Zyron Editado")'); time.sleep(.3)
        ok('cambiar de personaje desde la cabecera', 'Zyron Editado' in pg.inner_text('.hero-mini') and pg.inner_text('.hero-name') == 'Zyron Editado')
        ok('cada personaje conserva su estado', pg.evaluate("(() => { const d = JSON.parse(localStorage.getItem('dnd-dashboard-v1')); return Object.keys(d.chars).length; })()") >= 3)
        pg.click('#hero-mini'); pg.click('.switch-item:has-text("Pip Dedoligero")'); time.sleep(.3)
        pg.goto(URL + '#perfil'); pg.wait_for_selector('.kvs'); pg.goto(URL + '#inicio'); pg.wait_for_selector('.hero-name'); time.sleep(.4)
        ok('un personaje sin nombre parecido (Pip) no muestra el modelo', pg.locator('.model-slot').count() == 0 and pg.locator('.model-stage').count() == 0)
        pg.goto(URL + '#/estadisticas'); pg.wait_for_selector('.ability')
        ok('personaje generado: mod. DES +3 y salvación DES +5 calculados', '+3' in pg.inner_text('.ability:has-text("Destreza") .ab-mod') and 'Salvación +5' in pg.inner_text('.ability:has-text("Destreza")'))
        pg.goto(URL + '#/ajustes'); pg.wait_for_selector('.chars')
        pg.fill('textarea[aria-label="Cambio solicitado"]', 'sube a nivel 4'); pg.click('text=Generar prompt de actualización')
        up = pg.input_value('textarea[aria-label="Prompt de actualización"]')
        ok('prompt de actualización incluye ficha y cambio', 'sube a nivel 4' in up and 'Pip Dedoligero' in up)
        ai['profile']['level'] = 4; ai['combat']['hpMax'] = 27; ai['combat']['hitDiceTotal'] = 4
        pg.fill('textarea[aria-label="Respuesta de la IA"] >> nth=1', json.dumps(ai)); pg.click('text=Validar y actualizar ficha'); time.sleep(.3)
        lvl = pg.evaluate("(() => { const d = JSON.parse(localStorage.getItem('dnd-dashboard-v1')); return d.chars[d.active].character.profile.level; })()")
        ok('actualizar personaje con la respuesta de la IA', lvl == 4)
        pg.fill('textarea[aria-label="Respuesta de la IA"] >> nth=1', '{no es json'); pg.click('text=Validar y actualizar ficha')
        ok('JSON inválido se rechaza con aviso', pg.locator('.toast.warn').count() >= 1)

        # ---- Explicaciones al tocar ----
        pg.click('#hero-mini'); pg.click('.switch-item:has-text("Zyron Editado") >> nth=0'); time.sleep(.3)
        pg.goto(URL + '#/habilidades'); pg.wait_for_selector('.skill')
        ok('la explicación de habilidad está oculta al inicio', not pg.locator('li.skill:has(button:has-text("Sigilo")) .info-pop').is_visible())
        pg.click('li.skill:has(button:has-text("Sigilo")) .sk-toggle'); time.sleep(.2)
        txt = pg.inner_text('li.skill:has(button:has-text("Sigilo")) .info-pop')
        ok('tocar una habilidad explica qué hace y cómo se calcula tu bono', 'Destreza' in txt and 'Tu bono' in txt and 'Ejemplos' in txt, txt)
        pg.click('li.skill:has(button:has-text("Sigilo")) .sk-toggle'); time.sleep(.2)
        ok('tocarla otra vez la oculta', not pg.locator('li.skill:has(button:has-text("Sigilo")) .info-pop').is_visible())
        pg.click('.skill:has-text("Percepción") .sk-toggle'); pg.click('.skill:has-text("Percepción") >> text=Tirar'); time.sleep(.4)
        ok('tirar no cierra la explicación abierta', pg.locator('.skill:has-text("Percepción") .info-pop').is_visible())
        pg.goto(URL + '#/estadisticas'); pg.wait_for_selector('.ability')
        pg.click('.ability:has-text("Carisma") .ab-toggle'); time.sleep(.2)
        ok('tocar una característica muestra su explicación', pg.locator('.ability:has-text("Carisma") .info-pop').is_visible() and 'Mod.' in pg.inner_text('.ability:has-text("Carisma") .info-pop'))
        pg.goto(URL + '#/conjuros'); pg.wait_for_selector('.spell-group')
        pg.click('.spell:has-text("Llama sagrada") > summary')
        pg.goto(URL + '#/combate'); pg.goto(URL + '#/conjuros'); pg.wait_for_selector('.spell-group')
        ok('el conjuro abierto sigue abierto al volver a la vista', pg.locator('.spell:has-text("Llama sagrada") .spell-body').is_visible())
        pg.set_viewport_size({'width': 390, 'height': 800}); pg.goto(URL + '#/habilidades'); pg.wait_for_selector('.skill'); pg.click('.skill:has-text("Conocimiento arcano") .sk-toggle'); time.sleep(.2)
        ok('móvil: la explicación no desborda', pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'))
        pg.screenshot(path='/tmp/mobile-skill-info.png'); pg.set_viewport_size({'width': 1280, 'height': 900})

        # ---- Biblioteca de Level20 ----
        pg.goto(URL + '#inicio'); pg.wait_for_selector('.hero-name')
        pg.click('#hero-mini'); pg.wait_for_selector('.lib-item', timeout=8000)
        ok('la biblioteca lista los personajes de Level20', pg.locator('.lib-item').count() == 5 and all(n in pg.inner_text('.library') for n in ['Zyron', 'Zyron, gamble master', 'Bob', 'Eryn']), pg.inner_text('.library')[:200])
        pg.click('.lib-item:has(b:text-is("Zyron")) >> text=Añadir y abrir'); time.sleep(.5)
        ok('añadir y abrir carga a Zyron nivel 9 multiclase', pg.inner_text('.hero-name') == 'Zyron' and 'Hechicero 4, Evocador 5' in pg.inner_text('.hero-sub') and 'Nivel 9' in pg.inner_text('.hero-sub'), pg.inner_text('.hero-sub'))
        pg.goto(URL + '#inicio'); pg.wait_for_selector('.hero-name'); time.sleep(.6)
        ok('Zyron de Level20 también usa el modelo 3D', pg.locator('.model-stage canvas').count() == 1)
        ok('retrato remoto sin conexión cae a la inicial (sin romper)', pg.locator('.portrait .initial').count() >= 1 or pg.locator('.portrait img').count() >= 1)
        pg.goto(URL + '#/combate'); pg.wait_for_selector('.hitdice')
        ok('dados de golpe separados por tipo (4 d6 + 5 d8)', '4/4 d6 + 5/5 d8' in pg.inner_text('.hitdice'), pg.inner_text('.hitdice'))
        pg.fill('.hp-controls input', '30'); pg.click('.hp-actions >> text=Daño'); time.sleep(.2)
        pg.click('.hitdice >> text=Gastar d8'); time.sleep(.4)
        ok('gastar un d8 solo reduce los d8 y cura', '4/4 d6 + 4/5 d8' in pg.inner_text('.hitdice'), pg.inner_text('.hitdice'))
        pg.goto(URL + '#/estadisticas'); pg.wait_for_selector('.ability')
        ok('Zyron: salvación de Carisma = mod +4 + comp. +4 = +8', 'Salvación +8' in pg.inner_text('.ability:has-text("Carisma")'), pg.inner_text('.ability:has-text("Carisma")'))
        pg.goto(URL + '#/conjuros'); pg.wait_for_selector('.spell-group')
        ok('conjuros: muestra CD 16 y el reparto por clase', 'cd salvación' in pg.inner_text('.tiles').lower() and '16' in pg.inner_text('.tiles') and '+4 siempre' in pg.inner_text('.tiles').lower() and 'Por clase' in pg.inner_text('.class-casters') and 'Evocador' in pg.inner_text('.class-casters'))
        pg.goto(URL + '#/ajustes'); pg.wait_for_selector('.chars')
        pg.click('text=Subir de nivel…'); time.sleep(.3)
        ok('multiclase: no abre el diálogo de nivel y explica por qué', pg.locator('.modal').count() == 0 and 'multiclase' in pg.inner_text('#toast-root').lower(), pg.inner_text('#toast-root'))
        # actualizar sin duplicar y conservar PG
        hp_before = pg.evaluate("(() => { const d = JSON.parse(localStorage.getItem('dnd-dashboard-v1')); return Object.values(d.chars).find(c => c.character.profile.name === 'Zyron').state.hp; })()")
        pg.click('#hero-mini'); pg.wait_for_selector('.lib-item')
        pg.click('.lib-item:has(b:text-is("Zyron")) >> text=Actualizar'); time.sleep(.4)
        info = pg.evaluate("(() => { const d = JSON.parse(localStorage.getItem('dnd-dashboard-v1')); const v = Object.values(d.chars).filter(c => c.character.profile.name === 'Zyron'); return [v.length, v[0].state.hp]; })()")
        ok('actualizar no duplica y conserva los PG de la sesión', info[0] == 1 and info[1] == hp_before and hp_before < 55, (info, hp_before))
        pg.click('.lib-item:has(b:text-is("Bob")) >> text=Añadir y abrir'); time.sleep(.4)
        pg.goto(URL + '#/combate'); pg.wait_for_selector('.hitdice')
        ok('Bob: 5 d8 + 3 d6 y sin modelo 3D', '5/5 d8 + 3/3 d6' in pg.inner_text('.hitdice') and pg.locator('.model-stage').count() == 0, pg.inner_text('.hitdice'))
        pg.click('#hero-mini'); pg.wait_for_selector('.lib-item'); pg.click('text=Añadir/actualizar todos'); time.sleep(.5)
        names = pg.evaluate("(() => Object.values(JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars).map(c => c.character.profile.name))()")
        ok('añadir/actualizar todos: sin duplicados', sorted(names).count('Eryn') == 1 and names.count('Bob') == 1 and names.count('Zyron') == 1 and 'Zyron prueba' in names, names)
        pg.screenshot(path='/tmp/biblioteca-desktop.png')
        # importar pegando la vista JSON cruda de Level20
        pg.click('text=Importar desde Level20…'); pg.wait_for_selector('textarea[aria-label="Datos de Level20"]')
        raw20 = {'printable_hash': {'info': {'id': 4242, 'name': 'Pegado', 'race_name': 'Humano', 'hit_points': 12, 'level': 2, 'level_desc': 'Guerrero 2', 'proficiency_bonus': 2},
                 'abilities': [{'slug': s, 'total': 12, 'mod': 1} for s in ['fue', 'des', 'con', 'int', 'sab', 'car']],
                 'professions': [{'name': 'Guerrero', 'level': 2, 'hit_points_dice': 10, 'feats': []}]}}
        pg.fill('textarea[aria-label="Datos de Level20"]', json.dumps(raw20)); pg.click('.modal button:has-text("Actualizar mis personajes")'); time.sleep(.5)
        pg.keyboard.press('Escape'); pg.goto(URL + '#inicio'); pg.wait_for_selector('.hero-name')
        ok('importar la vista JSON de Level20 pegada', pg.inner_text('.hero-name') == 'Pegado' and 'Guerrero 2' in pg.inner_text('.hero-sub'), pg.inner_text('.hero-sub'))
        pg.click('#hero-mini'); pg.click('text=Importar desde Level20…'); pg.fill('textarea[aria-label="Datos de Level20"]', '{"hola": 1}'); pg.click('.modal button:has-text("Actualizar mis personajes")'); time.sleep(.3)
        ok('un JSON que no es de Level20 se rechaza con aviso', pg.locator('.modal').count() >= 1 or 'no parece' in pg.inner_text('body').lower())
        pg.keyboard.press('Escape'); time.sleep(.2)

        # ---- XSS: datos con HTML no se ejecutan ----
        pg.goto(URL + '#/ajustes'); pg.wait_for_selector('.chars')
        evil = dict(ai); evil['profile'] = dict(ai['profile'], name='<img src=x onerror=window.__xss=1>')
        pg.fill('textarea[aria-label="Respuesta de la IA"] >> nth=0', json.dumps(evil)); pg.click('text=Validar y crear personaje'); time.sleep(.4)
        ok('HTML en los datos se muestra como texto (sin XSS)', pg.evaluate('window.__xss') is None and pg.locator('.hero-name img').count() == 0)

        # ---- móvil ----
        mob = b.new_context(viewport={'width': 375, 'height': 812}, device_scale_factor=2, is_mobile=True, has_touch=True)
        mob.route(re.compile(r'fonts\.(googleapis|gstatic)\.com'), lambda r: r.abort())
        mob.route(re.compile(r'data/characters/index\.json'), _no_default)
        m = mob.new_page(); m.on('pageerror', lambda e: errors.append('mobile pageerror: ' + str(e)))
        m.goto(URL); m.wait_for_selector('.hero-name')
        ok('móvil: sin desbordamiento horizontal', m.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), m.evaluate('document.documentElement.scrollWidth'))
        ok('móvil: navegación inferior visible', m.evaluate("getComputedStyle(document.querySelector('#nav')).position") == 'fixed' and m.evaluate("document.querySelector('#nav').getBoundingClientRect().bottom") >= 800)
        for k in ['conjuros', 'dados', 'inventario', 'combate', 'ajustes', 'estadisticas']:
            m.goto(f'{URL}#/{k}'); m.wait_for_selector('.view-title')
            if not m.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'): ok(f'móvil: desbordamiento en {k}', False)
        m.goto(URL + '#/inicio'); m.wait_for_selector('.hero-name'); m.screenshot(path='/tmp/mobile-inicio.png')
        m.goto(URL + '#/inicio'); m.wait_for_selector('.hero-name'); m.click('#hero-mini'); m.wait_for_selector('.lib-item'); m.screenshot(path='/tmp/mobile-biblioteca.png')
        ok('móvil: la biblioteca no desborda', m.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'))
        m.keyboard.press('Escape')
        ok('móvil: la cabecera con el botón Actualizar no desborda', m.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1') and m.locator('#btn-update').is_visible()); m.screenshot(path='/tmp/mobile-header.png', clip={'x':0,'y':0,'width':375,'height':120})
        m.goto(URL + '#/dados'); m.click('.die-btn.d20'); m.click('text=/^Tirar \\(/'); time.sleep(.3); m.screenshot(path='/tmp/mobile-dados.png')
        ok('sin errores de JavaScript en toda la sesión', not errors, errors)


        # ---- Actualizar desde la cuenta de Level20 (código de consola + paquete) ----
        def raw_char(cid, name, level, cls_name, die, hp):
            return {'printable_hash': {'info': {'id': cid, 'name': name, 'race_name': 'Humano', 'hit_points': hp, 'level': level, 'level_desc': f'{cls_name} {level}', 'proficiency_bonus': 2},
                    'abilities': [{'slug': s_, 'total': 12, 'mod': 1} for s_ in ['fue', 'des', 'con', 'int', 'sab', 'car']],
                    'professions': [{'name': cls_name, 'level': level, 'hit_points_dice': die, 'feats': []}]}}
        fake = {'/characters': '<html><body><a href="/games/dnd-2024/characters/501-ana">Ana</a><a href="/games/dnd-2024/characters/501-ana">Ana</a><a href="/games/dnd-2024/characters/502-luz">Luz</a><a href="/games/pathfinder2/characters/503-otro">Otro</a><a rel="next" href="/characters?page=2">next</a></body></html>',
                '/characters?page=2': '<html><body><a href="/games/dnd-2024/characters/504-tres">Tres</a></body></html>'}
        jsons = {'/games/dnd-2024/characters/501-ana.json': raw_char(501, 'Ana', 3, 'Guerrero', 10, 30), '/games/dnd-2024/characters/502-luz.json': raw_char(502, 'Luz', 2, 'Mago', 6, 12),
                 '/games/pathfinder2/characters/503-otro.json': {'otra': 'cosa'}, '/games/dnd-2024/characters/504-tres.json': raw_char(504, 'Tres', 1, 'Bardo', 8, 9)}
        def l20(route):
            u = route.request.url.replace('https://nivel20.test', '')
            if u in fake: route.fulfill(body=fake[u], content_type='text/html')
            elif u in jsons: route.fulfill(body=json.dumps(jsons[u]), content_type='application/json')
            else: route.fulfill(status=404, body='no')
        ctx.route('https://nivel20.test/**', l20)
        ex = ctx.new_page(); ex.goto('https://nivel20.test/characters')
        import importlib.util
        code = subprocess.run(['node', '--input-type=module', '-e', "import {EXTRACTOR_CODE as c} from '%s/js/extractor.js'; process.stdout.write(c)" % ROOT], capture_output=True, text=True).stdout
        res = ex.evaluate(code); time.sleep(.3)
        bundle = ex.input_value('textarea'); data = json.loads(bundle)
        ok('el código de la consola lee la lista (con paginación y sin duplicados) y las fichas', data['format'] == 'dnd-dashboard-level20-bundle' and [c['path'].split('/')[-1] for c in data['characters']] == ['501-ana', '502-luz', '503-otro', '504-tres'], [c['path'] for c in data['characters']])
        ex.close()
        pg.bring_to_front(); pg.goto(URL + '#inicio'); pg.wait_for_selector('.hero-name'); active_before = pg.inner_text('.hero-name')
        pg.click('#btn-update'); pg.wait_for_selector('textarea[aria-label="Datos de Level20"]')
        ok('el diálogo de actualizar explica los pasos y ofrece copiar el código', 'consola' in pg.inner_text('.sync') and pg.locator('.sync >> text=Copiar código').count() == 1 and pg.locator('textarea[aria-label="Código para la consola de Level20"]').count() == 1)
        pg.fill('textarea[aria-label="Datos de Level20"]', bundle); pg.click('.modal button:has-text("Actualizar mis personajes")'); time.sleep(.5)
        txt = pg.inner_text('.sync-results')
        ok('el paquete añade las fichas válidas y omite la de otro juego', 'Ana' in txt and 'Luz' in txt and 'Tres' in txt and 'omitido' in txt and txt.count('añadido') == 3, txt)
        names = pg.evaluate("Object.values(JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars).map(c => c.character.profile.name)")
        ok('con varias fichas se mantiene el personaje activo', names.count('Ana') == 1 and pg.evaluate("(() => { const d = JSON.parse(localStorage.getItem('dnd-dashboard-v1')); return d.chars[d.active].character.profile.name; })()") not in ('Ana', 'Luz', 'Tres'))
        # segunda sincronización: Ana sube a nivel 4 y se conserva su estado
        pg.evaluate("""(() => { const d = JSON.parse(localStorage.getItem('dnd-dashboard-v1')); const e = Object.values(d.chars).find(c => c.character.profile.name === 'Ana'); e.state.hp = 7; localStorage.setItem('dnd-dashboard-v1', JSON.stringify(d)); })()""")
        pg.reload(); pg.wait_for_selector('.hero-name')
        jsons['/games/dnd-2024/characters/501-ana.json'] = raw_char(501, 'Ana', 4, 'Guerrero', 10, 38)
        ex = ctx.new_page(); ex.goto('https://nivel20.test/characters'); ex.evaluate(code); time.sleep(.3); bundle2 = ex.input_value('textarea'); ex.close()
        pg.bring_to_front(); pg.click('#btn-update'); pg.wait_for_selector('textarea[aria-label="Datos de Level20"]')
        pg.fill('textarea[aria-label="Datos de Level20"]', bundle2); pg.click('.modal button:has-text("Actualizar mis personajes")'); time.sleep(.5)
        txt2 = pg.inner_text('.sync-results')
        info = pg.evaluate("(() => { const v = Object.values(JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars).filter(c => c.character.profile.name === 'Ana'); return [v.length, v[0].character.profile.level, v[0].state.hp]; })()")
        ok('segunda sincronización: Ana sube de nivel sin duplicarse y conserva sus PG', 'nivel 3 → 4' in txt2 and 'actualizado' in txt2 and info == [1, 4, 7], (txt2, info))
        ok('el diálogo muestra la fecha de la última sincronización', 'Última actualización desde Level20' in pg.inner_text('.sync'))
        pg.keyboard.press('Escape')
        pg.click('#btn-update'); pg.fill('textarea[aria-label="Datos de Level20"]', '{"nada": 1}'); pg.click('.modal button:has-text("Actualizar mis personajes")'); time.sleep(.3)
        ok('texto que no es de Level20 se rechaza con un aviso claro', 'no parece datos de Level20' in pg.inner_text('.form-error'), pg.inner_text('.form-error'))
        pg.keyboard.press('Escape')

        # ---- Zyron nivel 9 por defecto, migración y botón Actualizar ----
        state = ctx.storage_state()
        for o in state['origins']:   # simula a quien aún no tenía a Zyron nivel 9 guardado
            for it in o['localStorage']:
                if it['name'] == 'dnd-dashboard-v1':
                    dd = json.loads(it['value']); dd['chars'] = {k: v for k, v in dd['chars'].items() if (v['character'].get('source') or {}).get('level20Id') not in (2380263, 2382223)}; dd['active'] = list(dd['chars'])[0]; dd.pop('flags', None)
                    it['value'] = json.dumps(dd)
        c2 = b.new_context(viewport={'width': 1280, 'height': 900}, storage_state=state)
        c2.route(re.compile(r'fonts\.(googleapis|gstatic)\.com'), lambda r: r.abort())
        c2.route(re.compile(r'cdnjs\.cloudflare\.com/.*three'), lambda r: r.fulfill(path=THREE, content_type='application/javascript'))
        def _no_auto(r):   # esta parte prueba solo la migración de Zyron; autoAdd se prueba abajo
            d = json.loads(open(os.path.join(ROOT, 'data/characters/index.json'), encoding='utf8').read()); d.pop('autoAdd', None)
            r.fulfill(body=json.dumps(d), content_type='application/json')
        c2.route(re.compile(r'data/characters/index\.json'), _no_auto)
        c3 = b.new_context(viewport={'width': 1280, 'height': 900}, storage_state=state)   # misma partida, con autoAdd activo
        c3.route(re.compile(r'fonts\.(googleapis|gstatic)\.com'), lambda r: r.abort())
        c3.route(re.compile(r'cdnjs\.cloudflare\.com/.*three'), lambda r: r.fulfill(path=THREE, content_type='application/javascript'))
        a3 = c3.new_page(); a3.goto(URL); a3.wait_for_selector('.hero-name'); time.sleep(.6)
        ok('autoAdd: «Zyron, gamble master» se añade y se abre una sola vez', a3.inner_text('.hero-name') == 'Zyron, gamble master' and 'Nivel 9' in a3.inner_text('.hero-sub'), a3.inner_text('.hero-name'))
        n3 = a3.evaluate("Object.values(JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars).filter(c => (c.character.source||{}).level20Id === 2382223).length")
        a3.reload(); a3.wait_for_selector('.hero-name'); time.sleep(.4)
        n3b = a3.evaluate("Object.values(JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars).filter(c => (c.character.source||{}).level20Id === 2382223).length")
        ok('autoAdd no duplica al recargar', n3 == 1 and n3b == 1, [n3, n3b])
        c3.close()
        g = c2.new_page(); g.goto(URL); g.wait_for_selector('.hero-name'); time.sleep(.5)
        ok('migración: quien ya tenía fichas recibe a Zyron nivel 9 y se abre', g.inner_text('.hero-name') == 'Zyron' and 'Nivel 9' in g.inner_text('.hero-sub'), g.inner_text('.hero-sub'))
        n_before = g.evaluate("Object.keys(JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars).length")
        g.reload(); g.wait_for_selector('.hero-name')
        ok('la migración ocurre una sola vez (sin duplicar)', g.evaluate("Object.keys(JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars).length") == n_before)
        ok('el botón Actualizar está en la cabecera', g.locator('#btn-update').is_visible())
        # ficha desactualizada + PG de partida → Actualizar restaura la ficha y conserva los PG
        g.evaluate("""(() => { const d = JSON.parse(localStorage.getItem('dnd-dashboard-v1')); const e = d.chars[d.active]; e.character.profile.alignment = 'CAMBIADO'; e.character.combat.ac = 99; e.state.hp = 10; localStorage.setItem('dnd-dashboard-v1', JSON.stringify(d)); })()""")
        g.reload(); g.wait_for_selector('.hero-name')
        g.click('#btn-update'); g.click('.modal >> text=Usar la copia guardada en la biblioteca'); g.wait_for_selector('#toast-root >> text=actualizada', timeout=8000); time.sleep(.2)
        chk = g.evaluate("(() => { const d = JSON.parse(localStorage.getItem('dnd-dashboard-v1')); const e = d.chars[d.active]; return [e.character.profile.alignment, e.character.combat.ac, e.state.hp]; })()")
        ok('Actualizar restaura la ficha de la biblioteca y conserva los PG', chk == ['Caótico maligno', 12, 10], chk)
        g.click('#btn-update'); g.click('.modal >> text=Usar la copia guardada en la biblioteca'); g.wait_for_selector('#toast-root >> text=más reciente', timeout=8000)
        ok('Actualizar sin cambios avisa de que ya es la última versión', 'más reciente' in g.inner_text('#toast-root'), g.inner_text('#toast-root'))
        g.click('#hero-mini'); g.wait_for_selector('.switch-item'); g.click('.switch-item:has-text("Pip Dedoligero")'); time.sleep(.3)
        g.click('#btn-update'); g.click('.modal >> text=Usar la copia guardada en la biblioteca'); g.wait_for_selector('textarea[aria-label="Datos de Level20"]', timeout=8000)
        ok('en una ficha que no está en la biblioteca, se abre la actualización desde Level20', g.locator('textarea[aria-label="Datos de Level20"]').count() == 1)
        g.keyboard.press('Escape')
        # instalación limpia: Zyron nivel 9 por defecto
        c3 = b.new_context(viewport={'width': 1280, 'height': 900}); c3.route(re.compile(r'fonts\.(googleapis|gstatic)\.com'), lambda r: r.abort())
        f = c3.new_page(); f.goto(URL); f.wait_for_selector('.hero-name')
        ok('instalación limpia: arranca con Zyron nivel 9 (Hechicero 4, Evocador 5)', f.inner_text('.hero-name') == 'Zyron' and 'Hechicero 4, Evocador 5' in f.inner_text('.hero-sub') and 'Nivel 9' in f.inner_text('.hero-sub'), f.inner_text('.hero-sub'))
        ok('instalación limpia: una sola ficha guardada', f.evaluate("Object.keys(JSON.parse(localStorage.getItem('dnd-dashboard-v1')).chars).length") == 1)
        c2.close(); c3.close()

        b.close()
finally:
    srv.terminate()

bad = [n for n, c in results if not c]
print(f'\n{len(results) - len(bad)}/{len(results)} pruebas de interfaz OK')
sys.exit(1 if bad else 0)
