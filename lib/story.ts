import type { Root } from "hast";

/**
 * Tag name of the hast element which replaces iframes embedding a visualisation in a story.
 *
 * Rendered with the `StoryVisualisation` component.
 */
export const storyVisualisationTagName = "story-visualisation";

export interface StoryResponse {
	/** Sanitized hast tree of the story, without positional info. */
	tree: Root;
}
