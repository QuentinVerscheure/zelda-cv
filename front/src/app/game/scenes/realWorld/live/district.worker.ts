/// <reference lib="webworker" />
import { OsmData, renderDistrict, RenderOptions } from './district-renderer';

/** Draws a district away from the page: the game stays responsive during the few seconds it takes. */
addEventListener('message', ({ data }: MessageEvent<{ osm: OsmData; options: RenderOptions }>) => {
  try {
    const district = renderDistrict(data.osm, data.options);
    const buffers = [...district.ground, ...district.top, ...district.atlases].map((image) => image.pixels.buffer);
    postMessage({ district }, buffers);
  } catch (error) {
    postMessage({ error: String(error) });
  }
});
