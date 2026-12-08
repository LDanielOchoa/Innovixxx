import { ref, shallowRef, watch, onUnmounted } from 'vue'
import type { Ref } from 'vue'
import type { ParadaPayload, TipoParada } from '../types/ruta'
import { agruparParadasPorZoom, RADIO_AGRUPACION_PX } from '../utils/rutasCluster.util'
import { resolverTiposRuta, type TiposRutaResueltos } from '../utils/rutaExtremos.util'

import rutaBalanza from '../../../assets/ruta_balanza.png'
import rutaGasolinera from '../../../assets/ruta_gasolinera.png'
import rutaParqueadero from '../../../assets/ruta_parqueadero.png'
import rutaPuntoControl from '../../../assets/ruta_punto_control.png'
import rutaPuntoNormal from '../../../assets/ruta_punto_normal.png'

// Íconos SVG de Inicio (verde) y Fin (rojo) con contraste WCAG AA sobre mapa claro, oscuro y satélite (REQ-4).
// Se definen aquí en lugar de sobrescribir los PNG compartidos con TrackingView.
const buildExtremoSvgUrl = (label: string, fill: string, stroke: string): string => {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">` +
    `<defs><filter id="s" x="-20%" y="-20%" width="140%" height="140%">` +
    `<feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#0f172a" flood-opacity="0.45"/>` +
    `</filter></defs>` +
    `<g filter="url(#s)">` +
    `<line x1="32" y1="30" x2="32" y2="57" stroke="${stroke}" stroke-width="5" stroke-linecap="round"/>` +
    `<line x1="32" y1="30" x2="32" y2="57" stroke="${fill}" stroke-width="3" stroke-linecap="round"/>` +
    `<circle cx="32" cy="57" r="4.2" fill="${fill}" stroke="${stroke}" stroke-width="2"/>` +
    `<path d="M8 10 H56 Q50 20 56 30 H8 Q14 20 8 10 Z" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/>` +
    `<text x="32" y="23.5" text-anchor="middle" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="11.5" font-weight="900" letter-spacing="0.4">${label}</text>` +
    `</g></svg>`
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`
}

export const RUTA_INICIO_ICON_URL = buildExtremoSvgUrl('INICIO', '#15803d', '#ffffff')
export const RUTA_FIN_ICON_URL = buildExtremoSvgUrl('FIN', '#dc2626', '#ffffff')

// ── Helpers de geometría y tipos ──────────────────────────────

const Z_INDEX_INICIO = 1_000_002
const Z_INDEX_FIN = 1_000_001
const Z_INDEX_ESPECIAL_BASE = 100_000
const Z_INDEX_NORMAL_BASE = 1_000

const escapeHtml = (texto: string): string =>
  texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const normalizarNombre = (nombre: string): string =>
  nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

const getIconUrl = (
  tipoId: number,
  tiposResueltos: TiposRutaResueltos,
  tiposCatalogo: TipoParada[]
): string => {
  if (tipoId === tiposResueltos.inicio) return RUTA_INICIO_ICON_URL
  if (tipoId === tiposResueltos.fin) return RUTA_FIN_ICON_URL
  if (tipoId === tiposResueltos.normal) return rutaPuntoNormal

  const tipoCatalogo = tiposCatalogo.find(t => t.id_tipo === tipoId)
  if (tipoCatalogo?.nombre) {
    const norm = normalizarNombre(tipoCatalogo.nombre)
    if (norm.includes('gasolinera') || norm.includes('gasolineria') || norm.includes('fuel')) return rutaGasolinera
    if (norm.includes('parqueadero') || norm.includes('parking')) return rutaParqueadero
    if (norm.includes('balanza') || norm.includes('escala') || norm.includes('weight')) return rutaBalanza
    if (norm.includes('control') || norm.includes('checkpoint')) return rutaPuntoControl
    if (norm.includes('inicio') || norm.includes('inicial') || /\bstart\b/.test(norm)) return RUTA_INICIO_ICON_URL
    if (/\bfin\b/.test(norm) || /\bfinal\b/.test(norm) || /\bend\b/.test(norm)) return RUTA_FIN_ICON_URL
  }

  switch (tipoId) {
    case 1: return rutaPuntoNormal
    case 2: return rutaGasolinera
    case 3: return rutaParqueadero
    case 4: return rutaBalanza
    case 5: return rutaPuntoControl
    case 6: return RUTA_INICIO_ICON_URL
    case 7: return RUTA_FIN_ICON_URL
    default: return rutaPuntoNormal
  }
}

// Loader visual que se muestra en la posición del punto mientras se elimina.
const SPINNER_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">` +
  `<circle cx="24" cy="24" r="20" fill="#ffffff" stroke="#fecaca" stroke-width="2" opacity="0.95">` +
  `<animate attributeName="r" values="20;18;20" dur="1s" repeatCount="indefinite"/>` +
  `</circle>` +
  `<circle cx="24" cy="24" r="14" fill="none" stroke="#ef4444" stroke-width="3.5" ` +
  `stroke-dasharray="60 30" stroke-linecap="round">` +
  `<animateTransform attributeName="transform" type="rotate" from="0 24 24" to="360 24 24" dur="0.6s" repeatCount="indefinite"/>` +
  `</circle></svg>`
const SPINNER_ICON_URL = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(SPINNER_SVG)}`

// Cache en memoria para DataURLs de íconos ya generados
const iconCache = new Map<string, string>()
const placeholderCache = new Map<string, string>()

const createPlaceholderIcon = (strokeColor: string, isNormal: boolean): string => {
  const cacheKey = `${strokeColor}_${isNormal}`
  if (placeholderCache.has(cacheKey)) {
    return placeholderCache.get(cacheKey)!
  }

  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  const centerX = size / 2
  ctx.clearRect(0, 0, size, size)

  if (isNormal) {
    const centerY = size / 2
    ctx.beginPath()
    ctx.arc(centerX, centerY, 9, 0, 2 * Math.PI)
    ctx.fillStyle = strokeColor || '#3b82f6'
    ctx.fill()
  } else {
    // Pin con punta hacia abajo
    const pinTop = 14
    const pinRadius = 14
    const pinBottomY = 60

    ctx.beginPath()
    ctx.arc(centerX, pinTop + pinRadius, pinRadius, Math.PI, 0, false)
    ctx.lineTo(centerX, pinBottomY)
    ctx.closePath()
    ctx.fillStyle = strokeColor || '#3b82f6'
    ctx.fill()

    // Círculo blanco interno
    ctx.beginPath()
    ctx.arc(centerX, pinTop + pinRadius, 5.5, 0, 2 * Math.PI)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
  }

  const resultDataUrl = canvas.toDataURL()
  placeholderCache.set(cacheKey, resultDataUrl)
  return resultDataUrl
}

const createCircularIcon = (
  url: string,
  strokeColor: string,
  isNormal: boolean,
  callback: (dataUrl: string) => void
): (() => void) => {
  const cacheKey = `${url}_${strokeColor}_${isNormal}`
  if (iconCache.has(cacheKey)) {
    callback(iconCache.get(cacheKey)!)
    return () => {}
  }

  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  let cancelled = false
  const cancel = () => { cancelled = true }

  if (!ctx) return cancel

  const img = new Image()

  img.onload = () => {
    if (cancelled) return

    const centerX = size / 2
    ctx.clearRect(0, 0, size, size)

    if (isNormal) {
      const centerY = size / 2
      const imgSize = 32
      ctx.drawImage(img, centerX - imgSize / 2, centerY - imgSize / 2, imgSize, imgSize)
    } else {
      // Dibujar el icono de parada (Inicio, Fin, etc.) apoyado en la base inferior (y = 60)
      const imgSize = 52
      const posY = 60 - imgSize
      ctx.drawImage(img, centerX - imgSize / 2, posY, imgSize, imgSize)
    }

    const resultDataUrl = canvas.toDataURL()
    iconCache.set(cacheKey, resultDataUrl)
    callback(resultDataUrl)
  }

  img.onerror = () => {}

  img.src = url
  return cancel
}

const formatFecha = (fechaStr: any): string => {
  if (!fechaStr) return ''
  const num = Number(fechaStr)
  if (!isNaN(num) && num > 0) {
    const dateObj = new Date(num < 10000000000 ? num * 1000 : num)
    if (!isNaN(dateObj.getTime())) {
      const y = dateObj.getFullYear()
      const m = String(dateObj.getMonth() + 1).padStart(2, '0')
      const d = String(dateObj.getDate()).padStart(2, '0')
      const h = String(dateObj.getHours()).padStart(2, '0')
      const min = String(dateObj.getMinutes()).padStart(2, '0')
      const s = String(dateObj.getSeconds()).padStart(2, '0')
      return `${y}-${m}-${d} ${h}:${min}:${s}`
    }
  }
  return String(fechaStr)
}

// Shared Single InfoWindow para evitar instanciaciones masivas
let sharedInfoWindow: any = null
const getSharedInfoWindow = () => {
  if (!sharedInfoWindow && (window as any).google?.maps?.InfoWindow) {
    sharedInfoWindow = new (window as any).google.maps.InfoWindow({ disableAutoPan: true })
  }
  return sharedInfoWindow
}

// ── Composable Principal ─────────────────────────────────────
export function useParadasManager(
  map: Ref<any>,
  tiposParada: Ref<TipoParada[]>,
  routeColor: Ref<string>,
  onMarkerClick: (index: number, event?: any) => void,
  onMarkerRightClick?: (index: number) => void | Promise<void>,
  onMarkerDragEnd?: (index: number, lat: number, lon: number) => void,
  onMarkerHover?: (index: number | null) => void
) {
  const paradasTemporales = ref<Array<ParadaPayload & { fecha?: string }>>([])
  const paradasMarkers     = shallowRef<any[]>([])
  const paradaIconCancellers = shallowRef<Array<() => void>>([])
  let zoomListener: any = null

  const calculateInsertionIndex = (_lat: number, _lon: number): number => {
    return paradasTemporales.value.length
  }

  // ── Marcadores ────────────────────────────────────────────

  /** Agrega un marcador al mapa para una parada concreta */
  const addMarker = (
    lat: number,
    lon: number,
    tipoNombre: string,
    index: number,
    tipoId: number,
    fecha?: string,
    offsetX: number = 0,
    tiposResueltosParam?: TiposRutaResueltos
  ) => {
    if (!map.value || !(window as any).google) return null

    const tiposResueltos = tiposResueltosParam ?? resolverTiposRuta(tiposParada.value)
    const color = routeColor.value || '#3b82f6'
    const isInicio = tipoId === tiposResueltos.inicio
    const isFin = tipoId === tiposResueltos.fin
    const isNormal = tipoId === tiposResueltos.normal
    const isExtremo = isInicio || isFin
    const currentMap = map.value

    const placeholderColor = isInicio ? '#15803d' : isFin ? '#dc2626' : color
    const iconUrl = getIconUrl(tipoId, tiposResueltos, tiposParada.value)
    const initialIconUrl = isExtremo ? iconUrl : createPlaceholderIcon(placeholderColor, isNormal)
    // offsetX separa visualmente inicio y fin cuando caen en el mismo punto (rutas circulares)
    const anchorPoint = isNormal
      ? new (window as any).google.maps.Point(32, 32)
      : new (window as any).google.maps.Point(32 + offsetX, 60)

    const zIndex = isInicio
      ? Z_INDEX_INICIO
      : isFin
        ? Z_INDEX_FIN
        : isNormal
          ? Z_INDEX_NORMAL_BASE + index
          : Z_INDEX_ESPECIAL_BASE + index

    const marker = new (window as any).google.maps.Marker({
      position: { lat, lng: lon },
      map: currentMap,
      title: tipoNombre,
      draggable: true,
      zIndex,
      ...(isExtremo ? { optimized: false } : {}),
      clickable: true,
      icon: initialIconUrl
        ? {
            url: initialIconUrl,
            scaledSize: new (window as any).google.maps.Size(64, 64),
            anchor: anchorPoint
          }
        : {
            path: (window as any).google.maps.SymbolPath.CIRCLE,
            scale: isNormal ? 8 : 13,
            fillColor: placeholderColor || '#3b82f6',
            fillOpacity: 1,
            strokeWeight: 0
          }
    })

    ;(marker as any)._originalIndex = index

    if (!isExtremo) {
      const cancelIconLoad = createCircularIcon(iconUrl, placeholderColor, isNormal, (dataUrl) => {
        try {
          marker.setIcon({
            url: dataUrl,
            scaledSize: new (window as any).google.maps.Size(64, 64),
            anchor: anchorPoint
          })
        } catch (_) {}
      })
      paradaIconCancellers.value.push(cancelIconLoad)
    }

    // Listener de hover usando InfoWindow compartido y notificación de hover
    marker.addListener('mouseover', () => {
      const currentIdx = (marker as any)._originalIndex ?? paradasMarkers.value.indexOf(marker)
      if (currentIdx !== -1 && currentIdx < paradasTemporales.value.length) {
        if (onMarkerHover) onMarkerHover(currentIdx)
        const parada = paradasTemporales.value[currentIdx]
        const rawName = tiposParada.value.find(t => t.id_tipo === parada?.tipo)?.nombre || tipoNombre || 'Parada'
        const name = escapeHtml(rawName)
        const fechaEscaped = fecha ? escapeHtml(formatFecha(fecha)) : ''
        let contentString = `<div style="background: #ffffff; border-radius: 10px; padding: 8px 14px; text-align: center; font-family: 'Inter', sans-serif; min-width: 140px; box-shadow: 0 4px 14px rgba(15, 23, 42, 0.12);">`
        contentString += `<div style="font-size: 10px; font-weight: 800; color: #3b82f6; text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 2px;">Parada ${currentIdx + 1}</div>`
        contentString += `<div style="font-size: 13px; font-weight: 800; color: #1e293b; text-transform: uppercase; letter-spacing: 0.05em;${fechaEscaped ? ' margin-bottom: 2px;' : ''}">${name}</div>`
        if (fechaEscaped) {
          contentString += `<div style="font-size: 11px; color: #64748b; font-weight: 500; letter-spacing: 0.02em;">${fechaEscaped}</div>`
        }
        contentString += `</div>`

        const iw = getSharedInfoWindow()
        if (iw) {
          iw.setContent(contentString)
          iw.open({ anchor: marker, map: currentMap })
        }
      }
    })

    marker.addListener('mouseout', () => {
      if (onMarkerHover) onMarkerHover(null)
      const iw = getSharedInfoWindow()
      if (iw) iw.close()
    })

    marker.addListener('click', (e: any) => {
      if (e?.domEvent) {
        try {
          if (e.domEvent.shiftKey) {
            e.domEvent.preventDefault?.()
            e.domEvent.stopPropagation?.()
          }
        } catch (_) {}
      }
      const currentIdx = (marker as any)._originalIndex ?? paradasMarkers.value.indexOf(marker)
      if (currentIdx !== -1 && currentIdx < paradasTemporales.value.length) {
        onMarkerClick(currentIdx, e?.domEvent || e)
      }
    })

    marker.addListener('rightclick', (e: any) => {
      if (e?.domEvent) e.domEvent.preventDefault()
      const currentIdx = (marker as any)._originalIndex ?? paradasMarkers.value.indexOf(marker)
      if (currentIdx !== -1 && currentIdx < paradasTemporales.value.length) {
        if (onMarkerRightClick) onMarkerRightClick(currentIdx)
      }
    })

    marker.addListener('dragend', (e: any) => {
      const currentIdx = (marker as any)._originalIndex ?? paradasMarkers.value.indexOf(marker)
      if (currentIdx !== -1 && currentIdx < paradasTemporales.value.length && e.latLng) {
        const newLat = e.latLng.lat()
        const newLng = e.latLng.lng()
        paradasTemporales.value[currentIdx].lat = newLat
        paradasTemporales.value[currentIdx].lon = newLng
        if (onMarkerDragEnd) {
          onMarkerDragEnd(currentIdx, newLat, newLng)
        }
      }
    })

    return marker
  }

  /** Elimina todos los marcadores del mapa */
  const clearMarkers = () => {
    paradaIconCancellers.value.forEach(cancel => { try { cancel() } catch (_) {} })
    paradaIconCancellers.value = []

    if (sharedInfoWindow) {
      try { sharedInfoWindow.close() } catch (_) {}
    }

    const toClean = [...paradasMarkers.value]
    paradasMarkers.value = []
    toClean.forEach(m => {
      try {
        m.setVisible(false)
        m.setMap(null)
        ;(window as any).google?.maps?.event?.clearInstanceListeners(m)
      } catch (_) {}
    })
  }

  /** Actualiza los marcadores visibles según el nivel de zoom y agrupación espacial */
  const updateMarkersForZoom = () => {
    if (!map.value || paradasTemporales.value.length === 0) {
      clearMarkers()
      return
    }

    const zoom = map.value.getZoom() || 13
    const tiposResueltos = resolverTiposRuta(tiposParada.value)
    const visibles = agruparParadasPorZoom(
      paradasTemporales.value,
      zoom,
      RADIO_AGRUPACION_PX,
      tiposResueltos
    )

    clearMarkers()

    // Detectar si inicio y fin están (casi) en el mismo lugar en pantalla
    const lista = paradasTemporales.value
    let separarExtremos = false
    if (lista.length >= 2) {
      const a = lista[0]!
      const b = lista[lista.length - 1]!
      const pxPorGrado = (256 * Math.pow(2, zoom)) / 360
      const dx = (a.lon - b.lon) * pxPorGrado
      const dy = (a.lat - b.lat) * pxPorGrado
      separarExtremos = Math.sqrt(dx * dx + dy * dy) < 40
    }
    const lastIndex = lista.length - 1

    const newMarkers: any[] = []
    visibles.forEach(item => {
      const nombre = tiposParada.value.find(t => t.id_tipo === item.parada.tipo)?.nombre || 'Parada'
      let offsetX = 0
      if (separarExtremos && lastIndex > 0) {
        if (item.index === 0) offsetX = 18       // inicio queda a la izquierda
        else if (item.index === lastIndex) offsetX = -18 // fin queda a la derecha
      }
      const m = addMarker(
        item.parada.lat,
        item.parada.lon,
        nombre,
        item.index,
        item.parada.tipo,
        item.parada.fecha,
        offsetX,
        tiposResueltos
      )
      if (m) {
        ;(m as any)._originalIndex = item.index
        newMarkers.push(m)
      }
    })
    paradasMarkers.value = newMarkers
  }

  /** Redibuja todos los marcadores aplicando la optimización de zoom */
  const redrawMarkers = () => {
    updateMarkersForZoom()
  }

  // ── Sincronización del listener de Zoom ───────────────────────
  const setupZoomListener = () => {
    if (zoomListener) {
      try { (window as any).google?.maps?.event?.removeListener(zoomListener) } catch (_) {}
      zoomListener = null
    }
    if (map.value && (window as any).google?.maps?.event) {
      zoomListener = map.value.addListener('zoom_changed', () => {
        if (paradasTemporales.value.length > 0) {
          updateMarkersForZoom()
        }
      })
    }
  }

  watch(map, (newMap) => {
    if (newMap) {
      setupZoomListener()
      if (paradasTemporales.value.length > 0) {
        updateMarkersForZoom()
      }
    }
  }, { immediate: true })

  // ── CRUD de paradas ───────────────────────────────────────

  /**
   * Inserta una nueva parada y actualiza la visualización optimizada.
   */
  const insertParada = (
    lat: number,
    lon: number,
    tipo: number,
    insertionIndex: number,
    fecha?: string,
    shouldRedraw: boolean = true
  ): number => {
    const newParada: ParadaPayload & { fecha?: string } = { lat, lon, tipo, fecha }
    paradasTemporales.value.splice(insertionIndex, 0, newParada)
    if (shouldRedraw) updateMarkersForZoom()
    return insertionIndex
  }

  /**
   * Elimina de inmediato un marcador concreto del mapa.
   */
  const removeMarkerAt = (index: number) => {
    const marker = paradasMarkers.value.find(m => (m as any)._originalIndex === index) || paradasMarkers.value[index]
    if (marker) {
      try { marker.setVisible(false) } catch (_) {}
      try { marker.setMap(null) } catch (_) {}
      try { (window as any).google?.maps?.event?.clearInstanceListeners(marker) } catch (_) {}
    }
  }

  /**
   * Elimina una parada por índice y refresca la agrupación.
   */
  const deleteParada = (index: number, shouldRedraw: boolean = true): number => {
    if (index < 0 || index >= paradasTemporales.value.length) return -1

    const paradaToDelete = paradasTemporales.value[index]

    // 1. Mostrar spinner en la posición del punto a eliminar
    const marker = paradasMarkers.value.find(m => (m as any)._originalIndex === index)
    const currentMap = map.value
    let spinner: any = null
    if (marker && currentMap && (window as any).google) {
      try {
        const position = marker.getPosition()
        if (position) {
          spinner = new (window as any).google.maps.Marker({
            position,
            map: currentMap,
            icon: {
              url: SPINNER_ICON_URL,
              scaledSize: new (window as any).google.maps.Size(40, 40),
              anchor: new (window as any).google.maps.Point(20, 20)
            },
            optimized: false,
            zIndex: 9999,
            clickable: false
          })
        }
      } catch (_) {}
    }

    // 2. Eliminar del array de datos
    const realIndex = paradasTemporales.value.indexOf(paradaToDelete)
    if (realIndex !== -1) {
      paradasTemporales.value.splice(realIndex, 1)
    }

    // 3. Actualizar marcadores con agrupación
    if (shouldRedraw) updateMarkersForZoom()

    // 4. Quitar el spinner
    if (spinner) {
      setTimeout(() => {
        try { spinner.setMap(null) } catch (_) {}
      }, 150)
    }

    return realIndex !== -1 ? realIndex : index
  }

  /**
   * Elimina un rango continuo de paradas y refresca los marcadores agrupados.
   */
  const deleteParadasRange = (
    startIndex: number,
    endIndex: number,
    shouldRedraw: boolean = true
  ): { from: number; count: number } => {
    const from = Math.max(0, Math.min(startIndex, endIndex))
    const to = Math.min(paradasTemporales.value.length - 1, Math.max(startIndex, endIndex))
    if (from > to || paradasTemporales.value.length === 0) return { from: -1, count: 0 }

    const count = to - from + 1
    paradasTemporales.value.splice(from, count)
    if (shouldRedraw) updateMarkersForZoom()

    return { from, count }
  }

  /** Actualiza el tipo de una parada existente */
  const updateParadaTipo = (index: number, tipo: number, shouldRedraw: boolean = true) => {
    const parada = paradasTemporales.value[index]
    if (!parada) return
    parada.tipo = tipo
    if (shouldRedraw) updateMarkersForZoom()
  }

  onUnmounted(() => {
    if (zoomListener) {
      try { (window as any).google?.maps?.event?.removeListener(zoomListener) } catch (_) {}
      zoomListener = null
    }
    clearMarkers()
  })

  return {
    paradasTemporales,
    paradasMarkers,
    calculateInsertionIndex,
    addMarker,
    clearMarkers,
    redrawMarkers,
    updateMarkersForZoom,
    insertParada,
    deleteParada,
    deleteParadasRange,
    updateParadaTipo
  }
}
