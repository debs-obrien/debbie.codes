<script setup lang="ts">
const props = defineProps<{
  modelValue: string
  chips: Array<{ tag: string, label: string, count: number }>
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

function select(tag: string) {
  emit('update:modelValue', tag)
}

function isPressed(tag: string) {
  return props.modelValue === tag
}
</script>

<template>
  <nav
    class="prompt-chips animated-section"
    aria-label="Filter prompts by tag"
  >
    <ul class="prompt-chips__list">
      <li>
        <button
          type="button"
          class="prompt-chip"
          :aria-pressed="isPressed('all')"
          @click="select('all')"
        >
          All
        </button>
      </li>
      <li v-for="chip in chips" :key="chip.tag">
        <button
          type="button"
          class="prompt-chip"
          :aria-pressed="isPressed(chip.tag)"
          @click="select(chip.tag)"
        >
          {{ chip.label }}
          <span class="prompt-chip__count">{{ chip.count }}</span>
        </button>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.prompt-chips {
  margin: 36px 0 32px;
}

.prompt-chips__list {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: center;
  margin: 0;
  padding: 0;
  list-style: none;
}

.prompt-chip {
  font: inherit;
  font-size: 0.75rem;
  font-weight: 500;
  letter-spacing: 0.5px;
  line-height: 1.6;
  padding: 0.25rem 0.65rem;
  border-radius: 9999px;
  cursor: pointer;
  border: 1px solid rgb(209 213 219);
  background: rgb(249 250 251);
  color: rgb(55 65 81);
  transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease;
}

.prompt-chip__count {
  opacity: 0.8;
  margin-left: 4px;
  font-weight: 400;
}

.prompt-chip:hover {
  border-color: rgb(var(--color-primary));
  color: rgb(var(--color-primary));
}

.prompt-chip:focus-visible {
  outline: 3px solid rgb(var(--color-primary));
  outline-offset: 2px;
}

.prompt-chip[aria-pressed="true"] {
  background: rgb(var(--color-primary-fill));
  border-color: rgb(var(--color-primary-fill));
  color: #fff;
}

.dark .prompt-chip {
  border-color: rgb(75 85 99);
  background: rgb(30 41 59);
  color: rgb(243 244 246);
}

.dark .prompt-chip:hover {
  border-color: rgb(var(--color-primary));
  color: rgb(var(--color-primary));
}

.dark .prompt-chip[aria-pressed="true"] {
  background: rgb(var(--color-primary-fill));
  border-color: rgb(var(--color-primary-fill));
  color: #fff;
}
</style>
