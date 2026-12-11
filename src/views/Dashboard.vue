<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useAuthStore } from '../stores/auth'
import { subscribeToCollection, formatCurrency } from '../utils/helpers'
import { usePagination } from '../composables/usePagination'
import Pagination from '../components/Pagination.vue'
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js'

function fmtNoDec(amount) {
  return new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 0 }).format(amount || 0)
}

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend)

const auth = useAuthStore()

const clientsList = ref([])
const products = ref(0)
const orders = ref([])
const batches = ref([])
const orderLists = ref([])

const clients = computed(() => clientsList.value.length)

const clientMap = computed(() => {
  const map = {}
  clientsList.value.forEach(c => { map[c.id] = c.name })
  return map
})

// Solo cuentan los pedidos y lotes de listas vigentes. Las listas eliminadas
// (borrado lógico) y las borradas por completo antes (pedidos sin lista) no
// afectan el dinero: ni cobrado, ni por cobrar, ni gastos.
const activeListIds = computed(() => new Set(orderLists.value.filter(l => !l.deleted).map(l => l.id)))
const activeOrders = computed(() => orders.value.filter(o => activeListIds.value.has(o.orderListId)))
// Los lotes que nunca tuvieron lista siguen contando como gasto
const activeBatches = computed(() => batches.value.filter(b => !b.orderListId || activeListIds.value.has(b.orderListId)))

function paidOf(order) {
  return (order.payments || []).reduce((s, p) => s + (p.amount || 0), 0)
}

// Ganancia por lista: lo cobrado en sus pedidos menos lo gastado en sus lotes.
// El mes de cada lista es su fecha.
const listSummaries = computed(() => {
  const map = {}
  const entry = (listId) => (map[listId] ??= { id: listId, collected: 0, receivable: 0, cost: 0 })

  activeOrders.value.forEach(o => {
    const e = entry(o.orderListId)
    const paid = paidOf(o)
    e.collected += paid
    e.receivable += Math.max(0, (o.total || 0) - paid)
  })

  const unlinkedBatches = []
  activeBatches.value.forEach(b => {
    if (!b.orderListId) { unlinkedBatches.push(b); return }
    const e = entry(b.orderListId)
    e.cost += b.totalCost || 0
  })

  const listById = Object.fromEntries(orderLists.value.map(l => [l.id, l]))
  const rows = Object.values(map).map(e => {
    const list = listById[e.id]
    return {
      ...e,
      date: list.date || null,
      label: list.notes ? `${list.date} · ${list.notes}` : list.date,
      profit: e.collected - e.cost,
    }
  })
  // Lotes sin lista: solo gasto, en la fecha del lote
  unlinkedBatches.forEach(b => rows.push({
    id: `batch-${b.id}`, date: b.date || null, label: `Lote sin lista${b.date ? ` (${b.date})` : ''}`,
    collected: 0, receivable: 0, cost: b.totalCost || 0, profit: -(b.totalCost || 0),
  }))
  return rows
    .filter(r => r.collected || r.cost || r.receivable)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
})

const stats = computed(() => {
  const totalIncome = listSummaries.value.reduce((s, r) => s + r.collected, 0)
  const totalExpenses = listSummaries.value.reduce((s, r) => s + r.cost, 0)
  const receivable = listSummaries.value.reduce((s, r) => s + r.receivable, 0)
  const pendingPayments = activeOrders.value.filter(o => paidOf(o) < (o.total || 0)).length
  return {
    clients: clients.value,
    products: products.value,
    orders: activeOrders.value.length,
    pendingPayments,
    totalIncome,
    totalExpenses,
    receivable,
    balance: totalIncome - totalExpenses,
  }
})

const monthlyProfit = computed(() => {
  const map = {}
  listSummaries.value.forEach(r => {
    const month = r.date?.slice(0, 7)
    if (!month) return
    if (!map[month]) map[month] = { income: 0, cost: 0, profit: 0 }
    map[month].income += r.collected
    map[month].cost += r.cost
    map[month].profit += r.profit
  })

  return Object.entries(map)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, data]) => ({
      month,
      label: new Date(month + '-01T12:00').toLocaleDateString('es', { month: 'short', year: '2-digit' }),
      ...data,
    }))
})

