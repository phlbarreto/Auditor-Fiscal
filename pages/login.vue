<template>
  <div />
</template>
<script setup lang="ts">
  // O login fica na home: /login só redireciona, mantendo a query
  // (?redirect=..., ?sessao=expirada) para links antigos continuarem valendo
  definePageMeta({
    publica: true,
    middleware: [(to) => navigateTo({ path: "/", query: to.query })],
  });
</script>
