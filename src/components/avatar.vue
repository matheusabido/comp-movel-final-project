<template>
  <span class="avatar" :style="{ background: avatarColor(id), width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.4}px` }" aria-hidden="true">
    {{ initials(name) }}
  </span>
</template>

<script>
import { initials, avatarColor } from '../js/util.js';

export default {
  props: { id: { type: String, default: '' }, name: { type: String, default: '' }, size: { type: Number, default: 40 } },
  setup: () => ({ initials, avatarColor }),
};
</script>
