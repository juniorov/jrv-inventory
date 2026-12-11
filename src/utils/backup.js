import { collection, doc, getDoc, getDocs, writeBatch, Timestamp } from 'firebase/firestore'
import { db } from '../firebase/index'
import { BACKUP_COLLECTIONS, buildBackup, decodeValue } from './backupFormat'

// Lee la empresa y todas sus subcolecciones y arma el respaldo
export async function exportCompany(companyId) {
  const companySnap = await getDoc(doc(db, 'companies', companyId))
  const collections = {}
  for (const name of BACKUP_COLLECTIONS) {
    const snap = await getDocs(collection(db, `companies/${companyId}/${name}`))
    collections[name] = snap.docs.map(d => ({ id: d.id, data: d.data() }))
  }
  return buildBackup({ companyId, company: companySnap.exists() ? companySnap.data() : null, collections })
}

export function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

// Compara el respaldo con lo que hay hoy: qué registros faltan en cada colección
export async function previewRestore(companyId, backup) {
  const rows = []
  for (const name of BACKUP_COLLECTIONS) {
    const docs = backup.collections[name] || []
    const snap = await getDocs(collection(db, `companies/${companyId}/${name}`))
    const existing = new Set(snap.docs.map(d => d.id))
    const missing = docs.filter(d => !existing.has(d.id))
    rows.push({ name, inBackup: docs.length, current: existing.size, missing })
  }
  return rows
}

// Solo crea los registros que faltan, con su mismo id (así pedidos, listas y
// lotes vuelven a quedar enlazados). Nunca sobrescribe ni borra nada.
export async function restoreMissing(companyId, preview) {
  const writes = preview.flatMap(row => row.missing.map(d => ({ name: row.name, d })))
  for (let i = 0; i < writes.length; i += 450) {
    const batch = writeBatch(db)
    writes.slice(i, i + 450).forEach(({ name, d }) => {
      const { id, ...data } = d
      batch.set(doc(db, `companies/${companyId}/${name}`, id), decodeValue(data, date => Timestamp.fromDate(date)))
    })
    await batch.commit()
  }
  return writes.length
}
