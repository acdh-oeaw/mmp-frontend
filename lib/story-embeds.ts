import type { LocationQuery } from "vue-router";

import { parseSearchFilters, type SearchFilters } from "@/lib/search/search-filters";

export type StoryVisualisationType = "cloud" | "detail" | "graph" | "list" | "map";

export interface StoryEmbed {
	type: StoryVisualisationType;
	filters: Partial<SearchFilters>;
}

/**
 * Stories embed visualisations as iframes, which are replaced with native visualisations.
 *
 * Existing stories were written with the backend's former CKEditor "Iframe" dialog, with urls
 * copied from the legacy frontend deployed on GitHub pages (with hash router). Editors writing new
 * stories will likely copy urls from the current frontend instead, so both are supported.
 */
export function getStoryEmbed(src: string, frontendHosts: ReadonlySet<string>): StoryEmbed | null {
	try {
		if (src.startsWith(legacyFrontendUrl)) {
			return getLegacyStoryEmbed(src);
		}

		/** Relative urls are resolved against the current frontend. */
		const url = new URL(src, "https://mmp.acdh.oeaw.ac.at");
		if (!frontendHosts.has(url.host)) return null;

		return getCurrentStoryEmbed(url);
	} catch {
		return null;
	}
}

// -------------------------------------------------------------------------------------------------
// legacy frontend
// -------------------------------------------------------------------------------------------------

const legacyFrontendUrl = "https://acdh-oeaw.github.io/mmp-frontend/";

const legacyVisualisationTypes = new Set<string>(["cloud", "graph", "list", "map"]);

/** Parses ids from values like `["1+2", "3"]`, dropping anything that is not an integer. */
function getIds(values: Array<string>): Array<number> {
	return values
		.flatMap((value) => {
			return value.split("+");
		})
		.map(Number)
		.filter((id) => {
			return Number.isInteger(id);
		});
}

/** E.g. `https://acdh-oeaw.github.io/mmp-frontend/#/explore/map?Author=43&Keyword=53`. */
function getLegacyStoryEmbed(src: string): StoryEmbed | null {
	/** The GitHub pages deployment uses hash router. */
	const hash = new URL(src).hash.slice(1);
	const url = new URL(hash, "https://n");
	const segments = url.pathname.split("/").filter(Boolean);

	if (segments.includes("detail")) {
		return {
			type: "detail",
			filters: {
				passage: getIds([segments.at(-1) ?? ""]),
			},
		};
	}

	const type = segments.at(1);
	if (type == null || !legacyVisualisationTypes.has(type)) return null;

	return {
		type: type as StoryVisualisationType,
		filters: {
			author: getIds(url.searchParams.getAll("Author")),
			"case-study":
				segments.at(0) === "studies"
					? getIds([segments.at(1) ?? ""])
					: getIds(url.searchParams.getAll("Use Case")),
			keyword: getIds(url.searchParams.getAll("Keyword")),
			passage: getIds(url.searchParams.getAll("Passage")),
			place: getIds(url.searchParams.getAll("Place")),
		},
	};
}

// -------------------------------------------------------------------------------------------------
// current frontend
// -------------------------------------------------------------------------------------------------

/** Pages under `/explore` and `/case-studies/:id` which can be embedded in a story. */
const visualisationTypeByPage: Record<string, StoryVisualisationType> = {
	"geo-map-visualisation": "map",
	"network-graph-visualisation": "graph",
	"word-cloud-visualisation": "cloud",
	"search-results": "list",
};

/** Entity pages which can be embedded in a story, see `StoryEntityDetails`. */
const filterByEntityPage: Record<string, "author" | "passage" | "place"> = {
	authors: "author",
	passages: "passage",
	places: "place",
};

function toLocationQuery(searchParams: URLSearchParams): LocationQuery {
	const query: LocationQuery = {};
	for (const key of new Set(searchParams.keys())) {
		query[key] = searchParams.getAll(key);
	}
	return query;
}

/**
 * E.g. `/explore/geo-map-visualisation?keyword=218`, `/case-studies/14/word-cloud-visualisation`,
 * or `/entities/passages/5892`.
 */
function getCurrentStoryEmbed(url: URL): StoryEmbed | null {
	const [section, ...segments] = url.pathname.split("/").filter(Boolean);
	const query = toLocationQuery(url.searchParams);

	if (section === "explore" && segments.length === 1) {
		const type = visualisationTypeByPage[segments[0]!];
		if (type == null) return null;

		return { type, filters: parseSearchFilters(query) };
	}

	if (section === "case-studies" && segments.length === 2) {
		const caseStudyId = Number(segments[0]);
		const type = visualisationTypeByPage[segments[1]!];
		if (!Number.isInteger(caseStudyId) || type == null) return null;

		return { type, filters: parseSearchFilters(query, { caseStudyId }) };
	}

	if (section === "entities" && segments.length === 2) {
		const filter = filterByEntityPage[segments[0]!];
		const id = Number(segments[1]);
		if (filter == null || !Number.isInteger(id)) return null;

		return { type: "detail", filters: { [filter]: [id] } };
	}

	return null;
}
