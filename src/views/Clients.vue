<script setup>
import Pagination from '../components/Pagination.vue'
import { usePagination } from '../composables/usePagination'
import { MapPin, Pencil, Phone, Trash2 } from 'lucide-vue-next'
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useAuthStore } from '../stores/auth'
import { subscribeToCollection, createDocument, updateDocument, deleteDocument } from '../utils/helpers'
import PageHeader from '../components/PageHeader.vue'
import Modal from '../components/Modal.vue'
import EmptyState from '../components/EmptyState.vue'
import DeleteConfirm from '../components/DeleteConfirm.vue'

const auth = useAuthStore()
const clients = ref([])
const showModal = ref(false)
const editing = ref(null)
const showDelete = ref(false)
const deletingId = ref(null)
const saving = ref(false)
const loading = ref(true)
const searchQuery = ref('')

const form = ref({ name: '', phone: '', address: '', googleMapsUrl: '' })

let unsubscribe

onMounted(() => {
  unsubscribe = subscribeToCollection(auth.companyId, 'clients', (items) => {
    clients.value = items.sort((a, b) => a.name.localeCompare(b.name))
    loading.value = false
  })
})

onUnmounted(() => unsubscribe?.())

function normalizeText(value = '') {
  return value
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

const filteredClients = computed(() => {
  const query = normalizeText(searchQuery.value)
  if (!query) return clients.value
  return clients.value.filter((client) => normalizeText(client.name).includes(query))
})

function resetForm() {
  form.value = { name: '', phone: '', address: '', googleMapsUrl: '' }
  editing.value = null
}

function openCreate() {
  resetForm()
  showModal.value = true
}

function openEdit(client) {
  editing.value = client.id
  form.value = { name: client.name, phone: client.phone || '', address: client.address || '', googleMapsUrl: client.googleMapsUrl || '' }
  showModal.value = true
}

async function save() {
  if (!form.value.name.trim()) return
  saving.value = true
  try {
    if (editing.value) {
      await updateDocument(auth.companyId, 'clients', editing.value, form.value)
    } else {
      await createDocument(auth.companyId, 'clients', form.value)
    }
    showModal.value = false
    resetForm()
  } finally {
    saving.value = false
  }
}

function confirmDelete(id) {
  deletingId.value = id
  showDelete.value = true
}

async function remove() {
  await deleteDocument(auth.companyId, 'clients', deletingId.value)
  showDelete.value = false
  deletingId.value = null
}

// Paginación (regla del proyecto: 5 registros por página)
const { page, totalPages, items: pageItems } = usePagination(filteredClients, { resetOn: [searchQuery] })
</script>

<template>
  <div>
    <PageHeader
      title="Clientes"
      description="Contactos y ubicaciones para pedidos y entregas"
      :showButton="true"
      buttonText="Nuevo cliente"
      buttonIcon="➕"
      @action="openCreate"
    />

    <div v-if="!loading && clients.length" class="mb-4">
      <input
        v-model="searchQuery"
        type="text"
        placeholder="Buscar cliente por nombre..."
        class="block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm placeholder-gray-400 focus:border-ink focus:ring-2 focus:ring-brand/60"
      />
    </div>

    <div v-if="loading" class="space-y-3">
      <div v-for="i in 3" :key="i" class="h-20 animate-pulse rounded-xl bg-gray-100"></div>
    </div>

    <EmptyState
      v-else-if="!clients.length"
      icon="users"
      title="Todavía no hay clientes"
      description="Agrega el primero con su teléfono y ubicación para usarlo en pedidos y entregas."
      actionText="Nuevo cliente"
      @action="openCreate"
    />

    <div v-else class="space-y-3">
      <div
        v-if="!filteredClients.length"
        class="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-gray-500"
      >
        No se encontraron clientes con ese nombre.
      </div>
      <div
        v-for="client in pageItems"
        :key="client.id"
        class="flex items-center justify-between card-row p-4"
      >
        <div class="min-w-0 flex-1">
          <h3 class="font-semibold text-gray-900">{{ client.name }}</h3>
          <div class="mt-1 flex flex-wrap gap-3 text-sm text-gray-500">
            <span v-if="client.phone" class="inline-flex items-center gap-1"><Phone class="h-3.5 w-3.5" />{{ client.phone }}</span>
            <a
              v-if="client.googleMapsUrl"
              :href="client.googleMapsUrl"
              target="_blank"
              rel="noopener"
              class="inline-flex items-center gap-1 text-emerald-600 hover:underline"
            >
              <MapPin class="h-3.5 w-3.5" />Ver ubicación
            </a>
          </div>
          <p v-if="client.address" class="mt-1 whitespace-pre-line text-sm text-gray-500">{{ client.address }}</p>
        </div>
        <div class="flex items-center gap-2 ml-3">
          <button @click="openEdit(client)" class="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600" aria-label="Editar">
            <Pencil class="h-4 w-4" />
          </button>
          <button @click="confirmDelete(client.id)" class="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="Eliminar">
            <Trash2 class="h-4 w-4" />
          </button>
        </div>
      </div>
      <Pagination v-model:page="page" :total-pages="totalPages" />
    </div>

    <Modal :open="showModal" :title="editing ? 'Editar cliente' : 'Nuevo cliente'" @close="showModal = false">
      <form @submit.prevent="save" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700">Nombre *</label>
          <input v-model="form.name" type="text" required placeholder="Nombre del cliente"
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700">Teléfono</label>
          <input v-model="form.phone" type="tel" placeholder="+52 555 123 4567"
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700">Dirección</label>
          <textarea v-model="form.address" rows="3" placeholder="Ej: Casa verde de dos pisos, portón negro, 100 m norte de la pulpería"
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60"></textarea>
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700">URL Google Maps</label>
          <input v-model="form.googleMapsUrl" type="url" placeholder="https://maps.app.goo.gl/..."
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
        </div>
        <div class="flex gap-3 pt-2">
          <button type="button" @click="showModal = false"
            class="flex-1 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancelar
          </button>
          <button type="submit" :disabled="saving || !form.name.trim()"
            class="flex-1 rounded-xl bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50">
            {{ saving ? 'Guardando...' : 'Guardar' }}
          </button>
        </div>
      </form>
    </Modal>

    <DeleteConfirm
      :open="showDelete"
      title="¿Eliminar cliente?"
      message="Este cliente será eliminado permanentemente."
      @close="showDelete = false"
      @confirm="remove"
    />
  </div>
</template>
