import type { ParadaPayload } from '../types/ruta'
import { TIPO_PARADA_FALLBACK, type TiposRutaResueltos } from './rutaExtremos.util'

export interface ParadaVisibleItem {
  parada: ParadaPayload & { fecha?: string }
  index: number
  isFirst: boolean
  isLast: boolean
}

export const RADIO_AGRUPACION_PX = 50

/**
 * Agrupa las paradas según la escala de zoom y proximidad en píxeles de pantalla (Web Mercator).
 * Garantiza que el punto inicial, el punto final y los tipos no normales siempre permanezcan visibles.
 */
export function agruparParadasPorZoom(
  paradas: Array<ParadaPayload & { fecha?: string }>,
  zoom: number,
  radioPx: number = RADIO_AGRUPACION_PX,
  tiposResueltos: Readonly<TiposRutaResueltos> = TIPO_PARADA_FALLBACK
): ParadaVisibleItem[] {
  if (!paradas || paradas.length === 0) return []

  // Si hay pocos puntos o el zoom es muy alto, retornar todos
  if (paradas.length <= 3 || zoom >= 18) {
    return paradas.map((parada, index) => ({
      parada,
      index,
      isFirst: index === 0,
      isLast: index === paradas.length - 1
    }))
  }

  const escala = Math.pow(2, zoom)
  const total = paradas.length
  const { inicio, fin, normal } = tiposResueltos
  const radioPxSq = radioPx * radioPx

  const puntosProyectados = paradas.map((p, index) => {
    const latitudAjustada = Math.max(-85, Math.min(85, p.lat))
    const x = ((p.lon + 180) / 360) * 256 * escala
    const sinLat = Math.sin((latitudAjustada * Math.PI) / 180)
    const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * 256 * escala
    const isFirst = index === 0
    const isLast = index === total - 1
    const esExtremo = isFirst || isLast || p.tipo === inicio || p.tipo === fin
    const esEspecial = esExtremo || p.tipo !== normal

    return {
      item: {
        parada: p,
        index,
        isFirst,
        isLast
      },
      x,
      y,
      esEspecial,
      visitado: false
    }
  })

  const visibles: ParadaVisibleItem[] = []

  // Preservar puntos prioritarios (Inicio, Fin y paradas con tipos específicos fuera del clúster)
  puntosProyectados.forEach(punto => {
    if (punto.esEspecial) {
      punto.visitado = true
      visibles.push(punto.item)
    }
  })

  // Agrupar puntos intermedios normales según el radio de píxeles
  for (let i = 0; i < puntosProyectados.length; i++) {
    if (puntosProyectados[i].visitado) continue
    puntosProyectados[i].visitado = true

    visibles.push(puntosProyectados[i].item)

    for (let j = i + 1; j < puntosProyectados.length; j++) {
      if (puntosProyectados[j].visitado) continue

      const dx = puntosProyectados[i].x - puntosProyectados[j].x
      const dy = puntosProyectados[i].y - puntosProyectados[j].y

      if (dx * dx + dy * dy <= radioPxSq) {
        puntosProyectados[j].visitado = true
      }
    }
  }

  return visibles.sort((a, b) => a.index - b.index)
}
