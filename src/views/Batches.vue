<script setup>
import Pagination from '../components/Pagination.vue'
import { usePagination } from '../composables/usePagination'
import { Link2, Pencil, Trash2, Unlink } from 'lucide-vue-next'
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import {
  subscribeToCollection, createDocument, updateDocument, deleteDocument, formatCurrency,
  timestampToDate
} from '../utils/helpers'
import PageHeader from '../components/PageHeader.vue'
import Modal from '../components/Modal.vue'
import EmptyState from '../components/EmptyState.vue'
import DeleteConfirm from '../components/DeleteConfirm.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const batches = ref([])
const orderLists = ref([])
const orders = ref([])
const showModal = ref(false)
const showDelete = ref(false)
const deletingId = ref(null)
const editingBatch = ref(null)
const saving = ref(false)
const loading = ref(true)
const form = ref({ date: new Date().toISOString().split('T')[0], orderListId: '', spends: [{ concept: '', amount: 0 }], notes: '' })

// Asociación lote ↔ lista: un lote sin lista suma gasto pero no ingreso en el Dashboard.
const orderListMap = computed(() => Object.fromEntries(orderLists.value.map(l => [l.id, l])))
const linkedListIds = computed(() => new Set(batches.value.map(b => b.orderListId).filter(Boolean)))
function linkStatus(batch) {
  if (!batch.orderListId) return 'none'
  // Mientras cargan las listas no se marca como eliminada
  if (orderLists.value.length && !orderListMap.value[batch.orderListId]) return 'missing'
  return 'ok'
}
const unlinkedBatches = computed(() => batches.value.filter(b => linkStatus(b) !== 'ok'))
const filter = ref('all')
const visibleBatches = computed(() => filter.value === 'unlinked' ? unlinkedBatches.value : batches.value)
const sortedOrderLists = computed(() =>
  [...orderLists.value]
    // Las eliminadas no se ofrecen, salvo la que ya tiene el lote que se está editando
    .filter(l => !l.deleted || l.id === form.value.orderListId)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
)

const totalCost = computed(() => form.value.spends.reduce((sum, s) => sum + (Number(s.amount) || 0), 0))

let unsubBatches, unsubOrderLists, unsubOrders

onMounted(() => {
  unsubBatches = subscribeToCollection(auth.companyId, 'batches', (items) => {
    batches.value = items.sort((a, b) => b.date.localeCompare(a.date))
    loading.value = false
  }, 'date', 'desc')
  unsubOrderLists = subscribeToCollection(auth.companyId, 'orderLists', (items) => {
    orderLists.value = items
  })
  // Atajo desde Listas de pedidos: /batches?orderListId=xxx abre "Nuevo lote" con la lista elegida
  if (route.query.orderListId) {
    openCreate()
    form.value.orderListId = String(route.query.orderListId)
    router.replace({ query: {} })
  }
  unsubOrders = subscribeToCollection(auth.companyId, 'orders', (items) => {
    orders.value = items
  })
})

onUnmounted(() => {
  unsubBatches?.()
  unsubOrderLists?.()
  unsubOrders?.()
})

function getOrderListIncome(orderListId) {
  if (!orderListId) return 0
  return orders.value
    .filter(o => o.orderListId === orderListId)
    .reduce((sum, o) => sum + (o.total || 0), 0)
}

function getOrderListDate(id) {
  return orderLists.value.find(o => o.id === id)?.date || 'N/A'
}

function resetForm() {
  form.value = { date: new Date().toISOString().split('T')[0], orderListId: '', spends: [{ concept: '', amount: 0 }], notes: '' }
  editingBatch.value = null
}

function addSpendItem() {
  form.value.spends.push({ concept: '', amount: 0 })
}

function removeSpendItem(index) {
  form.value.spends.splice(index, 1)
}

function openCreate() {
  resetForm()
  showModal.value = true
}

function openEdit(batch) {
  editingBatch.value = batch
  form.value = {
    date: batch.date,
    orderListId: batch.orderListId || '',
    spends: batch.spends?.length ? batch.spends.map(s => ({ ...s })) : [{ concept: '', amount: batch.totalCost || 0 }],
    notes: batch.notes || '',
  }
  showModal.value = true
}

