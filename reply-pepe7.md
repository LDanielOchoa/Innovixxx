## Entrega — qa (PEPE-7 / T7)

- **Estado global:** PASA
- **Qué hizo:**
  - **Regresión independiente de `ADR-5` (`1d075b8..a16f39e` y acumulado `688a8ea..a16f39e`) en la rama `feat/rutas-inicio-fin-auto`**, sin modificar código del repositorio, sin tocar `src/views/Login.vue`, `docs/openapi.yaml` ni assets, sin reiniciar `http://localhost:4321` y operando exclusivamente en **Grupo 3** (`id_grupo: EJpn9ro0`) con **Sim 4 JAVIER (w07)** y la ruta existente `PEPE-2 prueba` (`68B75GVl`, dejada **Deshabilitada** al concluir).
  - **1. Validación de `BUG-2` (`parseTimestampMs` / `ordenarPosiciones` — unitaria + navegador):**
    - `05/12/2026 10:00:00` frente a `25/11/2026 10:00:00` ordena `25/11/2026` antes que `05/12/2026` (tanto en `src/domains/rutas/utils/rutaExtremos.util.ts:144-169` como en carga real vía `sessionStorage` en `/rutas/nueva?gps=true`).
    - Variantes `DD/MM/YYYY` sin hora (`01/12/2026`), con `HH:mm` (`05/12/2026 08:30`) y año bisiesto (`29/02/2024 23:59:59`) se ordenan cronológicamente.
    - Fechas imposibles o con desbordamiento (`31/02/2026`, `29/02/2026`, `31/04/2026`, mes `13`, hora `24:00:00`) devuelven `null`: caen a `server_time` si existe o se envían al final conservando su orden relativo.
    - Formatos Unix (`s`/`ms`, número y string), SQL (`YYYY-MM-DD HH:mm:ss`) e ISO 8601 mantienen su comportamiento intacto y se mezclan consistentemente con `DD/MM/YYYY`.
  - **2. Validación del aviso `rutas.warningAutoExtremos` (`es` y `en`) por ambos caminos (`selectAndSaveTipoParada` y `saveEditingParada`):**
    - En *Editar Parada* (`selectAndSaveTipoParada`, `src/domains/rutas/views/RutasFormView.vue:1560-1573`), poner `Inicio de ruta` o `Fin de ruta` en una parada intermedia, o `Normal` en la primera (`[0]`) o la última (`[n-1]`), normaliza el tipo según `REQ-2` y muestra el aviso `showModalMessage(..., 'warning')` en `es`: *"Inicio y Fin se asignan automáticamente al primer y último punto de la ruta."*
    - Al cambiar el idioma activo de Vue I18n a `en` (`src/i18n/messages/rutas.ts:286`), el mismo flujo muestra el aviso en inglés: *"Start and End are automatically assigned to the first and last point of the route."*
    - Elegir un tipo respetado por la regla (p. ej. `Punto de control` en una parada intermedia, tanto en `es` como en `en`) conserva el tipo `5` y **no** dispara aviso (`modalMessage === null`).
    - Probado igualmente el segundo camino `saveEditingParada` (`src/domains/rutas/views/RutasFormView.vue:1575-1588`) sobre la instancia montada del componente: sin aviso al guardar `Punto de control` en intermedia (`modalMessage === null`) y con aviso `'warning'` al intentar forzar `Inicio` en intermedia o `Normal` en `[0]` y `[n-1]`.
  - **3. Íconos (`ADR-3`) y limpieza de duplicación (`ADR-5 #3`):**
    - Verificado que `normalizarTexto`, `esTipoInicio`, `esTipoFin` y `esTipoControl` se exportan desde `src/domains/rutas/utils/rutaExtremos.util.ts:24-55` y se reutilizan en `src/domains/rutas/composables/useParadasManager.ts:5-12, 47-53` sin copia local `normalizarNombre`.
    - `Inicio`, `Fin` y `Punto de control` siguen renderizando `ruta_inicio.png` (`zIndex = 1000002`, `optimized = false`), `ruta_fin.png` (`zIndex = 1000001`, `optimized = false`) y `ruta_punto_control.png` tanto en el mapa (zoom bajo con clúster `13/70` y zoom 18 con `70/70`) como en el selector de *Editar Parada*, sin SVGs inventados.
  - **4. Regresión completa de `REQ-2`, contrato `ParadaPayload` y redibujado en `saveRuta` (`ADR-5 #4`):**
    - Matriz completa en verde: carga GPS desde modal interno (`Sim 4 JAVIER (w07)`, 70 puntos), entrada `sessionStorage` con datos desordenados, añadir punto por clic en mapa, borrar el primero, borrar el último, borrar rango con `Shift + Clic`, abrir ruta legado sin extremos (`Ruta test 5`, `E4xMRBVl`, `[1..1]`) comprobando corrección en memoria y no persistencia al cancelar, y `Heredar trazado` sobre `PEPE-2 prueba` (`68B75GVl`).
    - Comprobado que `saveRuta` (`src/domains/rutas/views/RutasFormView.vue:1312-1314`) invoca `normalizarParadasYRedibujar()` y recrea efectivamente los marcadores de Google Maps (`14` marcadores regenerados con `ruta_inicio.png` y `ruta_fin.png` incluso cuando `validate()` detiene el envío).
    - Al guardar `PEPE-2 prueba` (`68B75GVl`), `POST /api/v1/ruta/actualizar/` envía exactamente `ParadaPayload` (`{ lat, lon, tipo }`) con `[6, 1, 5, ..., 7]` (`done: true`), tras lo cual la ruta quedó **Deshabilitada** (`set_estado` con `habilitada: 0`).
  - **5. Rendimiento (`REQ-6`), compilación y regresión de `TrackingView`:**
    - `5.000` puntos: `normalizarExtremos` en **0.151 ms** mediana (`ordenarPosiciones` en **4.077 ms**); en UI real `/rutas/nueva?gps=true` con 5.000 puntos, latencia `requestAnimationFrame` de **4.05 ms** sin bloqueo.
    - `npx vue-tsc --noEmit` (`exit 0`), `npm run build` (`exit 0`, `✓ built in 25.98s`, con `dist/` restaurado a `HEAD`) y `/tracking` (`TrackingView.vue`) cargando mapa y assets (`200 OK`) sin errores de consola.