// Paginación (regla del proyecto: 5 registros por página)
const { page: listPage, totalPages: listTotalPages, items: listPageItems } = usePagination(listSummaries)

const chartData = computed(() => ({
  labels: monthlyProfit.value.map(m => m.label),
  datasets: [
    {
      label: 'Ganancia',
      data: monthlyProfit.value.map(m => m.profit),
      backgroundColor: monthlyProfit.value.map(m => m.profit >= 0 ? 'rgba(5, 150, 105, 0.7)' : 'rgba(220, 38, 38, 0.7)'),
      borderColor: monthlyProfit.value.map(m => m.profit >= 0 ? '#059669' : '#dc2626'),
      borderWidth: 1,
      borderRadius: 4,
    },
  ],
}))

const topClients = computed(() => {
  const map = {}
  activeOrders.value.forEach(o => {
    if (!o.clientId) return
    if (!map[o.clientId]) map[o.clientId] = { id: o.clientId, quantity: 0, total: 0, orders: 0 }
    map[o.clientId].quantity += o.quantity || 0
    map[o.clientId].total += o.total || 0
    map[o.clientId].orders += 1
  })
  return Object.values(map)
    .map(c => ({ ...c, name: clientMap.value[c.id] || 'Sin nombre' }))
    .sort((a, b) => b.quantity - a.quantity || b.total - a.total)
    .slice(0, 5)
})

const maxQuantity = computed(() => topClients.value[0]?.quantity || 0)

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => {
          const val = ctx.raw
          const prefix = val >= 0 ? '₡' : '-₡'
          return `Ganancia: ${prefix}${Math.abs(val).toLocaleString('es-CR')}`
        },
      },
    },
  },
  scales: {
    y: {
      ticks: {
        callback: (v) => `₡${v >= 0 ? v : ''}`,
      },
    },
  },
}

let unsubClients, unsubProducts, unsubOrders, unsubBatches, unsubOrderLists

onMounted(() => {
  unsubClients = subscribeToCollection(auth.companyId, 'clients', (items) => { clientsList.value = items })
  unsubProducts = subscribeToCollection(auth.companyId, 'products', (items) => { products.value = items.length })
  unsubOrders = subscribeToCollection(auth.companyId, 'orders', (items) => { orders.value = items })
  unsubBatches = subscribeToCollection(auth.companyId, 'batches', (items) => { batches.value = items })
  unsubOrderLists = subscribeToCollection(auth.companyId, 'orderLists', (items) => { orderLists.value = items })
})

onUnmounted(() => {
  unsubClients?.()
  unsubProducts?.()
  unsubOrders?.()
  unsubBatches?.()
  unsubOrderLists?.()
})
</script>