async function save() {
  if (!form.value.date || !form.value.spends.some(s => Number(s.amount) > 0)) return
  saving.value = true
  try {
    const data = {
      date: form.value.date,
      orderListId: form.value.orderListId,
      spends: form.value.spends.filter(s => Number(s.amount) > 0).map(s => ({ concept: s.concept, amount: Number(s.amount) })),
      totalCost: totalCost.value,
      notes: form.value.notes,
    }
    if (editingBatch.value) {
      await updateDocument(auth.companyId, 'batches', editingBatch.value.id, data)
    } else {
      await createDocument(auth.companyId, 'batches', data)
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
  await deleteDocument(auth.companyId, 'batches', deletingId.value)
  showDelete.value = false
  deletingId.value = null
}

// Paginación (regla del proyecto: 5 registros por página)
const { page, totalPages, items: pageItems } = usePagination(visibleBatches, { resetOn: [filter] })
</script>

<template>
  <div>
    <PageHeader
      title="Lotes"
      description="Registra los costos de producción por lote"
      :showButton="true"
      buttonText="Nuevo lote"
      buttonIcon="➕"
      @action="openCreate"
    />

    <div v-if="loading" class="space-y-3">
      <div v-for="i in 3" :key="i" class="h-20 animate-pulse rounded-xl bg-gray-100"></div>
    </div>

    <EmptyState
      v-else-if="!batches.length"
      icon="factory"
      title="Todavía no hay lotes"
      description="Anota lo que gastaste en cada producción para ver la ganancia real de cada lista."
      actionText="Nuevo lote"
      @action="openCreate"
    />

    <div v-else class="space-y-3">
      <div v-if="unlinkedBatches.length" class="flex flex-wrap items-center gap-2">
        <button
          v-for="opt in [{ key: 'all', label: 'Todos', count: batches.length }, { key: 'unlinked', label: 'Sin lista', count: unlinkedBatches.length }]"
          :key="opt.key"
          @click="filter = opt.key"
          :class="[
            'rounded-full border px-3 py-1 text-sm font-medium transition-colors',
            filter === opt.key ? 'border-ink bg-ink text-white' : 'border-gray-300 bg-white text-gray-600 hover:border-gray-400'
          ]"
        >
          {{ opt.label }} ({{ opt.count }})
        </button>
        <p v-if="filter === 'unlinked'" class="w-full text-sm text-gray-500">
          Estos lotes restan su costo en el Dashboard, pero no suman ingresos porque no tienen lista. Edítalos para asociarlos.
        </p>
      </div>
      <div
        v-for="batch in pageItems"
        :key="batch.id"
        class="card-row p-4"
      >
        <div class="flex items-start justify-between">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <h3 class="font-semibold text-gray-900">Lote {{ batch.date }}</h3>
              <router-link
                v-if="linkStatus(batch) === 'ok'"
                :to="`/order-lists/${batch.orderListId}`"
                class="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 hover:bg-gray-200"
              >
                <Link2 class="h-3 w-3" />
                Lista {{ getOrderListDate(batch.orderListId) }}
                <span v-if="orderListMap[batch.orderListId]?.deleted" class="text-red-600">(eliminada)</span>
              </router-link>
              <button
                v-else
                @click="openEdit(batch)"
                class="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700 hover:bg-amber-200"
              >
                <Unlink class="h-3 w-3" />
                {{ linkStatus(batch) === 'missing' ? 'Lista eliminada · asociar' : 'Sin lista · asociar' }}
              </button>
            </div>
            <div class="mt-2 space-y-1 text-sm">
              <div v-if="batch.spends?.length" class="space-y-0.5">
                <div v-for="(spend, si) in batch.spends" :key="si" class="flex items-center justify-between text-gray-600">
                  <span class="text-xs">{{ spend.concept || `Gasto ${si + 1}` }}</span>
                  <span class="font-medium text-red-600">{{ formatCurrency(spend.amount) }}</span>
                </div>
              </div>
              <p class="text-sm font-medium text-red-600">Total costo: {{ formatCurrency(batch.totalCost) }}</p>
            </div>
            <div v-if="batch.orderListId" class="mt-2 space-y-1 border-t border-gray-100 pt-2 text-sm">
              <div class="flex items-center justify-between text-gray-600">
                <span>Ingreso de pedidos</span>
                <span class="font-medium text-emerald-600">{{ formatCurrency(getOrderListIncome(batch.orderListId)) }}</span>
              </div>
              <div class="flex items-center justify-between text-gray-600">
                <span>Costo</span>
                <span class="font-medium text-red-600">- {{ formatCurrency(batch.totalCost) }}</span>
              </div>
              <div class="flex items-center justify-between border-t border-gray-100 pt-1 font-semibold">
                <span>Balance</span>
                <span :class="getOrderListIncome(batch.orderListId) - batch.totalCost >= 0 ? 'text-emerald-600' : 'text-red-600'">
                  {{ formatCurrency(getOrderListIncome(batch.orderListId) - batch.totalCost) }}
                </span>
              </div>
            </div>
            <p v-if="batch.notes" class="mt-1 text-sm text-gray-500">{{ batch.notes }}</p>
          </div>
          <div class="flex items-center gap-1 ml-3">
            <button @click="openEdit(batch)" class="rounded-lg p-2 text-gray-400 hover:bg-blue-50 hover:text-blue-600" aria-label="Editar">
              <Pencil class="h-4 w-4" />
            </button>
            <button @click="confirmDelete(batch.id)" class="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="Eliminar">
              <Trash2 class="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
      <Pagination v-model:page="page" :total-pages="totalPages" />
    </div>

    <Modal :open="showModal" :title="editingBatch ? 'Editar lote' : 'Nuevo lote'" @close="showModal = false">
      <form @submit.prevent="save" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700">Fecha *</label>
          <input v-model="form.date" type="date" required
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700">Lista de pedidos</label>
          <select v-model="form.orderListId"
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60">
            <option value="">Sin lista</option>
            <option v-for="list in sortedOrderLists" :key="list.id" :value="list.id">
              {{ list.date }}{{ !linkedListIds.has(list.id) ? ' (sin lote)' : '' }}
            </option>
          </select>
        </div>
        <div>
          <div class="mb-2 flex items-center justify-between">
            <label class="block text-sm font-medium text-gray-700">Gastos *</label>
            <button type="button" @click="addSpendItem" class="text-xs font-medium text-emerald-600 hover:text-emerald-700">
              + Agregar gasto
            </button>
          </div>
          <div class="space-y-2">
            <div v-for="(spend, si) in form.spends" :key="si" class="flex items-start gap-2">
              <input v-model="spend.concept" type="text" placeholder="Concepto"
                class="min-w-0 flex-1 rounded-xl border border-gray-300 px-3 py-2.5 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
              <div class="relative w-36 shrink-0">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">₡</span>
                <input v-model.number="spend.amount" type="number" step="0.01" min="0" required placeholder="0.00"
                  class="w-full rounded-xl border border-gray-300 px-3 py-2.5 pl-8 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60" />
              </div>
              <button type="button" @click="removeSpendItem(si)" :disabled="form.spends.length <= 1"
                class="mt-1 rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 disabled:cursor-not-allowed">
                <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          </div>
          <div class="mt-2 flex items-center justify-between rounded-xl bg-gray-50 px-3 py-2 text-sm">
            <span class="font-medium text-gray-700">Total gastos</span>
            <span class="font-semibold text-red-600">{{ formatCurrency(totalCost) }}</span>
          </div>
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700">Notas</label>
          <textarea v-model="form.notes" rows="2" placeholder="Notas opcionales"
            class="mt-1 block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-ink focus:ring-2 focus:ring-brand/60"></textarea>
        </div>
        <div class="flex gap-3 pt-2">
          <button type="button" @click="showModal = false"
            class="flex-1 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancelar
          </button>
          <button type="submit" :disabled="saving || !form.date || !form.spends.some(s => Number(s.amount) > 0)"
            class="flex-1 rounded-xl bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50">
            {{ saving ? 'Guardando...' : editingBatch ? 'Guardar cambios' : 'Guardar' }}
          </button>
        </div>
      </form>
    </Modal>

    <DeleteConfirm
      :open="showDelete"
      title="¿Eliminar lote?"
      message="Este registro de lote será eliminado."
      @close="showDelete = false"
      @confirm="remove"
    />
  </div>
</template>
