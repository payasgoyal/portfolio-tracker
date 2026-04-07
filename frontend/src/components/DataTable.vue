<script lang="ts">
import { defineComponent } from 'vue';

export interface DataTableColumn {
  key: string;
  label: string;
  sortable?: boolean;
}

type GenericRow = Record<string, string | number | boolean | null | undefined>;

export default defineComponent({
  name: 'DataTable',
  props: {
    columns: {
      type: Array as () => DataTableColumn[],
      required: true,
    },
    rows: {
      type: Array as () => GenericRow[],
      required: true,
    },
    rowKey: {
      type: String,
      default: 'id',
    },
  },
  emits: ['rowClick'],
  data() {
    return {
      sortKey: '' as string,
      sortDirection: 'asc' as 'asc' | 'desc',
    };
  },
  computed: {
    sortedRows(): GenericRow[] {
      if (!this.sortKey) {
        return this.rows;
      }

      const sorted = [...this.rows].sort((a, b) => {
        const left = a[this.sortKey];
        const right = b[this.sortKey];
        if (left === right) return 0;
        if (left === undefined || left === null) return -1;
        if (right === undefined || right === null) return 1;
        return left > right ? 1 : -1;
      });

      return this.sortDirection === 'asc' ? sorted : sorted.reverse();
    },
  },
  methods: {
    toggleSort(column: DataTableColumn): void {
      if (!column.sortable) {
        return;
      }
      if (this.sortKey === column.key) {
        this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
      } else {
        this.sortKey = column.key;
        this.sortDirection = 'asc';
      }
    },
  },
});
</script>

<template>
  <div class="overflow-x-auto rounded-xl bg-white shadow-sm">
    <table class="min-w-full text-sm">
      <thead class="bg-slate-50 text-left text-slate-600">
        <tr>
          <th
            v-for="column in columns"
            :key="column.key"
            class="px-3 py-2"
          >
            <button
              type="button"
              class="inline-flex items-center gap-1"
              :class="{ 'cursor-pointer': column.sortable }"
              @click="toggleSort(column)"
            >
              {{ column.label }}
              <span v-if="sortKey === column.key">{{ sortDirection === 'asc' ? '▲' : '▼' }}</span>
            </button>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in sortedRows"
          :key="String(row[rowKey])"
          class="border-t border-slate-100"
          @click="$emit('rowClick', row)"
        >
          <td v-for="column in columns" :key="column.key" class="px-3 py-2">
            {{ row[column.key] }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
