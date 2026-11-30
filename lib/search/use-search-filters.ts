import { type ComputedRef, computed } from "vue";
import type { LocationQuery } from "vue-router";

import {
	createSearchFilterParams,
	defaultSearchFilters,
	parseSearchFilters,
	type SearchFilters,
} from "@/lib/search/search-filters";
import { useRoute, useRouter } from "#imports";

export {
	type DataSet,
	type DateFilter,
	type QueryMode,
	type SearchFilters,
	createSearchFilterParams,
	dataSets,
	dateFilters,
	defaultSearchFilters,
	parseSearchFilters,
	queryModes,
} from "@/lib/search/search-filters";

type UseSearchFiltersResult = {
	searchFilters: ComputedRef<SearchFilters>;
	setSearchFilters: (searchFilters: SearchFilters) => void;
	createSearchFilterParams: (searchFilters: SearchFilters) => LocationQuery;
	defaultSearchFilters: SearchFilters;
};

export function useSearchFilters(): UseSearchFiltersResult {
	const router = useRouter();
	const route = useRoute();

	const searchFilters = computed<SearchFilters>(() => {
		return parseSearchFilters(route.query, {
			caseStudyId: route.path.startsWith("/case-studies") ? Number(route.params["id"]) : undefined,
		});
	});

	function setSearchFilters(searchFilters: SearchFilters) {
		const query = createSearchFilterParams(searchFilters);
		void router.push({ query });
	}

	return {
		searchFilters,
		setSearchFilters,
		createSearchFilterParams,
		defaultSearchFilters,
	};
}