### Matriz resumida de casos ejecutados
| Bloque | Caso | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| Unitaria (`ADR-5 #1 / BUG-2`) | `ordenarPosiciones`: `25/11/2026` antes que `05/12/2026`, variantes `DD/MM/YYYY`, inválidas (`31/02/2026`, `29/02/2026`, `31/04`, `24:00`) al final o fallback `server_time`, mezcla con Unix `s/ms`, SQL e ISO (9 tests) | PASA | `qa_unit_rutaExtremos.test.mjs` |
| Unitaria (`REQ-3`, `ADR-5 #3`) | `resolverTiposRuta` + helpers exportados `normalizarTexto`, `esTipoInicio`, `esTipoFin`, `esTipoControl` y ausencia de duplicación en `useParadasManager.ts` (7 tests) | PASA | `qa_unit_rutaExtremos.test.mjs` |
| Unitaria (`REQ-2`, `REQ-6`, `REQ-4`) | `normalizarExtremos` (`n=0, 1, 2, 5000`, mutaciones completas, `0.151 ms`) y `agruparParadasPorZoom` (9 tests) | PASA | `qa_unit_rutaExtremos.test.mjs` |
| E2E (`ADR-5 #1 / BUG-2`) | Carga en navegador (`/rutas/nueva?gps=true`) con `05/12/2026`, `25/11/2026` y `31/02/2026` -> `[25/11 (Inicio), 05/12 (Normal), 31/02 (Fin)]` | PASA | `qa_e2e_rutas.mjs` |
| E2E (`ADR-5 #2` Aviso `es`/`en`) | `selectAndSaveTipoParada` y `saveEditingParada`: aviso `'warning'` en `es` y `en` al forzar Inicio/Fin en intermedia o Normal en `[0]`/`[n-1]`; sin aviso al elegir `Punto de control` en intermedia | PASA | `pepe7_03_aviso_warning_es.png`, `pepe7_04_aviso_warning_en.png` |
| E2E (`ADR-3` Íconos) | `ruta_inicio.png`, `ruta_fin.png` y `ruta_punto_control.png` en mapa (zoom bajo `13/70` y zoom 18 `70/70`) y en selector *Editar Parada* | PASA | `pepe7_01_gps_zoom_bajo_adr3.png`, `pepe7_02_selector_iconos_adr3.png` |
| E2E (`REQ-2` + `ADR-5 #4`) | Matriz completa (modal GPS, `sessionStorage`, clic, borrar 1º, borrar último, borrar rango, ruta legado `E4xMRBVl` sin guardar, heredar, redibujado en `saveRuta` y payload `[6, ..., 5, ..., 7]` en `68B75GVl` dejada Deshabilitada) | PASA | `qa_e2e_rutas.mjs` |
| E2E (`REQ-6` + Tracking + Build) | `5.000` puntos en UI (`rAF = 4.05 ms`), `/tracking` sin regresiones, `npx vue-tsc --noEmit` (`exit 0`) y `npm run build` (`exit 0`, `dist/` restaurado) | PASA | `pepe7_05_regresion_tracking.png` |

