<script setup>
import { computed } from 'vue'
import { Banknote, ClipboardList, CreditCard, Factory, Handshake, Inbox, Link, NotebookPen, Package, Truck, Users, Wallet } from 'lucide-vue-next'

const icons = {
  banknote: Banknote, card: CreditCard, clipboard: ClipboardList, factory: Factory,
  handshake: Handshake, link: Link, notebook: NotebookPen, package: Package,
  truck: Truck, users: Users, wallet: Wallet,
}

const props = defineProps({
  icon: { type: String, default: 'inbox' },
  title: String,
  description: String,
  actionText: String,
})
defineEmits(['action'])

const iconComponent = computed(() => icons[props.icon] || Inbox)
</script>

<template>
  <div class="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-gray-200 bg-white px-6 py-16 text-center">
    <span class="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-ink">
      <component :is="iconComponent" class="h-7 w-7" :stroke-width="1.75" />
    </span>
    <h3 class="text-lg font-semibold text-gray-900">{{ title }}</h3>
    <p v-if="description" class="mt-1 max-w-sm text-sm text-gray-500">{{ description }}</p>
    <button
      v-if="actionText"
      @click="$emit('action')"
      class="mt-4 inline-flex items-center gap-2 rounded-xl bg-ink px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-gray-800 active:scale-[0.97]"
    >
      {{ actionText }}
    </button>
  </div>
</template>
