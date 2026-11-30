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
import { getStoryEmbed } from "@/lib/story-embeds";

/** Hosts of the current frontend, whose urls are recognised as embedded visualisations. */
const frontendHosts = new Set(
	[
		"https://mmp.acdh.oeaw.ac.at",
		"https://mmp-frontend.acdh-dev.oeaw.ac.at",
		process.env.NUXT_PUBLIC_APP_BASE_URL,
	]
		.filter(isNonEmptyString)
		.map((url) => {
			return new URL(url).host;
		}),
);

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

/** Replaces iframes embedding a frontend visualisation with a visualisation element. */
function replaceIframes(tree: Root) {
	visit(tree, "element", (node, index, parent) => {
		if (node.tagName !== "iframe" || index == null || parent == null) return;

		const src = node.properties.src;
		if (typeof src !== "string") return;

		/** Leave iframes which do not embed a frontend visualisation untouched. */
		const embed = getStoryEmbed(src, frontendHosts);
		if (embed == null) return;

		const name = node.properties.name;

		const element: Element = {
			type: "element",
			tagName: storyVisualisationTagName,
			properties: {
				caption: typeof name === "string" ? name : "",
				type: embed.type,
				/**
				 * `hast-util-to-jsx-runtime` passes non-array property values to components as-is, so
				 * filters can be passed as object (the tree is serialized as json).
				 */
				filters: embed.filters as unknown as Properties[string],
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
