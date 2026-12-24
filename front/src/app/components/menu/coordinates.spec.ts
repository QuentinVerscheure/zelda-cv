import { parseCoordinates } from './menu.component';

describe('parseCoordinates (menu "Voyager")', () => {
  it('reads a latitude and a longitude, with a point or a decimal comma', () => {
    expect(parseCoordinates('50.8467', '4.3525')).toEqual([50.8467, 4.3525]);
    expect(parseCoordinates(' 47,2133 ', '-1,5580')).toEqual([47.2133, -1.558]);
  });

  it('reads both numbers pasted together in the first field', () => {
    expect(parseCoordinates('50.8467, 4.3525', '')).toEqual([50.8467, 4.3525]);
    expect(parseCoordinates('47.2133 -1.5580', ' ')).toEqual([47.2133, -1.558]);
  });

  it('refuses what is not a place of the map', () => {
    expect(parseCoordinates('', '')).toBeNull();
    expect(parseCoordinates('50.8467', '')).toBeNull();
    expect(parseCoordinates('Bruxelles', '4.35')).toBeNull();
    expect(parseCoordinates('95', '4.35')).toBeNull(); // no map near the poles
    expect(parseCoordinates('50.8', '200')).toBeNull();
  });
});
