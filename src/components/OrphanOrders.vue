<script setup>
// Pedidos que quedaron de listas borradas por completo (antes del borrado lógico).
// Se agrupan por la lista a la que pertenecían y se puede recrear esa lista con
// el mismo id, así sus pedidos, pagos y lotes vuelven a quedar enlazados.
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { doc, getDoc, setDoc, writeBatch, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase/index'
import { useAuthStore } from '../stores/auth'
import { subscribeToCollection, formatCurrency } from '../utils/helpers'
import { usePagination } from '../composables/usePagination'
import Pagination from './Pagination.vue'

const auth = useAuthStore()
const orders = ref([])
const orderLists = ref([])
const batches = ref([])
const payments = ref([])
const clients = ref([])
const loaded = ref({ orders: false, orderLists: false, batches: false, payments: false })

const unsubs = []
function sub(name, target, key) {
  unsubs.push(subscribeToCollection(auth.companyId, name, (items) => {
    target.value = items
    if (key) loaded.value[key] = true
  }))
}
onMounted(() => {
  sub('orders', orders, 'orders')
  sub('orderLists', orderLists, 'orderLists')
  sub('batches', batches, 'batches')
  sub('payments', payments, 'payments')
  sub('clients', clients)
})
onUnmounted(() => unsubs.forEach(u => u?.()))

// Esperar a que todo cargue: si no, todos los pedidos parecerían huérfanos un instante
const ready = computed(() => Object.values(loaded.value).every(Boolean))

function paidOf(order) {
  return (order.payments || []).reduce((s, p) => s + (p.amount || 0), 0)
}
function toIsoDay(v) {
  if (!v) return null
  const d = typeof v.toDate === 'function' ? v.toDate() : new Date(v)
  return isNaN(d) ? null : d.toISOString().slice(0, 10)
}
const clientName = (id) => clients.value.find(c => c.id === id)?.name || 'Cliente eliminado'

// Fecha aproximada de la lista perdida, de la fuente más confiable a la menos
function guessDate(listId, groupOrders) {
  const batch = listId && batches.value.find(b => b.orderListId === listId && b.date)
  if (batch) return { date: batch.date, source: 'según su lote' }
  const orderIds = new Set(groupOrders.map(o => o.id))
  for (const p of payments.value) {
    const m = orderIds.has(p.orderId) && /lista (\d{4}-\d{2}-\d{2})/.exec(p.notes || '')
    if (m) return { date: m[1], source: 'según sus pagos' }
  }
  const days = groupOrders.map(o => toIsoDay(o.createdAt)).filter(Boolean).sort()
  if (days.length) return { date: days[0], source: 'según la fecha de los pedidos' }
  return { date: '', source: null }
}

const groups = computed(() => {
  if (!ready.value) return []
  const listIds = new Set(orderLists.value.map(l => l.id))
  const map = {}
  orders.value
    .filter(o => !o.orderListId || !listIds.has(o.orderListId))
    .forEach(o => { (map[o.orderListId || ''] ??= []).push(o) })
  return Object.entries(map).map(([listId, groupOrders]) => {
    const total = groupOrders.reduce((s, o) => s + (o.total || 0), 0)
    const paid = groupOrders.reduce((s, o) => s + paidOf(o), 0)
    const names = [...new Set(groupOrders.map(o => clientName(o.clientId)))]
    return {
      key: listId || '__none__',
      listId: listId || null,
      orders: groupOrders,
      total,
      paid,
      pending: Math.max(0, total - paid),
      units: groupOrders.reduce((s, o) => s + (o.quantity || 0), 0),
      names,
      hasBatch: !!listId && batches.value.some(b => b.orderListId === listId),
      ...guessDate(listId, groupOrders),
    }
  }).sort((a, b) => (b.date || '').localeCompare(a.date || ''))
})

// Fecha editable por grupo antes de recuperar
const dates = ref({})
const dateFor = (g) => dates.value[g.key] ?? g.date
const recovering = ref(null)
const recovered = ref('')
const error = ref('')

async function recover(g) {
  const date = dateFor(g)
  if (!date) return
  recovering.value = g.key
  error.value = ''
  try {
    const data = { date, notes: 'Lista recuperada', recovered: true, createdAt: serverTimestamp() }
    if (g.listId) {
      // Mismo id: los pedidos y el lote vuelven a apuntar a esta lista sin tocarlos
      const ref = doc(db, `companies/${auth.companyId}/orderLists`, g.listId)
      if ((await getDoc(ref)).exists()) return
      await setDoc(ref, data)
    } else {
      // Pedidos sin ninguna lista: lista nueva y se le asignan
      const ref = doc(collection(db, `companies/${auth.companyId}/orderLists`))
      const batch = writeBatch(db)
      batch.set(ref, data)
      g.orders.forEach(o => batch.update(doc(db, `companies/${auth.companyId}/orders`, o.id), { orderListId: ref.id }))
      await batch.commit()
    }
    recovered.value = `Lista del ${date} recuperada: ya aparece en Listas de pedidos.`
  } catch {
    error.value = 'No se pudo recuperar la lista. Revisa tu conexión e intenta de nuevo.'
  } finally {
    recovering.value = null
  }
}

const { page, totalPages, items: pageItems } = usePagination(groups)
</script>

<template>
  <div class="card-panel p-6">
    <h2 class="mb-1 text-lg font-semibold text-gray-900">Pedidos sin lista</h2>
    <p class="mb-4 text-sm text-gray-500">
      Pedidos de listas que se borraron por completo. Se agrupan por la lista a la que pertenecían: al recuperarla vuelve a aparecer en Listas de pedidos con sus pedidos, pagos y lote.
    </p>

    <div v-if="!ready" class="h-16 animate-pulse rounded-xl bg-gray-100"></div>

    <p v-else-if="!groups.length" class="text-sm font-medium text-green-700">No hay pedidos sin lista ✓</p>

    <div v-else class="space-y-3">
      <p v-if="recovered" class="text-sm font-medium text-green-700">{{ recovered }}</p>
      <p v-if="error" class="text-sm text-red-600">{{ error }}</p>

      <div v-for="g in pageItems" :key="g.key" class="rounded-xl border border-gray-200 px-4 py-3 text-sm">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-semibold text-gray-900">
            {{ g.listId ? 'Lista borrada' : 'Pedidos sin ninguna lista' }}
            <span v-if="g.date" class="font-normal text-gray-500">· {{ g.date }} <span class="text-xs">({{ g.source }})</span></span>
          </span>
          <span v-if="g.hasBatch" class="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">Tiene lote</span>
        </div>
        <p class="mt-1 text-gray-600">
          {{ g.orders.length }} pedido{{ g.orders.length !== 1 ? 's' : '' }} · {{ g.units }} uds ·
          Vendido {{ formatCurrency(g.total) }} · Cobrado {{ formatCurrency(g.paid) }}
          <span v-if="g.pending" class="text-red-700">· Pendiente {{ formatCurrency(g.pending) }}</span>
        </p>
        <p class="mt-1 truncate text-xs text-gray-500">{{ g.names.join(', ') }}</p>

        <div class="mt-3 flex flex-wrap items-end gap-2">
          <label class="text-xs text-gray-500">
            Fecha de la lista
            <input type="date" :value="dateFor(g)" @input="dates[g.key] = $event.target.value"
              class="mt-0.5 block rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-900" />
          </label>
          <button @click="recover(g)" :disabled="!dateFor(g) || recovering === g.key"
            class="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50">
            {{ recovering === g.key ? 'Recuperando...' : 'Recuperar lista' }}
          </button>
        </div>
      </div>
      <Pagination v-model:page="page" :total-pages="totalPages" />
    </div>
  </div>
</template>
