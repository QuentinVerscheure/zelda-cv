/// <reference lib="webworker" />
import { OsmData, prepareBlock, PreparedBlock, renderTile } from './map-renderer';
import { BLOCK, blockBounds, TILE } from './world-grid';

/**
 * Draws the tiles of the real world away from the page, so the game stays responsive.
 * The raw map data of a block comes from the server of the site when it has it, else from the
 * public OpenStreetMap services, asked directly by this browser (nothing is sent back to the site).
 */
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const OSM_API_URL = 'https://api.openstreetmap.org/api/0.6/map.json';
/** Blocks kept ready: a player near a corner of the grid walks between four of them. */
const KEPT_BLOCKS = 4;
const TIMEOUT_MS = 40000;

const blocks = new Map<string, Promise<PreparedBlock>>();

async function json(request: Promise<Response>): Promise<OsmData | null> {
  try {
    const response = await request;
    const data = response.ok ? await response.json() : null;
    return data && Array.isArray(data.elements) ? data : null;
  } catch {
    return null;
  }
}

async function download(apiUrl: string, blockX: number, blockY: number): Promise<OsmData> {
  const timeout = () => AbortSignal.timeout(TIMEOUT_MS);
  const stored = await json(fetch(`${apiUrl}/map/blocks/${blockX}/${blockY}`, { signal: timeout() }));
  if (stored) {
    return stored;
  }
  const [south, west, north, east] = blockBounds(blockX, blockY).map((v) => v.toFixed(7));
  const box = `${south},${west},${north},${east}`;
  // same question as the server asks (zeldaCV.service.OpenStreetMapClient)
  const query =
    `[out:json][timeout:60];(node(${box});way(${box});)->.core;relation(${box})["type"="multipolygon"]->.mp;` +
    `.core out body;.mp out body;way.core;>;out skel qt;`;
  const overpass = await json(fetch(OVERPASS_URL, { method: 'POST', body: new URLSearchParams({ data: query }), signal: timeout() }));
  if (overpass) {
    return overpass;
  }
  const api = await json(fetch(`${OSM_API_URL}?bbox=${west},${south},${east},${north}`, { signal: timeout() }));
  if (api) {
    return api;
  }
  throw new Error('no map data');
}

function block(apiUrl: string, blockX: number, blockY: number): Promise<PreparedBlock> {
  const key = `${blockX}/${blockY}`;
  let prepared = blocks.get(key);
  blocks.delete(key);
  if (!prepared) {
    prepared = download(apiUrl, blockX, blockY).then(prepareBlock);
    prepared.catch(() => blocks.delete(key)); // asked again at the next try
  }
  blocks.set(key, prepared); // the most recently used last
  while (blocks.size > KEPT_BLOCKS) {
    blocks.delete(blocks.keys().next().value as string);
  }
  return prepared;
}

addEventListener('message', async ({ data }: MessageEvent<{ id: number; tileX: number; tileY: number; apiUrl: string }>) => {
  const { id, tileX, tileY, apiUrl } = data;
  try {
    const tilesPerBlock = BLOCK / TILE;
    const prepared = await block(apiUrl, Math.floor(tileX / tilesPerBlock), Math.floor(tileY / tilesPerBlock));
    const tile = renderTile(prepared, tileX, tileY);
    const buffers = [tile.ground.buffer, tile.collision.buffer];
    if (tile.top) {
      buffers.push(tile.top.buffer);
    }
    if (tile.atlas) {
      buffers.push(tile.atlas.pixels.buffer);
    }
    postMessage({ id, tile }, buffers);
  } catch (error) {
    postMessage({ id, error: String(error) });
  }
});