<template>
  <div>
    <div class="mb-6">
      <h1 class="font-display text-2xl font-extrabold text-gray-900">Dashboard</h1>
      <p class="mt-1 text-sm text-gray-500">Resumen general de {{ auth.company?.name }}</p>
    </div>

    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      <div class="card-row p-4">
        <p class="text-sm text-gray-500">Clientes</p>
        <p class="mt-1 font-display text-2xl font-extrabold text-gray-900">{{ stats.clients }}</p>
      </div>
      <div class="card-row p-4">
        <p class="text-sm text-gray-500">Productos</p>
        <p class="mt-1 font-display text-2xl font-extrabold text-gray-900">{{ stats.products }}</p>
      </div>
      <div class="card-row p-4">
        <p class="text-sm text-gray-500">Pedidos</p>
        <p class="mt-1 font-display text-2xl font-extrabold text-gray-900">{{ stats.orders }}</p>
      </div>
      <div class="card-panel p-4">
        <p class="text-sm text-gray-500">Ingresos (cobrado)</p>
        <p class="mt-1 font-display text-2xl font-extrabold text-emerald-600">{{ fmtNoDec(stats.totalIncome) }}</p>
      </div>
      <div class="card-panel p-4">
        <p class="text-sm text-gray-500">Gastos</p>
        <p class="mt-1 font-display text-2xl font-extrabold text-red-600">{{ fmtNoDec(stats.totalExpenses) }}</p>
      </div>
      <div class="card-panel p-4">
        <p class="text-sm text-gray-500">Por cobrar</p>
        <p class="mt-1 font-display text-2xl font-extrabold text-amber-700">{{ fmtNoDec(stats.receivable) }}</p>
        <p v-if="stats.pendingPayments" class="mt-0.5 text-xs text-gray-500">
          {{ stats.pendingPayments }} {{ stats.pendingPayments === 1 ? 'pedido pendiente' : 'pedidos pendientes' }}
        </p>
      </div>
      <div class="rounded-2xl bg-ink p-4 shadow-sm">
        <p class="text-sm text-gray-400">Balance</p>
        <p :class="['mt-1 font-display text-2xl font-extrabold', stats.balance >= 0 ? 'text-brand' : 'text-red-400']">
          {{ fmtNoDec(stats.balance) }}
        </p>
      </div>
    </div>

    <div v-if="monthlyProfit.length" class="mt-6 card-panel p-4">
      <h2 class="mb-4 text-sm font-semibold text-gray-700">Ganancia por mes</h2>
      <div class="h-64">
        <Bar :data="chartData" :options="chartOptions" />
      </div>
      <div class="mt-4 space-y-1 text-sm">
        <div v-for="m in monthlyProfit" :key="m.month" class="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-1.5">
          <span class="text-gray-600">{{ m.label }}</span>
          <div class="flex gap-4 text-xs">
            <span class="text-emerald-600">+{{ formatCurrency(m.income) }}</span>
            <span class="text-red-600">-{{ formatCurrency(m.cost) }}</span>
            <span :class="['font-medium', m.profit >= 0 ? 'text-emerald-700' : 'text-red-700']">
              {{ formatCurrency(m.profit) }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <div v-if="listSummaries.length" class="mt-6 card-panel p-4">
      <h2 class="mb-1 text-sm font-semibold text-gray-700">Ganancia por lista</h2>
      <p class="mb-4 text-xs text-gray-500">Cobrado en los pedidos de la lista menos lo gastado en sus lotes.</p>
      <div class="space-y-1 text-sm">
        <div v-for="r in listPageItems" :key="r.id" class="rounded-lg bg-gray-50 px-3 py-2">
          <div class="flex items-center justify-between gap-2">
            <span class="truncate text-gray-700">{{ r.label }}</span>
            <span :class="['shrink-0 font-medium', r.profit >= 0 ? 'text-emerald-700' : 'text-red-700']">{{ formatCurrency(r.profit) }}</span>
          </div>
          <div class="mt-0.5 flex flex-wrap gap-x-4 text-xs">
            <span class="text-emerald-600">+{{ formatCurrency(r.collected) }} cobrado</span>
            <span class="text-red-600">-{{ formatCurrency(r.cost) }} gastado</span>
            <span v-if="r.receivable" class="text-amber-700">{{ formatCurrency(r.receivable) }} por cobrar</span>
          </div>
        </div>
      </div>
      <Pagination v-model:page="listPage" :total-pages="listTotalPages" />
    </div>

    <div v-if="topClients.length" class="mt-6 card-panel p-4">
      <h2 class="mb-4 text-sm font-semibold text-gray-700">Top clientes por productos comprados</h2>
      <table class="w-full text-sm">
        <thead>
          <tr class="border-b text-left text-xs text-gray-500">
            <th class="pb-2 font-medium">#</th>
            <th class="pb-2 font-medium">Cliente</th>
            <th class="pb-2 text-right font-medium">Cantidad</th>
            <th class="pb-2 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(c, i) in topClients" :key="c.id" class="border-b last:border-0">
            <td class="py-2 text-gray-400">{{ i + 1 }}</td>
            <td class="py-2">
              <div class="flex items-center gap-2">
                <span class="text-gray-900">{{ c.name }}</span>
              </div>
              <div class="mt-1 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-gray-100">
                <div
                  class="h-full rounded-full bg-brand-deep"
                  :style="{ width: `${(c.quantity / maxQuantity) * 100}%` }"
                />
              </div>
            </td>
            <td class="py-2 text-right font-medium text-gray-900">{{ c.quantity }}</td>
            <td class="py-2 text-right text-gray-600">{{ formatCurrency(c.total) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
