/** Map label settings. */
export const LABEL_CONFIG = {
  /**
   * Province names appear only from this zoom level on
   * (relative zoom: 1 = fully zoomed out).
   */
  nameMinRelativeZoom: 4,

  /**
   * Important places: their names are shown at every zoom level.
   * Province ids from public/data/map.json (e.g. 'ankara', 'izmir').
   * To be decided.
   */
  importantProvinces: [] as string[],
};