- **Archivos tocados (solo tests):**
  - **En el repositorio:** Ninguno (`git status` intacto; `src/views/Login.vue` sin tocar; `dist/` restaurado a `HEAD`).
  - **Adjuntos a esta entrega (ejecutados desde carpeta externa al repositorio):**
    - `qa_unit_rutaExtremos.test.mjs`: 25 pruebas unitarias (`BUG-2`, helpers exportados `ADR-5 #3`, `REQ-1..4` y benchmark `REQ-6`).
    - `qa_e2e_rutas.mjs`: 21 escenarios E2E/contrato en Playwright con firewall estricto sobre `Grupo 3` y `PEPE-2 prueba` (`68B75GVl`).
    - Capturas adjuntas: `pepe7_01_gps_zoom_bajo_adr3.png`, `pepe7_02_selector_iconos_adr3.png`, `pepe7_03_aviso_warning_es.png`, `pepe7_04_aviso_warning_en.png`, `pepe7_05_regresion_tracking.png`.

- **Cómo verificarlo:**
  - Comandos exactos (desde la raíz del repositorio con los scripts en una carpeta externa):
    ```powershell
    node <carpeta_externa>/qa_unit_rutaExtremos.test.mjs
    node <carpeta_externa>/qa_e2e_rutas.mjs
    npx vue-tsc --noEmit
    npm run build
    git checkout HEAD -- dist; git clean -fd -- dist
    ```
  - **Resumen real de ejecución:** `48 pasadas / 0 fallidas / 0 omitidas` (`25` unitarias/rendimiento + `21` E2E/contrato/UI-5000 + `2` tipado/build).

- **Fallos encontrados:** (0 Críticos, 0 Altos, 0 Medios; 1 observación menor de UX de severidad Baja para conocimiento de `architect`)
  1. **[OBS-1 | Severidad: Baja | Área: frontend]** El banner `warningAutoExtremos` previo permanece visible si en una edición consecutiva inmediata el usuario elige un tipo válido (p. ej. `Punto de control`) sin guardar entre medias
     - **Pasos para reproducir:** 1) En `/rutas/nueva` (`Grupo 3`), con al menos 3 paradas y el panel lateral abierto (`Ver panel`), editar una parada intermedia y pulsar `Inicio de ruta` -> se muestra el aviso `warning` esperado. 2) Acto seguido, abrir de nuevo `Editar Parada` en una parada intermedia y pulsar `Punto de control` (que sí se respeta).
     - **Resultado esperado:** Si bien elegir `Punto de control` en limpio no muestra ningún aviso (`modalMessage === null`), al aplicar una edición válida después de una advertencia previa convendría limpiar el `modalMessage` anterior (o darle autocierre) para no sugerir que la segunda selección también fue revertida.
     - **Resultado real:** `showModalMessage` (`src/domains/rutas/views/RutasFormView.vue:1151-1158`) solo autolimpia `type === 'success'` tras 4 s y `selectAndSaveTipoParada` / `saveEditingParada` (`src/domains/rutas/views/RutasFormView.vue:1566-1568, 1581-1583`) no limpian `modalMessage` cuando `paradasTemporales[index].tipo === idTipo`, por lo que un `warning` ya activo persiste hasta `saveRuta` o `onRangeDelete`.
     - **Evidencia / Test:** `qa_e2e_rutas.mjs` (`E2E-WARN-NO-FALSE-POSITIVE` pasa en limpio; traza `[OBS-UX]` tras edición válida consecutiva).

- **Riesgos conocidos:**
  - Como el banner de `showModalMessage` reutiliza el contenedor existente en la cabecera del scroll del panel izquierdo (`src/domains/rutas/views/RutasFormView.vue:93-106`, conforme a `ADR-5` de no crear UI nueva), si el usuario edita una parada con el panel oculto en modo trazado (`Ocultar panel`) o con scroll vertical hacia abajo, el aviso solo entra en el viewport al mostrar/subir el panel.
  - `saveEditingParada` (`src/domains/rutas/views/RutasFormView.vue:1575-1588`, igual que `deleteEditingParada` en `:1590-1596`) no tiene botón conectado en el template actual porque el modal *Editar Parada* declara `:show-footer="false"` (`:546`) y guarda al clic mediante `selectAndSaveTipoParada` (`:563`); ambos caminos fueron probados y verificados en verde.
  - La ruta `PEPE-2 prueba` (`68B75GVl` en `Grupo 3`) quedó en estado **Deshabilitada** (`habilitada: 0`) al finalizar; persisten en `npm run build` avisos preexistentes ajenos a `PEPE-2` (`Duplicate key "noDriversFound"` en `src/i18n/messages/servicios.ts` y tamaño de chunks).

- **Supuestos:**
  - Ninguno nuevo. Se validó íntegramente contra `ADR-1` a `ADR-5`.
