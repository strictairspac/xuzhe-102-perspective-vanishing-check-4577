<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { fields } from '../domain/records'
import type { Item } from '../core/types'
import FieldInput from './FieldInput.vue'

type SaveResult = { error: string; warning: string }
const props = defineProps<{
  source: Item
  onSave: (item: Item) => Promise<SaveResult> | SaveResult
  onRemove: (id: string) => Promise<SaveResult> | SaveResult
}>()
const emit = defineEmits<{ close: [] }>()
const item = ref({ ...props.source, values: { ...props.source.values } })
const confirm = ref(false)
const error = ref('')
const warning = ref('')
const saving = ref(false)
const dialog = ref<HTMLElement>()
let previous: HTMLElement | null
onMounted(() => {
  previous = document.activeElement as HTMLElement | null
  dialog.value?.querySelector('input')?.focus()
})
onBeforeUnmount(() => { previous?.focus() })
async function finish(action: () => Promise<SaveResult> | SaveResult) {
  if (saving.value) return
  saving.value = true
  error.value = ''
  warning.value = ''
  try {
    const result = await action()
    error.value = result.error
    // 抢占成功、备注等修改已落盘，仅分组未变：给出提示并关闭编辑框，投影页可立即换片。
    warning.value = result.warning
    if (!result.error && !result.warning) emit('close')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="edit-layer" @keydown.esc="$emit('close')">
    <section ref="dialog" class="edit-sheet" role="dialog" aria-modal="true" aria-labelledby="editor-heading">
      <div class="editor-title"><h2 id="editor-heading">{{ source.id ? '编辑记录' : '新增记录' }}</h2><AppButton @click="$emit('close')">关闭</AppButton></div>
      <form class="form-grid" novalidate @submit.prevent="finish(() => props.onSave(item))">
        <label class="field"><span>记录名称</span><input v-model="item.name" /></label>
        <label class="field"><span>记录分组</span><input v-model="item.group" /></label>
        <div class="form-grid compact"><FieldInput v-for="field in fields" :key="field.key" :field="field"
          :value="item.values[field.key] ?? ''" @change="item.values[field.key] = $event" /></div>
        <label class="field"><span>备注</span><textarea v-model="item.note" rows="2" /></label>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
        <p v-if="warning" class="feedback feedback-warn" role="status">{{ warning }}</p>
        <div class="actions action-row"><AppButton primary type="submit" :disabled="saving">{{ saving ? '保存中…' : '保存记录' }}</AppButton>
          <AppButton v-if="source.id" :disabled="saving" @click="confirm ? finish(() => props.onRemove(item.id)) : (confirm = true)">{{ confirm ? '确认删除' : '删除记录' }}</AppButton>
        </div>
      </form>
    </section>
  </div>
</template>
