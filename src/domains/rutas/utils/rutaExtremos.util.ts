import type { ParadaPayload, TipoParada } from '../types/ruta'

export interface TiposRutaResueltos {
  inicio: number
  fin: number
  normal: number
}

export interface PosicionOrdenable {
  time_fx?: string | number | null
  server_time?: string | number | null
}

/**
 * IDs de respaldo alineados con el mapeo de íconos en `useParadasManager.ts` (REQ-3):
 * 1 = Normal, 6 = Inicio, 7 = Fin.
 */
export const TIPO_PARADA_FALLBACK: Readonly<TiposRutaResueltos> = Object.freeze({
  inicio: 6,
  fin: 7,
  normal: 1
})

export const normalizarTexto = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')

export const esTipoInicio = (norm: string): boolean =>
  norm === 'inicio' ||
  norm === 'start' ||
  norm === 'punto de inicio' ||
  norm === 'punto inicio' ||
  norm === 'punto inicial' ||
  norm.includes('inicio') ||
  norm.includes('inicial') ||
  /\bstart\b/.test(norm)

export const esTipoFin = (norm: string): boolean =>
  norm === 'fin' ||
  norm === 'final' ||
  norm === 'end' ||
  norm === 'punto final' ||
  norm === 'punto de fin' ||
  norm === 'punto fin' ||
  /\bfin\b/.test(norm) ||
  /\bfinal\b/.test(norm) ||
  /\bend\b/.test(norm)

export const esTipoControl = (norm: string): boolean =>
  norm.includes('control') || norm.includes('checkpoint')

const esTipoEspecialConocido = (norm: string): boolean =>
  esTipoInicio(norm) ||
  esTipoFin(norm) ||
  esTipoControl(norm) ||
  norm.includes('gasolinera') ||
  norm.includes('gasolineria') ||
  norm.includes('fuel') ||
  norm.includes('parqueadero') ||
  norm.includes('parking') ||
  norm.includes('balanza') ||
  norm.includes('escala') ||
  norm.includes('weight')

/**
 * Resuelve los IDs de Inicio, Fin y Normal a partir del catálogo `listar_tipos`.
 * Realiza una búsqueda sin tildes y sin distinguir mayúsculas, priorizando el nombre exacto
 * ("Inicio", "Fin", "Normal"), con respaldo 6 / 7 / 1.
 * Nunca devuelve un tipo de Control (ni Inicio/Fin) como "normal".
 */
export function resolverTiposRuta(tipos: readonly TipoParada[] = []): TiposRutaResueltos {
  const normalizados = Array.isArray(tipos)
    ? tipos
        .filter((t): t is TipoParada => Boolean(t && typeof t.id_tipo === 'number' && typeof t.nombre === 'string'))
        .map(t => ({ id: t.id_tipo, norm: normalizarTexto(t.nombre) }))
    : []

  const inicio =
    normalizados.find(t => t.norm === 'inicio' || t.norm === 'start')?.id ??
    normalizados.find(
      t => t.norm === 'punto de inicio' || t.norm === 'punto inicio' || t.norm === 'punto inicial'
    )?.id ??
    normalizados.find(t => esTipoInicio(t.norm))?.id ??
    TIPO_PARADA_FALLBACK.inicio

  const sinInicio = normalizados.filter(t => t.id !== inicio)
  const fin =
    sinInicio.find(t => t.norm === 'fin' || t.norm === 'final' || t.norm === 'end')?.id ??
    sinInicio.find(
      t => t.norm === 'punto final' || t.norm === 'punto de fin' || t.norm === 'punto fin'
    )?.id ??
    sinInicio.find(t => esTipoFin(t.norm))?.id ??
    TIPO_PARADA_FALLBACK.fin

  const candidatosNormal = normalizados.filter(
    t =>
      t.id !== inicio &&
      t.id !== fin &&
      !esTipoControl(t.norm) &&
      !esTipoInicio(t.norm) &&
      !esTipoFin(t.norm)
  )

  const normal =
    candidatosNormal.find(t => t.norm === 'normal')?.id ??
    candidatosNormal.find(t => t.norm === 'punto normal' || t.norm === 'parada normal')?.id ??
    candidatosNormal.find(t => t.norm.includes('normal'))?.id ??
    candidatosNormal.find(
      t =>
        !esTipoEspecialConocido(t.norm) &&
        (t.norm === 'punto' ||
          t.norm.includes('paso') ||
          t.norm.includes('apoyo') ||
          t.norm.includes('intermedio'))
    )?.id ??
    TIPO_PARADA_FALLBACK.normal

  return { inicio, fin, normal }
}

