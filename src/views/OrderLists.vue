<script setup>
import { Archive, ArchiveRestore, Factory, Pencil, RotateCcw, Trash2 } from 'lucide-vue-next'
import Pagination from '../components/Pagination.vue'
import { usePagination } from '../composables/usePagination'
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { subscribeToCollection, createDocument, updateDocument, timestampToDate } from '../utils/helpers'
import PageHeader from '../components/PageHeader.vue'
import Modal from '../components/Modal.vue'
import EmptyState from '../components/EmptyState.vue'
import DeleteConfirm from '../components/DeleteConfirm.vue'

const auth = useAuthStore()
const router = useRouter()
// Borrado lógico: las listas eliminadas tienen deleted: true y se pueden restaurar
const allLists = ref([])
const lists = computed(() => allLists.value.filter(l => !l.deleted))
const deletedLists = computed(() => allLists.value.filter(l => l.deleted))
const orders = ref([])
const batches = ref([])
const batchesLoaded = ref(false)
const showModal = ref(false)
const editing = ref(null)
const showDelete = ref(false)
const deletingId = ref(null)
const saving = ref(false)
const loading = ref(true)

const form = ref({ date: new Date().toISOString().split('T')[0], notes: '', goal: '', produced: '' })

// Listas sin lote: todavía no tienen gastos registrados en el Dashboard.
const listsWithBatch = computed(() => new Set(batches.value.map(b => b.orderListId).filter(Boolean)))
function hasBatch(listId) {
  return !batchesLoaded.value || listsWithBatch.value.has(listId)
}
const listsWithoutBatch = computed(() => lists.value.filter(l => !hasBatch(l.id)))
const filter = ref('all')
const listsWithPending = computed(() => lists.value.filter(l => listHasPending(l.id)))
const filteredLists = computed(() => {
  if (filter.value === 'nobatch') return listsWithoutBatch.value
  if (filter.value === 'pending') return listsWithPending.value
  if (filter.value === 'deleted') return deletedLists.value
  return lists.value
})
const filterOptions = computed(() => [
  { key: 'all', label: 'Todas', count: lists.value.length },
  { key: 'pending', label: 'Pendientes de pago', count: listsWithPending.value.length },
  { key: 'nobatch', label: 'Sin lote', count: listsWithoutBatch.value.length },
  { key: 'deleted', label: 'Eliminadas', count: deletedLists.value.length },
].filter(opt => opt.key === 'all' || opt.count > 0 || filter.value === opt.key))

// Paginación (regla del proyecto: 5 registros por página)
const { page, totalPages, items: paginatedLists } = usePagination(filteredLists, { resetOn: [filter] })

let unsubLists, unsubOrders, unsubBatches

onMounted(() => {
  unsubLists = subscribeToCollection(auth.companyId, 'orderLists', (items) => {
    allLists.value = items
    loading.value = false
  })
  unsubOrders = subscribeToCollection(auth.companyId, 'orders', (items) => {
    orders.value = items
  })
  unsubBatches = subscribeToCollection(auth.companyId, 'batches', (items) => {
    batches.value = items
    batchesLoaded.value = true
  })
})

onUnmounted(() => {
  unsubLists?.()
  unsubOrders?.()
  unsubBatches?.()
})

function listHasPending(listId) {
  const listOrders = orders.value.filter(o => o.orderListId === listId)
  return listOrders.some(o => {
    const paid = (o.payments || []).reduce((s, p) => s + (p.amount || 0), 0)
    return paid < (o.total || 0)
  })
}

function pendingCount(listId) {
  return orders.value.filter(o => {
    if (o.orderListId !== listId) return false
    const paid = (o.payments || []).reduce((s, p) => s + (p.amount || 0), 0)
    return paid < (o.total || 0)
  }).length
}

function totalUnits(listId) {
  return orders.value
    .filter(o => o.orderListId === listId)
    .reduce((s, o) => s + (o.quantity || 0), 0)
}

function resetForm() {
  form.value = { date: new Date().toISOString().split('T')[0], notes: '', goal: '', produced: '' }
  editing.value = null
}

function openCreate() {
  resetForm()
  showModal.value = true
}

function openEdit(list) {
  editing.value = list.id
  form.value = { date: list.date || new Date().toISOString().split('T')[0], notes: list.notes || '', goal: list.goal ?? '', produced: list.produced ?? '' }
  showModal.value = true
}

