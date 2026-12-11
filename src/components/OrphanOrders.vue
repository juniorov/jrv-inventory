<script setup>
// Temporal: limpia pedidos que quedaron de listas borradas antes de que
// borrar una lista también borrara sus pedidos. Se puede quitar cuando ya no haya.
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { writeBatch } from 'firebase/firestore'
import { db } from '../firebase/index'
import { useAuthStore } from '../stores/auth'
import { subscribeToCollection, getDocRef, formatCurrency } from '../utils/helpers'
import { usePagination } from '../composables/usePagination'
import Pagination from './Pagination.vue'
import DeleteConfirm from './DeleteConfirm.vue'

const auth = useAuthStore()
const orders = ref([])
const orderLists = ref([])
const clients = ref([])
const products = ref([])
const loaded = ref({ orders: false, orderLists: false })
const showDelete = ref(false)
const deleting = ref(false)

const unsubs = []
onMounted(() => {
  unsubs.push(subscribeToCollection(auth.companyId, 'orders', (items) => { orders.value = items; loaded.value.orders = true }))
  unsubs.push(subscribeToCollection(auth.companyId, 'orderLists', (items) => { orderLists.value = items; loaded.value.orderLists = true }))
  unsubs.push(subscribeToCollection(auth.companyId, 'clients', (items) => { clients.value = items }))
  unsubs.push(subscribeToCollection(auth.companyId, 'products', (items) => { products.value = items }))
})
onUnmounted(() => unsubs.forEach(u => u?.()))

// Esperar ambas colecciones: si no, todos los pedidos parecerían huérfanos un instante
const ready = computed(() => loaded.value.orders && loaded.value.orderLists)

const orphans = computed(() => {
  if (!ready.value) return []
  const listIds = new Set(orderLists.value.map(l => l.id))
  return orders.value.filter(o => !o.orderListId || !listIds.has(o.orderListId))
})

function paid(order) {
  return (order.payments || []).reduce((s, p) => s + (p.amount || 0), 0)
}
function status(order) {
  const p = paid(order)
  if (p <= 0) return 'pendiente'
  if (p >= (order.total || 0)) return 'pagado'
  return 'parcial'
}
const statusLabel = { pendiente: 'Pendiente', parcial: 'Parcial', pagado: 'Pagado' }
const statusClass = {
  pendiente: 'bg-red-100 text-red-700',
  parcial: 'bg-amber-100 text-amber-700',
  pagado: 'bg-green-100 text-green-700',
}
const clientName = (id) => clients.value.find(c => c.id === id)?.name || 'Cliente eliminado'
const productName = (id) => products.value.find(p => p.id === id)?.name || 'Producto eliminado'

const pendingCount = computed(() => orphans.value.filter(o => status(o) !== 'pagado').length)
const deleteMessage = computed(() => {
  const n = orphans.value.length
  let msg = `Se borrarán ${n} pedido${n !== 1 ? 's' : ''} que no pertenece${n !== 1 ? 'n' : ''} a ninguna lista, con sus pagos registrados.`
  if (pendingCount.value) msg += ` ${pendingCount.value} todavía ${pendingCount.value !== 1 ? 'tienen' : 'tiene'} saldo pendiente.`
  return msg + ' Esta acción no se puede deshacer.'
})

async function removeAll() {
  deleting.value = true
  try {
    const refs = orphans.value.map(o => getDocRef(auth.companyId, 'orders', o.id))
    for (let i = 0; i < refs.length; i += 450) {
      const batch = writeBatch(db)
      refs.slice(i, i + 450).forEach(ref => batch.delete(ref))
      await batch.commit()
    }
    showDelete.value = false
  } finally {
    deleting.value = false
  }
}

const { page, totalPages, items: pageItems } = usePagination(orphans)
</script>

<template>
  <div class="card-panel p-6">
    <h2 class="mb-1 text-lg font-semibold text-gray-900">Pedidos sin lista</h2>
    <p class="mb-4 text-sm text-gray-500">
      Pedidos que quedaron de listas de pedidos ya borradas. No se ven en ninguna lista, pero pueden afectar el estado de pago de un cliente.
    </p>

    <div v-if="!ready" class="h-16 animate-pulse rounded-xl bg-gray-100"></div>

    <p v-else-if="!orphans.length" class="text-sm font-medium text-green-700">No hay pedidos sin lista ✓</p>

    <div v-else class="space-y-3">
      <div v-for="order in pageItems" :key="order.id" class="rounded-xl border border-gray-200 px-4 py-3 text-sm">
        <div class="flex items-center justify-between gap-2">
          <span class="font-semibold text-gray-900">{{ clientName(order.clientId) }}</span>
          <span class="rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusClass[status(order)]">
            {{ statusLabel[status(order)] }}
          </span>
        </div>
        <p class="mt-1 text-gray-500">
          {{ order.quantity }} × {{ productName(order.productId) }} · Total {{ formatCurrency(order.total || 0) }} · Pagado {{ formatCurrency(paid(order)) }}
        </p>
      </div>
      <Pagination v-model:page="page" :total-pages="totalPages" />
      <button @click="showDelete = true"
        class="w-full rounded-xl bg-red-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-red-700">
        Borrar estos {{ orphans.length }} pedido{{ orphans.length !== 1 ? 's' : '' }}
      </button>
    </div>

    <DeleteConfirm
      :open="showDelete"
      title="¿Borrar pedidos sin lista?"
      :message="deleteMessage"
      :loading="deleting"
      @close="showDelete = false"
      @confirm="removeAll"
    />
  </div>
</template>