const parseTimestampMs = (valor: string | number | null | undefined): number | null => {
  if (valor === null || valor === undefined) return null

  if (typeof valor === 'number') {
    if (!Number.isFinite(valor) || valor <= 0) return null
    return valor < 1e11 ? valor * 1000 : valor
  }

  const texto = String(valor).trim()
  if (!texto) return null

  if (/^-?\d+(\.\d+)?$/.test(texto)) {
    const num = Number(texto)
    if (!Number.isFinite(num) || num <= 0) return null
    return num < 1e11 ? num * 1000 : num
  }

  if (/^0000-00-00/.test(texto)) return null

  const dmyMatch = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(texto)
  if (dmyMatch) {
    const day = Number(dmyMatch[1])
    const month = Number(dmyMatch[2])
    const year = Number(dmyMatch[3])
    const hour = dmyMatch[4] ? Number(dmyMatch[4]) : 0
    const minute = dmyMatch[5] ? Number(dmyMatch[5]) : 0
    const second = dmyMatch[6] ? Number(dmyMatch[6]) : 0
    if (
      month < 1 || month > 12 ||
      day < 1 || day > 31 ||
      hour > 23 || minute > 59 || second > 59
    ) {
      return null
    }
    const date = new Date(year, month - 1, day, hour, minute, second)
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null
    }
    const ms = date.getTime()
    return Number.isNaN(ms) ? null : ms
  }

  const isoCandidate = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(texto)
    ? texto.replace(/\s+/, 'T')
    : texto

  const parsed = Date.parse(isoCandidate)
  if (!Number.isNaN(parsed)) return parsed

  return null
}

/**
 * Ordena de forma estable y ascendente un arreglo de posiciones GPS usando `time_fx`
 * como clave principal y `server_time` como respaldo (REQ-1).
 *
 * Decisión para posiciones sin fecha válida: se colocan al final preservando su orden
 * relativo original, garantizando que las posiciones con marca temporal válida queden
 * primero en estricto orden cronológico ascendente.
 */
export function ordenarPosiciones<T extends PosicionOrdenable>(posiciones: readonly T[]): T[] {
  if (!Array.isArray(posiciones) || posiciones.length <= 1) {
    return Array.isArray(posiciones) ? [...posiciones] : []
  }

  const decoradas = posiciones.map((item, idx) => ({
    item,
    idx,
    ts: parseTimestampMs(item?.time_fx) ?? parseTimestampMs(item?.server_time)
  }))

  decoradas.sort((a, b) => {
    if (a.ts === null && b.ts === null) return a.idx - b.idx
    if (a.ts === null) return 1
    if (b.ts === null) return -1
    if (a.ts !== b.ts) return a.ts - b.ts
    return a.idx - b.idx
  })

  return decoradas.map(d => d.item)
}

/**
 * Normaliza en O(n) los tipos de parada de una ruta sin mutar el arreglo original (REQ-2, REQ-6):
 * - n = 0 -> []
 * - n = 1 -> [{ ...paradas[0], tipo: inicio }]
 * - n >= 2 -> [0] = inicio, [n - 1] = fin; intermedios con tipo inicio/fin -> normal;
 *   el resto de paradas intermedias conserva su tipo.
 */
export function normalizarExtremos<T extends ParadaPayload>(
  paradas: readonly T[],
  tipos: readonly TipoParada[] = []
): T[] {
  if (!Array.isArray(paradas) || paradas.length === 0) return []

  const { inicio, fin, normal } = resolverTiposRuta(tipos)
  const lastIndex = paradas.length - 1

  if (lastIndex === 0) {
    return [{ ...paradas[0]!, tipo: inicio }]
  }

  return paradas.map((parada, index) => {
    if (index === 0) {
      return { ...parada, tipo: inicio }
    }
    if (index === lastIndex) {
      return { ...parada, tipo: fin }
    }
    if (parada.tipo === inicio || parada.tipo === fin) {
      return { ...parada, tipo: normal }
    }
    return { ...parada }
  })
}
