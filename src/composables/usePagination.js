import { ref, computed, watch, unref, isRef, isReadonly } from 'vue'

// Regla del proyecto: toda lista de registros se pagina, 5 por página por defecto.
export const DEFAULT_PAGE_SIZE = 5

/**
 * Paginación en cliente para listas de registros.
 *
 * @param source  ref, computed o getter con el arreglo completo (ya filtrado/ordenado).
 * @param options.pageSize  registros por página (default 5).
 * @param options.resetOn   refs/getters que, al cambiar (búsqueda, filtros), vuelven a la página 1.
 *
 * `items` es escribible cuando `source` es un ref normal: así funciona con v-model de
 * VueDraggable, y reordenar dentro de la página actualiza el arreglo completo.
 */
export function usePagination(source, { pageSize = DEFAULT_PAGE_SIZE, resetOn = [] } = {}) {
  const page = ref(1)
  const all = computed(() => (typeof source === 'function' ? source() : unref(source)) || [])
  const total = computed(() => all.value.length)
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
  const start = computed(() => (page.value - 1) * pageSize)

  const items = computed({
    get: () => all.value.slice(start.value, start.value + pageSize),
    set: (pageItems) => {
      if (!isRef(source) || isReadonly(source)) return
      const next = [...all.value]
      next.splice(start.value, pageSize, ...pageItems)
      source.value = next
    },
  })

  watch(totalPages, (pages) => {
    if (page.value > pages) page.value = pages
  })

  if (resetOn.length) {
    watch(resetOn, () => { page.value = 1 })
  }

  return { page, totalPages, total, items, pageSize }
}
