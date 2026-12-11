// Formato del archivo de respaldo (Configuración → Respaldo de datos).
// Sin dependencias de Firebase: lo usan tanto la descarga como la importación.

export const BACKUP_FORMAT = 'antojitos-caseros-backup'
export const BACKUP_VERSION = 1

// Subcolecciones de companies/{companyId} que se respaldan
export const BACKUP_COLLECTIONS = [
  'clients',
  'products',
  'orderLists',
  'orders',
  'batches',
  'payments',
  'deliveryGroups',
  'members',
]

// Timestamp de Firestore → { __type: 'timestamp', value: ISO }
function isTimestamp(v) {
  return v && typeof v === 'object' && typeof v.toDate === 'function' && 'seconds' in v && 'nanoseconds' in v
}

export function encodeValue(v) {
  if (isTimestamp(v)) return { __type: 'timestamp', value: v.toDate().toISOString() }
  if (Array.isArray(v)) return v.map(encodeValue)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encodeValue(x)]))
  return v
}

// makeTimestamp: (Date) => Timestamp de Firestore
export function decodeValue(v, makeTimestamp) {
  if (v && typeof v === 'object' && v.__type === 'timestamp') return makeTimestamp(new Date(v.value))
  if (Array.isArray(v)) return v.map(x => decodeValue(x, makeTimestamp))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decodeValue(x, makeTimestamp)]))
  return v
}

// docs: [{ id, data }] por colección
export function buildBackup({ companyId, company, collections }) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    companyId,
    company: company ? encodeValue(company) : null,
    collections: Object.fromEntries(
      BACKUP_COLLECTIONS.map(name => [
        name,
        (collections[name] || [])
          .map(d => ({ id: d.id, ...encodeValue(d.data) }))
          .sort((a, b) => a.id.localeCompare(b.id)), // orden estable entre respaldos
      ])
    ),
  }
}

// Devuelve un mensaje de error en español, o null si el respaldo es válido
export function validateBackup(backup) {
  if (!backup || typeof backup !== 'object') return 'El archivo no es un respaldo válido.'
  if (backup.format !== BACKUP_FORMAT) return 'El archivo no es un respaldo de esta app.'
  if (backup.version > BACKUP_VERSION) return 'El respaldo es de una versión más nueva de la app.'
  if (!backup.companyId || !backup.collections || typeof backup.collections !== 'object') return 'El respaldo está incompleto.'
  for (const name of Object.keys(backup.collections)) {
    if (!BACKUP_COLLECTIONS.includes(name)) return `El respaldo trae una colección desconocida: ${name}.`
    if (!Array.isArray(backup.collections[name]) || backup.collections[name].some(d => !d?.id)) {
      return `La colección ${name} del respaldo está dañada.`
    }
  }
  return null
}
