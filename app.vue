<script lang="ts" setup>
import RouteAnnouncer from "@/components/route-announcer.vue";
import SkipLink from "@/components/skip-link.vue";
import { isNotNullable } from "@/lib/is-not-nullable";
import { NuxtLayout, NuxtLoadingIndicator, NuxtPage } from "#components";
import { useHead } from "#imports";
import { metadata } from "@/config/metadata.config";

useHead({
	titleTemplate(title) {
		return [title, metadata.title].filter(isNotNullable).join(" - ");
	},
});
</script>

<template>
	<!--
		Shows progress while client-side navigation waits for async pages (e.g. the case study story,
		which awaits its content). Neutral color to match the monochrome branding (tailwind neutral-800).
	-->
	<NuxtLoadingIndicator color="#262626" />
	<SkipLink />
	<NuxtLayout>
		<NuxtPage />
	</NuxtLayout>
	<RouteAnnouncer />
</template>
