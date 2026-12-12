<script setup lang="ts">
import { computed, ref } from 'vue'
import { meta } from '../core/workspace'
import { groupNames, matchingRecords } from '../core/records'
import { emptyRecord } from '../core/validation'
import { STAGE_GROUP } from '../core/storage'
import type { Item } from '../core/types'
import { fields } from '../domain/records'
import { useWorkspace, workspace } from '../store'
import SectionHead from '../components/SectionHead.vue'
import RecordTable from '../components/RecordTable.vue'
import RecordEditor from '../components/RecordEditor.vue'

const app = useWorkspace()
const query = ref('')
const group = ref('')
const edited = ref<Item>()
const editable = computed(() => app.state.role === 'operator')
const visible = computed(() => matchingRecords(app.state.items, query.value, group.value))
const stagedItem = computed(() => app.state.items.find(item => item.group === STAGE_GROUP))
function focusStage() {
  // 投影员一键定位：分组筛选直接切到“上台”，并清掉搜索词避免目标被过滤掉。
  group.value = STAGE_GROUP
  query.value = ''
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[1]" hint="筛选本批资料。演算可直接引用这里的记录。">
      <AppButton v-if="editable" primary @click="edited = emptyRecord(fields)">新增记录</AppButton>
    </SectionHead>
    <section class="panel">
      <div v-if="stagedItem" class="stage-banner" role="status">
        <span class="stage-dot" aria-hidden="true"></span>
        <div><strong>本节课上台：{{ stagedItem.name }}</strong>
          <small v-if="stagedItem.note"> · {{ stagedItem.note }}</small></div>
        <AppButton class="small-button" @click="focusStage">在分组中找到它</AppButton>
      </div>
      <div v-else class="stage-banner stage-empty"><span class="stage-dot" aria-hidden="true"></span>
        <div><strong>「上台」组暂无图片</strong><small> · 保存时把记录分组设为“上台”即可换片。</small></div>
      </div>
      <div class="filters">
        <label class="field"><span>搜索记录</span><input v-model="query" type="search" placeholder="名称、分组、备注或字段值" /></label>
        <label class="field"><span>分组</span><select v-model="group"><option value="">全部分组</option>
          <option v-for="name in groupNames(app.state.items)" :key="name">{{ name }}</option></select>
        </label>
        <small>{{ visible.length }} / {{ app.state.items.length }} 条</small>
      </div>
      <RecordTable :items="visible" :fields="fields" :editable="editable" @edit="edited = $event" />
    </section>
    <RecordEditor v-if="edited && editable" :source="edited" :on-save="workspace.save" :on-remove="workspace.remove" @close="edited = undefined" />
  </main>
</template>
