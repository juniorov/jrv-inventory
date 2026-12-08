<script setup>
import Pagination from '../components/Pagination.vue'
import { usePagination } from '../composables/usePagination'
import { Pencil, Trash2 } from 'lucide-vue-next'
import { ref, onMounted, onUnmounted } from 'vue'
import { useAuthStore } from '../stores/auth'
import { subscribeToCollection, createDocument, updateDocument, deleteDocument, formatCurrency } from '../utils/helpers'
import PageHeader from '../components/PageHeader.vue'
import Modal from '../components/Modal.vue'
import EmptyState from '../components/EmptyState.vue'
import DeleteConfirm from '../components/DeleteConfirm.vue'

const auth = useAuthStore()
const products = ref([])
const showModal = ref(false)
const editing = ref(null)
const showDelete = ref(false)
const deletingId = ref(null)
const saving = ref(false)
const loading = ref(true)

const form = ref({ name: '', price: 0 })

let unsubscribe

onMounted(() => {
  unsubscribe = subscribeToCollection(auth.companyId, 'products', (items) => {
    products.value = items
    loading.value = false
  })
})

onUnmounted(() => unsubscribe?.())

function resetForm() {
  form.value = { name: '', price: 0 }
  editing.value = null
}

function openCreate() {
  resetForm()
  showModal.value = true
}

function openEdit(product) {
  editing.value = product.id
  form.value = { name: product.name, price: product.price || 0 }
  showModal.value = true
}

async function save() {
  if (!form.value.name.trim() || !form.value.price) return
  saving.value = true
  try {
    if (editing.value) {
      await updateDocument(auth.companyId, 'products', editing.value, form.value)
    } else {
      await createDocument(auth.companyId, 'products', form.value)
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
  await deleteDocument(auth.companyId, 'products', deletingId.value)
  showDelete.value = false
  deletingId.value = null
}

// Paginación (regla del proyecto: 5 registros por página)
const { page, totalPages, items: pageItems } = usePagination(products)
</script>

<template>
  <div>
    <PageHeader
      title="Productos"
      description="Lo que vendes y a qué precio"
      :showButton="true"
      buttonText="Nuevo producto"
      buttonIcon="➕"
      @action="openCreate"
    />

    <div v-if="loading" class="space-y-3">
      <div v-for="i in 3" :key="i" class="h-20 animate-pulse rounded-xl bg-gray-100"></div>
    </div>

    <EmptyState
      v-else-if="!products.length"
      icon="package"
      title="Todavía no hay productos"
      description="Agrega lo que vendes con su precio para poder tomar pedidos."
      actionText="Nuevo producto"
      @action="openCreate"
    />

    <div v-else class="space-y-3">
      <div
        v-for="product in pageItems"
        :key="product.id"
        class="flex items-center justify-between card-row p-4"
      >
        <div class="min-w-0 flex-1">
          <h3 class="font-semibold text-gray-900">{{ product.name }}</h3>
          <p class="mt-1 text-sm text-emerald-600 font-medium">{{ formatCurrency(product.price) }}</p>
        </div>
        <div class="flex items-center gap-2 ml-3">
          <button @click="openEdit(product)" class="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600" aria-label="Editar">
            <Pencil class="h-4 w-4" />
          </button>
          <button @click="confirmDelete(product.id)" class="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="Eliminar">
            <Trash2 class="h-4 w-4" />
          </button>
        </div>
      </div>
      <Pagination v-model:page="page" :total-pages="totalPages" />
    </div>

    <Modal :open="showModal" :title="editing ? 'Editar producto' : 'Nuevo producto'" @close="showModal = false">
      <form @submit.prevent="save" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700">Nombre *</label>
          <input v-model="form.name" type="text" required placeholder="Nombre del producto"
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700">Precio *</label>
          <div class="relative mt-1">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">₡</span>
            <input v-model="form.price" type="number" step="0.01" min="0" required placeholder="0.00"
              class="block w-full rounded-xl border border-gray-300 px-4 py-3 pl-8 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
          </div>
        </div>
        <div class="flex gap-3 pt-2">
          <button type="button" @click="showModal = false"
            class="flex-1 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancelar
          </button>
          <button type="submit" :disabled="saving || !form.name.trim() || !form.price"
            class="flex-1 rounded-xl bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50">
            {{ saving ? 'Guardando...' : 'Guardar' }}
          </button>
        </div>
      </form>
    </Modal>

    <DeleteConfirm
      :open="showDelete"
      title="¿Eliminar producto?"
      message="Este producto será eliminado permanentemente."
      @close="showDelete = false"
      @confirm="remove"
    />
  </div>
</template>
