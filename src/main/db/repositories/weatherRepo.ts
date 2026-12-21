import { WeatherData } from '@shared/types';
import { DatabaseLike } from '../sqlite';

export class WeatherRepository {
  constructor(private readonly db: DatabaseLike) {}

  getCached(id = 'default'): WeatherData | null {
    const row = this.db
      .prepare('SELECT payload_json, fetched_at FROM weather_cache WHERE id = ?')
      .get(id) as { payload_json: string; fetched_at: number } | undefined;
    if (!row) return null;
    try {
      const payload = JSON.parse(row.payload_json) as WeatherData;
      return { ...payload, fetchedAt: row.fetched_at };
    } catch {
      return null;
    }
  }

  saveCache(data: WeatherData, lat: number, lon: number, id = 'default'): void {
    this.db
      .prepare(`
        INSERT INTO weather_cache (id, location_name, lat, lon, payload_json, fetched_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          location_name = excluded.location_name,
          lat = excluded.lat,
          lon = excluded.lon,
          payload_json = excluded.payload_json,
          fetched_at = excluded.fetched_at
      `)
      .run(id, data.locationName, lat, lon, JSON.stringify(data), data.fetchedAt);
  }
}