async function save() {
  if (!form.value.date) return
  saving.value = true
  try {
    const data = {
      date: form.value.date,
      notes: form.value.notes,
      goal: form.value.goal ? Number(form.value.goal) : null,
      produced: form.value.produced === '' || form.value.produced == null ? null : Number(form.value.produced),
    }
    if (editing.value) {
      await updateDocument(auth.companyId, 'orderLists', editing.value, data)
    } else {
      await createDocument(auth.companyId, 'orderLists', data)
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

const deleting = ref(false)
const deleteMessage = computed(() => {
  const n = orders.value.filter(o => o.orderListId === deletingId.value).length
  const what = n ? `La lista y sus ${n} pedido${n !== 1 ? 's' : ''}` : 'La lista'
  return `${what} dejarán de verse en la app y en el Dashboard. No se borra nada: puedes restaurarla desde el filtro "Eliminadas".`
})

async function remove() {
  deleting.value = true
  try {
    // Borrado lógico: la lista y sus pedidos se conservan y se pueden restaurar
    await updateDocument(auth.companyId, 'orderLists', deletingId.value, { deleted: true, deletedAt: new Date().toISOString() })
    showDelete.value = false
    deletingId.value = null
  } finally {
    deleting.value = false
  }
}

async function restore(list) {
  await updateDocument(auth.companyId, 'orderLists', list.id, { deleted: false, deletedAt: null })
}

async function toggleArchive(list) {
  await updateDocument(auth.companyId, 'orderLists', list.id, { archived: !list.archived })
}
</script>

<template>
  <div>
    <PageHeader
      title="Listas de pedidos"
      description="Agrupa pedidos por fecha"
      :showButton="true"
      buttonText="Nueva lista"
      buttonIcon="➕"
      @action="openCreate"
    />

    <div v-if="loading" class="space-y-3">
      <div v-for="i in 3" :key="i" class="h-20 animate-pulse rounded-xl bg-gray-100"></div>
    </div>

    <EmptyState
      v-else-if="!allLists.length"
      icon="clipboard"
      title="Todavía no hay listas"
      description="Crea una lista por fecha de entrega y agrega ahí los pedidos de cada cliente."
      actionText="Nueva lista"
      @action="openCreate"
    />

    <div v-else class="space-y-3">
      <div v-if="filterOptions.length > 1" class="flex flex-wrap items-center gap-2">
        <button
          v-for="opt in filterOptions"
          :key="opt.key"
          @click="filter = opt.key"
          :class="[
            'rounded-full border px-3 py-1 text-sm font-medium transition-colors',
            filter === opt.key ? 'border-ink bg-ink text-white' : 'border-gray-300 bg-white text-gray-600 hover:border-gray-400'
          ]"
        >
          {{ opt.label }} ({{ opt.count }})
        </button>
        <p v-if="filter === 'deleted'" class="w-full text-sm text-gray-500">
          Estas listas no se ven en el resto de la app ni cuentan en el Dashboard. Restaura una para que vuelva con todos sus pedidos.
        </p>
        <p v-if="filter === 'nobatch'" class="w-full text-sm text-gray-500">
          Estas listas todavía no tienen gastos registrados: su ganancia en el Dashboard no descuenta costos hasta que tengan un lote.
        </p>
      </div>
      <div
        v-for="list in paginatedLists"
        :key="list.id"
        :class="[
          'flex flex-col gap-3 card-row p-4 sm:flex-row sm:items-center sm:justify-between',
          list.archived || list.deleted ? 'opacity-60' : ''
        ]"
      >
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="font-semibold text-gray-900">{{ list.date || 'Sin fecha' }}</h3>
            <span
              v-if="list.archived"
              class="inline-block shrink-0 rounded-full bg-gray-200 px-2 py-0.5 text-xs font-medium text-gray-600"
            >
              Archivada
            </span>
            <span
              v-if="list.deleted"
              class="inline-block shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700"
            >
              Eliminada
            </span>
            <router-link
              v-if="!hasBatch(list.id)"
              :to="{ path: '/batches', query: { orderListId: list.id } }"
              class="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700 hover:bg-amber-200"
              title="Crear un lote para esta lista"
            >
              <Factory class="h-3 w-3" />
              Sin lote · crear
            </router-link>
            <span
              v-if="listHasPending(list.id)"
              class="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700"
            >
              <span class="h-1.5 w-1.5 rounded-full bg-red-500"></span>
              {{ pendingCount(list.id) }} pendiente{{ pendingCount(list.id) !== 1 ? 's' : '' }}
            </span>
            <span
              v-else
              class="inline-block shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700"
            >
              Pagado
            </span>
          </div>
          <p v-if="list.notes" class="mt-1 text-sm text-gray-500 truncate">{{ list.notes }}</p>
          <p class="mt-1 text-xs text-gray-500">
            {{ totalUnits(list.id) }}<span v-if="list.goal">/{{ list.goal }}</span> uds
            <template v-if="list.goal">
              <span v-if="totalUnits(list.id) < list.goal" class="text-amber-600">
                · Faltan {{ list.goal - totalUnits(list.id) }} uds
              </span>
              <span v-else class="text-emerald-600">· Meta alcanzada</span>
            </template>
          </p>
          <p v-if="list.produced != null" class="mt-1 text-xs text-gray-500">
            Producidas: {{ list.produced }} uds
            <span v-if="list.produced > totalUnits(list.id)" class="text-sky-600">· Sobraron {{ list.produced - totalUnits(list.id) }}</span>
            <span v-else-if="list.produced < totalUnits(list.id)" class="text-red-600">· Faltaron {{ totalUnits(list.id) - list.produced }}</span>
          </p>
          <p class="mt-1 text-xs text-gray-400">
            {{ list.createdAt ? timestampToDate(list.createdAt) : '' }}
          </p>
        </div>
        <div class="flex items-center gap-2 sm:ml-3">
          <button @click="router.push(`/order-lists/${list.id}`)" class="flex-1 rounded-lg bg-emerald-50 px-3 py-1.5 text-sm font-medium whitespace-nowrap text-emerald-700 hover:bg-emerald-100 sm:flex-none">
            Ver pedidos
          </button>
          <button v-if="list.deleted" @click="restore(list)"
            class="inline-flex shrink-0 items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
            <RotateCcw class="h-4 w-4" /> Restaurar
          </button>
          <template v-else>
          <button @click="openEdit(list)" class="shrink-0 rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600" aria-label="Editar">
            <Pencil class="h-4 w-4" />
          </button>
          <button
            @click="toggleArchive(list)"
            :title="list.archived ? 'Desarchivar' : 'Archivar'"
            class="shrink-0 rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <ArchiveRestore v-if="list.archived" class="h-4 w-4" />
            <Archive v-else class="h-4 w-4" />
          </button>
          <button @click="confirmDelete(list.id)" class="shrink-0 rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="Eliminar">
            <Trash2 class="h-4 w-4" />
          </button>
          </template>
        </div>
      </div>

      <Pagination v-model:page="page" :total-pages="totalPages" />
    </div>

    <Modal :open="showModal" :title="editing ? 'Editar lista' : 'Nueva lista de pedidos'" @close="showModal = false">
      <form @submit.prevent="save" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700">Fecha *</label>
          <input v-model="form.date" type="date" required
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700">Notas</label>
          <textarea v-model="form.notes" rows="2" placeholder="Notas opcionales"
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60"></textarea>
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700">Meta de ventas (unidades, opcional)</label>
          <input v-model.number="form.goal" type="number" step="1" min="0" placeholder="Ej: 100"
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700">Total producido (unidades, opcional)</label>
          <input v-model.number="form.produced" type="number" step="1" min="0" placeholder="Ej: 82"
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
          <p class="mt-1 text-xs text-gray-500">Lo que realmente salió de la producción, para el historial.</p>
        </div>
        <div class="flex gap-3 pt-2">
          <button type="button" @click="showModal = false"
            class="flex-1 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancelar
          </button>
          <button type="submit" :disabled="saving || !form.date"
            class="flex-1 rounded-xl bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50">
            {{ saving ? 'Guardando...' : 'Guardar' }}
          </button>
        </div>
      </form>
    </Modal>

    <DeleteConfirm
      :open="showDelete"
      title="¿Eliminar lista?"
      :message="deleteMessage"
      :loading="deleting"
      @close="showDelete = false"
      @confirm="remove"
    />
  </div>
</template>
