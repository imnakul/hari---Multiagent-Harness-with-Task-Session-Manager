import { currentAnalysisRun } from "./resourceAnalysis";
import { searchResources, type Resource } from "./resourceModel";
import {
  saveFiles,
  saveImageUrl,
  saveLink,
  saveText,
  type SaveOptions,
} from "./resourceSave";
import {
  allResources,
  findResource,
  loadResources,
  saveResource,
} from "./resourceStore";
import {
  applyResourceUpdate,
  resourceDetails,
  resourceListing,
  type ResourcesToolHost,
} from "./resourceTool";

/**
 * The app side of the `resources.*` CLI actions (fork, L-535): the store and
 * the save helpers behind the parsed inputs from resourceTool.ts.
 */
export const resourcesToolHost: ResourcesToolHost = {
  async search(input) {
    await loadResources();
    const found = searchResources(allResources(), input.query, "all", {
      types: input.type ? [input.type] : [],
      tags: input.tag ? [input.tag] : [],
      sources: [],
      hideLinked: false,
    });
    return {
      total: found.length,
      items: found.slice(0, input.limit).map(resourceListing),
    };
  },

  async read(id) {
    await loadResources();
    const resource = allResources().find((item) => item.id === id);
    if (!resource) throw new Error(`No Resources item has the id ${id}.`);
    return resourceDetails(resource);
  },

  async save(input) {
    const options: SaveOptions = {
      source: "agent",
      ...(input.title ? { title: input.title } : {}),
      ...(input.type ? { type: input.type } : {}),
      ...(input.note ? { note: input.note } : {}),
      ...(input.tags ? { tags: input.tags } : {}),
    };
    let saved: Resource[];
    let duplicate = false;
    if (input.url) {
      const result = await saveLink(input.url, options);
      saved = [result.resource];
      duplicate = result.duplicate;
    } else if (input.text) {
      const result = await saveText(input.text, options);
      saved = [result.resource];
      duplicate = result.duplicate;
    } else if (input.imageUrl) {
      saved = [
        await saveImageUrl(input.imageUrl, {
          ...options,
          ...(input.sourceUrl ? { pageUrl: input.sourceUrl } : {}),
        }),
      ];
    } else {
      saved = await saveFiles(input.files ?? [], options);
    }
    return { duplicate, items: saved.map(resourceListing) };
  },

  async update(input) {
    await loadResources();
    const resource = findResource(input.id);
    if (!resource)
      throw new Error(
        `No editable Resources item has the id ${input.id} (glossary terms and bookmarks are edited in their own pages).`,
      );
    const run = currentAnalysisRun();
    const ownRun = run?.itemId === input.id;
    const next = applyResourceUpdate(
      resource,
      input,
      ownRun ? { provider: run.provider, model: run.model } : {},
    );
    const saved = await saveResource(next, {
      setAnalysis: Boolean(input.analysis),
      keepPlace: ownRun,
    });
    return resourceDetails(saved);
  },
};
