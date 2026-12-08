<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useAuthStore } from '../stores/auth'
import { subscribeToCollection, formatCurrency } from '../utils/helpers'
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

const batchOrderListIds = computed(() =>
  new Set(batches.value.filter(b => b.orderListId).map(b => b.orderListId))
)

const producedOrders = computed(() =>
  orders.value.filter(o => batchOrderListIds.value.has(o.orderListId))
)

const stats = computed(() => {
  const totalIncome = producedOrders.value.reduce((s, o) => s + (o.total || 0), 0)
  const totalExpenses = batches.value.reduce((s, b) => s + (b.totalCost || 0), 0)
  // Cobrado / Por cobrar usan todos los pedidos (con o sin lote): es dinero real de clientes.
  let collected = 0
  let receivable = 0
  let pendingPayments = 0
  orders.value.forEach(o => {
    const paid = (o.payments || []).reduce((s, p) => s + (p.amount || 0), 0)
    const owed = Math.max(0, (o.total || 0) - paid)
    collected += paid
    receivable += owed
    if (owed > 0) pendingPayments++
  })
  return {
    clients: clients.value,
    products: products.value,
    orders: orders.value.length,
    pendingPayments,
    totalIncome,
    totalExpenses,
    collected,
    receivable,
    balance: totalIncome - totalExpenses,
  }
})

const monthlyProfit = computed(() => {
  const map = {}
  // Una lista con varios lotes suma sus ingresos una sola vez, en el mes del primer lote.
  const countedLists = new Set()

  const sortedBatches = [...batches.value].sort((a, b) => (a.date || '').localeCompare(b.date || ''))

  sortedBatches.forEach(b => {
    const month = b.date?.slice(0, 7)
    if (!month) return

    let income = 0
    if (b.orderListId && !countedLists.has(b.orderListId)) {
      countedLists.add(b.orderListId)
      income = producedOrders.value
        .filter(o => o.orderListId === b.orderListId)
        .reduce((s, o) => s + (o.total || 0), 0)
    }
    const cost = b.totalCost || 0

    if (!map[month]) map[month] = { income: 0, cost: 0, profit: 0 }
    map[month].income += income
    map[month].cost += cost
    map[month].profit += income - cost
  })

  return Object.entries(map)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, data]) => ({
      month,
      label: new Date(month + '-01').toLocaleDateString('es', { month: 'short', year: '2-digit' }),
      ...data,
    }))
})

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
  orders.value.forEach(o => {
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
        <p class="text-sm text-gray-500">Ingresos</p>
        <p class="mt-1 font-display text-2xl font-extrabold text-emerald-600">{{ fmtNoDec(stats.totalIncome) }}</p>
      </div>
      <div class="card-panel p-4">
        <p class="text-sm text-gray-500">Gastos</p>
        <p class="mt-1 font-display text-2xl font-extrabold text-red-600">{{ fmtNoDec(stats.totalExpenses) }}</p>
      </div>
      <div class="card-panel p-4">
        <p class="text-sm text-gray-500">Cobrado</p>
        <p class="mt-1 font-display text-2xl font-extrabold text-green-700">{{ fmtNoDec(stats.collected) }}</p>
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
