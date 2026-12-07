<script setup>
import { Plus } from 'lucide-vue-next'

defineProps({
  title: String,
  description: String,
  showButton: Boolean,
  buttonText: String,
  buttonIcon: String,
})

defineEmits(['action'])
</script>

<template>
  <div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
    <div>
      <h1 class="font-display text-2xl font-extrabold text-gray-900">{{ title }}</h1>
      <p v-if="description" class="mt-1 text-sm text-gray-500">{{ description }}</p>
    </div>
    <button
      v-if="showButton"
      @click="$emit('action')"
      class="inline-flex items-center gap-2 self-start rounded-xl bg-ink px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-gray-800 active:scale-[0.97]"
    >
      <Plus v-if="buttonIcon" class="h-4 w-4" :stroke-width="2.5" />
      {{ buttonText }}
    </button>
  </div>
</template>
