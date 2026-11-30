<script lang="ts" setup>
import { type Components, toJsxRuntime } from "hast-util-to-jsx-runtime";
import { computed } from "vue";
import { Fragment, jsx, jsxs } from "vue/jsx-runtime";

import { useCaseStudyById } from "@/api";
import Centered from "@/components/centered.vue";
import ErrorMessage from "@/components/error-message.vue";
import LoadingIndicator from "@/components/loading-indicator.vue";
import NothingFoundMessage from "@/components/nothing-found-message.vue";
import StoryVisualisation from "@/components/story-visualisation.vue";
import { type StoryResponse, storyVisualisationTagName } from "@/lib/story";
import { useResourceIdParam } from "@/lib/use-resource-id-param";
import { useFetch, useHead } from "#imports";

const id = useResourceIdParam();
const caseStudyQuery = useCaseStudyById({ id });

const title = computed(() => {
	const caseStudyTitle = caseStudyQuery.data.value?.title;
	return caseStudyTitle != null ? ["Story", caseStudyTitle].join(" - ") : "Story";
});

useHead({
	title,
	meta: [{ property: "og:title", content: title }],
});

const response = await useFetch<StoryResponse>(() => {
	return `/api/story/${id.value}`;
});
const isLoading = computed(() => {
	return response.pending.value;
});
const isError = computed(() => {
	return response.error.value != null;
});

const tree = computed(() => {
	return response.data.value?.tree ?? null;
});

const components = {
	h1: "h3",
	h2: "h4",
	h3: "h5",
	[storyVisualisationTagName]: StoryVisualisation,
} as Partial<Components>;

function StoryContent() {
	if (tree.value == null) return null;

	return toJsxRuntime(tree.value, {
		Fragment,
		jsx,
		jsxs,
		components,
		/** @see https://github.com/syntax-tree/hast-util-to-jsx-runtime#example-vue */
		elementAttributeNameCase: "html",
	});
}
</script>

<template>
	<div class="relative mx-auto h-full w-full max-w-7xl px-8 py-4">
		<h2 class="sr-only">Story</h2>

		<template v-if="isLoading">
			<Centered>
				<LoadingIndicator>Loading story...</LoadingIndicator>
			</Centered>
		</template>

		<template v-else-if="isError">
			<Centered>
				<ErrorMessage>Failed to load story.</ErrorMessage>
			</Centered>
		</template>

		<template v-else-if="tree == null">
			<Centered>
				<NothingFoundMessage></NothingFoundMessage>
			</Centered>
		</template>

		<template v-else>
			<div class="prose max-w-none py-8">
				<StoryContent />
			</div>
		</template>
	</div>
</template>
