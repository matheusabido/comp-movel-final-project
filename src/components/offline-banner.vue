<template>
  <div v-if="!store.online" class="offline-banner" data-testid="offline-banner">
    <i class="material-icons">cloud_off</i>
    <span>Offline — suas alterações ficam salvas no aparelho<template v-if="store.pending"> ({{ store.pending }} pendente{{ store.pending > 1 ? 's' : '' }})</template>.</span>
  </div>
</template>

<script>
import { store } from '../js/store.js';

export default { setup: () => ({ store }) };
</script>
