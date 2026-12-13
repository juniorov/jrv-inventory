<script setup>
import { ref, computed } from 'vue'
import { useAuthStore } from '../stores/auth'
import { exportCompany, downloadJson, previewRestore, restoreMissing } from '../utils/backup'
import { validateBackup } from '../utils/backupFormat'

const auth = useAuthStore()
const LABELS = {
  clients: 'Clientes',
  products: 'Productos',
  orderLists: 'Listas de pedidos',
  orders: 'Pedidos',
  batches: 'Lotes',
  payments: 'Historial de pagos',
  deliveryGroups: 'Grupos de entrega',
  members: 'Socios',
}

// ---- Descargar ----
const lastKey = `jrv:lastBackupAt:${auth.companyId}`
const lastBackupAt = ref(localStorage.getItem(lastKey))
const exporting = ref(false)
const exportError = ref('')

const daysSinceBackup = computed(() => {
  if (!lastBackupAt.value) return null
  return Math.floor((Date.now() - new Date(lastBackupAt.value).getTime()) / 86400000)
})

async function download() {
  exporting.value = true
  exportError.value = ''
  try {
    const backup = await exportCompany(auth.companyId)
    downloadJson(backup, `respaldo-inventario-${backup.exportedAt.slice(0, 10)}.json`)
    localStorage.setItem(lastKey, backup.exportedAt)
    lastBackupAt.value = backup.exportedAt
  } catch (e) {
    exportError.value = 'No se pudo generar el respaldo. Revisa tu conexión e intenta de nuevo.'
  } finally {
    exporting.value = false
  }
}

// ---- Importar ----
const fileInput = ref(null)
const backup = ref(null)
const importError = ref('')
const preview = ref(null)
const checking = ref(false)
const restoring = ref(false)
const restoredCount = ref(null)

const missingTotal = computed(() => (preview.value || []).reduce((s, r) => s + r.missing.length, 0))

function resetImport() {
  backup.value = null
  preview.value = null
  importError.value = ''
  restoredCount.value = null
  if (fileInput.value) fileInput.value.value = ''
}

async function onFile(e) {
  const file = e.target.files?.[0]
  resetImport()
  if (!file) return
  checking.value = true
  try {
    let data
    try {
      data = JSON.parse(await file.text())
    } catch {
      importError.value = 'El archivo no es un respaldo válido.'
      return
    }
    const err = validateBackup(data)
    if (err) { importError.value = err; return }
    if (data.companyId !== auth.companyId) {
      importError.value = 'Este respaldo es de otra empresa y no se puede importar aquí.'
      return
    }
    backup.value = data
    preview.value = await previewRestore(auth.companyId, data)
  } catch {
    importError.value = 'No se pudo revisar el respaldo. Revisa tu conexión e intenta de nuevo.'
  } finally {
    checking.value = false
  }
}

async function restore() {
  restoring.value = true
  importError.value = ''
  try {
    restoredCount.value = await restoreMissing(auth.companyId, preview.value)
    preview.value = await previewRestore(auth.companyId, backup.value)
  } catch {
    importError.value = 'La restauración falló a medias. Puedes volver a intentarlo: solo agrega lo que todavía falte.'
  } finally {
    restoring.value = false
  }
}

function fmtDate(iso) {
  return new Date(iso).toLocaleString('es-CR', { dateStyle: 'medium', timeStyle: 'short' })
}
</script>

<template>
  <div class="card-panel p-6">
    <h2 class="mb-1 text-lg font-semibold text-gray-900">Respaldo de datos</h2>
    <p class="mb-4 text-sm text-gray-500">
      Descarga un archivo con todos los datos de la empresa. Guárdalo fuera del teléfono (Drive, correo, computadora).
    </p>

    <div class="space-y-2">
      <button @click="download" :disabled="exporting"
        class="rounded-xl bg-ink px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50">
        {{ exporting ? 'Generando...' : 'Descargar respaldo' }}
      </button>
      <p v-if="exportError" class="text-sm text-red-600">{{ exportError }}</p>
      <p v-else-if="daysSinceBackup === null" class="text-sm text-amber-700">
        Todavía no has descargado un respaldo desde este dispositivo.
      </p>
      <p v-else :class="['text-sm', daysSinceBackup >= 7 ? 'text-amber-700' : 'text-gray-500']">
        Último respaldo descargado aquí: {{ fmtDate(lastBackupAt) }}
        <template v-if="daysSinceBackup >= 7">· hace {{ daysSinceBackup }} días, conviene hacer uno nuevo</template>
      </p>
    </div>

    <div class="mt-6 border-t border-gray-100 pt-5">
      <h3 class="mb-1 text-sm font-semibold text-gray-900">Importar respaldo</h3>
      <p class="mb-3 text-sm text-gray-500">
        Recupera registros borrados desde un archivo de respaldo. Solo agrega lo que falta: no cambia ni borra nada de lo que ya existe.
      </p>
      <input ref="fileInput" type="file" accept="application/json,.json" @change="onFile"
        class="block w-full text-sm text-gray-600 file:mr-3 file:rounded-xl file:border-0 file:bg-gray-100 file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-gray-700 hover:file:bg-gray-200" />

      <p v-if="checking" class="mt-3 text-sm text-gray-500">Revisando respaldo...</p>
      <p v-if="importError" class="mt-3 text-sm text-red-600">{{ importError }}</p>

      <div v-if="preview" class="mt-4 space-y-3">
        <p class="text-sm text-gray-600">Respaldo del {{ fmtDate(backup.exportedAt) }}</p>
        <table class="w-full text-sm">
          <thead>
            <tr class="border-b text-left text-xs text-gray-500">
              <th class="pb-2 font-medium">Datos</th>
              <th class="pb-2 text-right font-medium">En respaldo</th>
              <th class="pb-2 text-right font-medium">Hoy</th>
              <th class="pb-2 text-right font-medium">Faltan</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in preview" :key="r.name" class="border-b last:border-0">
              <td class="py-1.5 text-gray-700">{{ LABELS[r.name] }}</td>
              <td class="py-1.5 text-right text-gray-600">{{ r.inBackup }}</td>
              <td class="py-1.5 text-right text-gray-600">{{ r.current }}</td>
              <td :class="['py-1.5 text-right font-medium', r.missing.length ? 'text-amber-700' : 'text-gray-400']">{{ r.missing.length }}</td>
            </tr>
          </tbody>
        </table>

        <p v-if="restoredCount !== null" class="text-sm font-medium text-green-700">
          Se restauraron {{ restoredCount }} registro{{ restoredCount !== 1 ? 's' : '' }}.
        </p>
        <p v-if="!missingTotal" class="text-sm font-medium text-green-700">No falta nada: todo lo del respaldo ya está en la app ✓</p>
        <div v-else class="flex gap-3">
          <button @click="resetImport" type="button"
            class="flex-1 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancelar
          </button>
          <button @click="restore" :disabled="restoring"
            class="flex-1 rounded-xl bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50">
            {{ restoring ? 'Restaurando...' : `Restaurar ${missingTotal} registro${missingTotal !== 1 ? 's' : ''}` }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
