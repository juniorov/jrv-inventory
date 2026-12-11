<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { doc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase/index'
import OrphanOrders from '../components/OrphanOrders.vue'
import BackupPanel from '../components/BackupPanel.vue'

const auth = useAuthStore()
const router = useRouter()
const saving = ref(false)
const message = ref('')

const form = ref({
  name: auth.company?.name || '',
})

async function save() {
  if (!form.value.name.trim()) return
  saving.value = true
  message.value = ''
  try {
    await updateDoc(doc(db, 'companies', auth.companyId), { name: form.value.name.trim() })
    auth.company.name = form.value.name.trim()
    message.value = 'Guardado correctamente'
  } catch (e) {
    message.value = 'Error al guardar'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <h1 class="mb-6 font-display text-2xl font-extrabold text-gray-900">Configuración</h1>

    <div class="space-y-6">
      <div class="card-panel p-6">
        <h2 class="mb-4 text-lg font-semibold text-gray-900">Empresa</h2>
        <form @submit.prevent="save" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700">Nombre de la empresa</label>
            <input v-model="form.name" type="text" required
              class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
          </div>
          <button type="submit" :disabled="saving"
            class="rounded-xl bg-ink px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50">
            {{ saving ? 'Guardando...' : 'Guardar cambios' }}
          </button>
          <p v-if="message" class="text-sm font-medium text-emerald-600">{{ message }}</p>
        </form>
      </div>

      <div class="card-panel p-6">
        <h2 class="mb-4 text-lg font-semibold text-gray-900">Equipo</h2>
        <p class="mb-4 text-sm text-gray-500">Gestiona los miembros de tu empresa y genera invitaciones.</p>
        <div class="flex flex-wrap gap-3">
          <button @click="router.push('/members')"
            class="rounded-xl bg-ink px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-gray-800">
            Gestionar socios
          </button>
          <button @click="router.push('/invitations')"
            class="rounded-xl border border-ink px-5 py-2.5 text-sm font-medium text-ink hover:bg-brand-soft">
            Invitaciones
          </button>
        </div>
      </div>

      <BackupPanel />

      <OrphanOrders />
    </div>
  </div>
</template>
