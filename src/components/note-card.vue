<template>
  <a class="note-card" :class="{ colored: note.color !== 'default' }" :style="{ '--card-bg': bg }" data-testid="note-card"
    :data-note-id="note.id" href="#" @click.prevent="$emit('open', note)">
    <div v-if="thumb" class="note-thumb"><img :src="thumb" alt=""></div>
    <div class="note-body">
      <div v-if="showOwner" class="note-owner">
        <span class="mini-avatar" :style="{ background: avatarColor(note.owner_id) }">{{ initials(note.owner_name) }}</span>
        <span>{{ note.owner_name }}</span>
      </div>
      <h3 class="note-title" :class="{ untitled: !note.title }">{{ note.title || 'Sem título' }}</h3>
      <ul v-if="preview.items.length" class="note-preview">
        <li v-for="(item, i) in preview.items" :key="i" :class="['pv-' + item.type, { done: item.checked }]">
          <i v-if="item.type === 'check'" class="material-icons pv-icon">{{ item.checked ? 'check_box' : 'check_box_outline_blank' }}</i>
          <span v-else-if="item.type === 'bullet'" class="pv-dot" />
          <span class="pv-text">{{ item.text }}</span>
        </li>
      </ul>
      <div v-if="preview.more" class="pv-more" data-testid="preview-more">+{{ preview.more }}</div>
      <div class="note-meta">
        <span class="note-date">{{ relativeDate(note.updated_at) }}</span>
        <span class="note-icons">
          <i v-if="note.visibility === 'public'" class="material-icons" title="Pública" data-testid="icon-public">public</i>
          <i v-if="note.shared_with?.length" class="material-icons" title="Compartilhada">group</i>
          <i v-if="note.dirty" class="material-icons pending" title="Aguardando sincronização" data-testid="icon-pending">cloud_upload</i>
        </span>
      </div>
    </div>
  </a>
</template>

<script>
import { computed, ref, watch } from 'vue';
import { noteBg, relativeDate, initials, avatarColor } from '../js/util.js';
import { notePreview } from '../js/html.js';
import { resolveAttachment } from '../js/actions.js';

export default {
  props: { note: { type: Object, required: true }, showOwner: Boolean },
  emits: ['open'],
  setup(props) {
    const preview = computed(() => notePreview(props.note.content_html, 5));
    const thumb = ref(null);
    watch(() => preview.value.image, async (id) => {
      thumb.value = id ? await resolveAttachment(id, props.note.id) : null;
    }, { immediate: true });
    return { bg: computed(() => noteBg(props.note.color)), preview, thumb, relativeDate, initials, avatarColor };
  },
};
</script>
