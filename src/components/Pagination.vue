<script setup>
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'

const props = defineProps({
  page: { type: Number, required: true },
  totalPages: { type: Number, required: true },
})
const emit = defineEmits(['update:page'])

function go(p) {
  emit('update:page', Math.min(Math.max(p, 1), props.totalPages))
}
</script>

<template>
  <nav v-if="totalPages > 1" class="flex items-center justify-between pt-2" aria-label="Paginación">
    <button
      @click="go(page - 1)"
      :disabled="page === 1"
      class="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <ChevronLeft class="h-4 w-4" />
      Anterior
    </button>
    <span class="text-sm text-gray-500">Página {{ page }} de {{ totalPages }}</span>
    <button
      @click="go(page + 1)"
      :disabled="page === totalPages"
      class="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-40 disabled:hover:bg-transparent"
    >
      Siguiente
      <ChevronRight class="h-4 w-4" />
    </button>
  </nav>
</template>
