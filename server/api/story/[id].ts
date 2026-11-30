import { HttpError } from "@stefanprobst/request";
import { createError, defineEventHandler, H3Error } from "h3";
import type { Element, ElementContent, Properties, Root } from "hast";
import { fromHtml } from "hast-util-from-html";
import { defaultSchema, sanitize, type Schema } from "hast-util-sanitize";
import { SKIP, visit } from "unist-util-visit";
import { integer, object, pipe, safeParse, string, toNumber } from "valibot";

import { getCaseStudyById } from "@/api";
import { isNonEmptyString } from "@/lib/is-nonempty-string";
import { type StoryResponse, storyVisualisationTagName } from "@/lib/story";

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

const legacyFrontendUrl = "https://acdh-oeaw.github.io/mmp-frontend/";

function getVisualisationParams(url: URL) {
	const segments = url.pathname.split("/").filter(Boolean);

	if (segments.includes("detail")) {
		const type = "detail";
		return {
			type,
			params: {
				passage: getIds([segments.at(-1) ?? ""]),
			},
		};
	} else {
		return {
			type: segments.at(1),
			params: {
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
}

/**
 * The story html is written by editors in the backend. On top of the default (GitHub-style)
 * schema, which also removes inline styles, we allow iframes (replaced with visualisations below),
 * link targets, and keep `id`/`name` attributes unprefixed so in-page anchor links keep working.
 */
const schema: Schema = {
	...defaultSchema,
	tagNames: [...(defaultSchema.tagNames ?? []), "iframe"],
	attributes: {
		...defaultSchema.attributes,
		a: [...(defaultSchema.attributes?.a ?? []), "target"],
		iframe: ["src", "name"],
	},
	clobber: [],
	strip: [...(defaultSchema.strip ?? []), "style"],
};

/** Replaces iframes embedding a legacy frontend visualisation with a visualisation element. */
function replaceIframes(tree: Root) {
	visit(tree, "element", (node, index, parent) => {
		if (node.tagName !== "iframe" || index == null || parent == null) return;

		const src = node.properties.src;
		/** Leave iframes which do not embed a visualisation from the legacy frontend untouched. */
		if (typeof src !== "string" || !src.startsWith(legacyFrontendUrl)) return;

		/** The GitHub pages deployment, which is referenced in iframes, uses hash router. */
		const hash = new URL(src).hash.slice(1);
		const url = new URL(hash, "https://n");

		const visualisation = getVisualisationParams(url);
		if (visualisation.type == null) return;

		const name = node.properties.name;

		const element: Element = {
			type: "element",
			tagName: storyVisualisationTagName,
			properties: {
				caption: typeof name === "string" ? name : "",
				type: visualisation.type,
				/**
				 * `hast-util-to-jsx-runtime` passes non-array property values to components as-is, so
				 * filters can be passed as object (the tree is serialized as json).
				 */
				filters: visualisation.params as unknown as Properties[string],
			},
			children: [],
		};

		parent.children[index] = element;

		return SKIP;
	});
}

function isVisualisation(node: ElementContent): node is Element {
	return node.type === "element" && node.tagName === storyVisualisationTagName;
}

function isBlank(nodes: Array<ElementContent>) {
	return nodes.every((node) => {
		return node.type === "text" && node.value.trim() === "";
	});
}

/**
 * Editors place iframes inside paragraphs. Visualisations render block content (`<figure>`), which
 * is not allowed inside `<p>`, so browsers would re-parent the server-rendered html, causing
 * hydration mismatches. Therefore split paragraphs around visualisations, dropping empty ones.
 */
function hoistVisualisationsFromParagraphs(tree: Root) {
	visit(tree, "element", (node, index, parent) => {
		if (node.tagName !== "p" || index == null || parent == null) return;
		if (!node.children.some(isVisualisation)) return;

		const replacement: Array<ElementContent> = [];
		let run: Array<ElementContent> = [];

		function flush() {
			if (!isBlank(run)) {
				replacement.push({ ...node, children: run });
			}
			run = [];
		}

		for (const child of node.children) {
			if (isVisualisation(child)) {
				flush();
				replacement.push(child);
			} else {
				run.push(child);
			}
		}
		flush();

		parent.children.splice(index, 1, ...replacement);

		return [SKIP, index + replacement.length];
	});
}

function removePositions(tree: Root) {
	visit(tree, (node) => {
		delete node.position;
	});
}

function createStoryTree(html: string): Root {
	const tree = sanitize(fromHtml(html, { fragment: true }), schema) as Root;
	/** Must run after sanitizing, which would remove the non-primitive `filters` property. */
	replaceIframes(tree);
	hoistVisualisationsFromParagraphs(tree);
	removePositions(tree);
	return tree;
}

const paramsSchema = object({ id: pipe(string(), toNumber(), integer()) });

export default defineEventHandler(async (event): Promise<StoryResponse> => {
	const params = safeParse(paramsSchema, event.context.params);

	if (!params.success) {
		throw createError({ statusCode: 400 });
	}

	try {
		const story = await getCaseStudyById({ id: params.output.id });
		const html = story.story_map;

		if (!isNonEmptyString(html)) {
			throw createError({ statusCode: 404 });
		}

		return { tree: createStoryTree(html) };
	} catch (error) {
		if (!(error instanceof HttpError) && !(error instanceof H3Error)) {
			console.error(`Failed to process story for case study ${String(params.output.id)}.`, error);
		}

		const statusCode =
			error instanceof HttpError
				? error.response.status
				: error instanceof H3Error
					? error.statusCode
					: 500;

		throw createError({ statusCode });
	}
});
