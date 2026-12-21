import { WeatherData, WeatherForecastDay } from '@shared/types';
import { CodingRepository } from '../db/repositories/codingRepo';
import { SettingsRepository } from '../db/repositories/settingsRepo';
import { WeatherRepository } from '../db/repositories/weatherRepo';
import { toLocalDateKey } from '../utils/dateKey';

function wmoCodeToLabel(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code === 45 || code === 48) return 'Foggy';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy';
}

export const HARDCODED_LEETCODE_USERNAME = 'ajit_m07';

function getHttpFetch(): typeof fetch {
  try {
    // Use Electron's Chromium network stack when inside Electron so verified session cookies apply
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { net?: { fetch?: typeof fetch } };
    if (electron?.net?.fetch) {
      return electron.net.fetch.bind(electron.net);
    }
  } catch {
    // running in Node/Vitest
  }
  return fetch;
}

export function extractLeetCodeUsername(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    if (trimmed.includes('leetcode.com')) {
      const url = new URL(withProto);
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'u' && parts[1]) return parts[1];
      if (parts[0] && parts[0] !== 'problemset' && parts[0] !== 'explore') return parts[0];
    }
  } catch {
    // fallback to plain username
  }
  return trimmed.replace(/^@/, '').replace(/\/+$/, '');
}

export class IntegrationsService {
  constructor(
    private readonly settingsRepo: SettingsRepository,
    private readonly weatherRepo: WeatherRepository,
    private readonly codingRepo: CodingRepository
  ) {}

  async fetchWeather(forceRefresh = false): Promise<WeatherData | null> {
    const settings = this.settingsRepo.get();
    const cached = this.weatherRepo.getCached();
    const ageMs = cached ? Date.now() - cached.fetchedAt : Infinity;

    if (!forceRefresh && cached && ageMs < 30 * 60_000 && cached.unit === settings.weather.unit) {
      return { ...cached, isCached: true };
    }

    try {
      const { lat, lon, city, unit, provider, openWeatherApiKey } = settings.weather;

      if (provider === 'openweathermap' && openWeatherApiKey.trim()) {
        const unitsParam = unit === 'fahrenheit' ? 'imperial' : 'metric';
        const res = await fetch(
          `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&units=${unitsParam}&appid=${encodeURIComponent(openWeatherApiKey.trim())}`,
          { signal: AbortSignal.timeout(8000) }
        );
        if (res.ok) {
          const j = (await res.json()) as {
            name?: string;
            main: { temp: number; feels_like: number; humidity: number };
            wind: { speed: number };
            weather: Array<{ id: number; description: string }>;
            sys: { sunrise?: number; sunset?: number };
          };
          const payload: WeatherData = {
            locationName: j.name || city,
            temperature: Math.round(j.main.temp),
            feelsLike: Math.round(j.main.feels_like),
            humidity: j.main.humidity,
            windSpeedKmh: Math.round(j.wind.speed * (unitsParam === 'metric' ? 3.6 : 1.609)),
            conditionCode: j.weather[0]?.id ?? 0,
            conditionLabel: j.weather[0]?.description ?? 'Clear',
            sunriseIso: j.sys.sunrise ? new Date(j.sys.sunrise * 1000).toISOString() : null,
            sunsetIso: j.sys.sunset ? new Date(j.sys.sunset * 1000).toISOString() : null,
            forecast: cached?.forecast ?? [],
            fetchedAt: Date.now(),
            isCached: false,
            unit,
          };
          this.weatherRepo.saveCache(payload, lat, lon);
          return payload;
        }
      }

      const tempUnit = unit === 'fahrenheit' ? 'fahrenheit' : 'celsius';
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max&temperature_unit=${tempUnit}&timezone=auto&forecast_days=5`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) {
        return cached ? { ...cached, isCached: true } : null;
      }

      const json = (await res.json()) as {
        current: {
          temperature_2m: number;
          relative_humidity_2m: number;
          apparent_temperature: number;
          weather_code: number;
          wind_speed_10m: number;
        };
        daily: {
          time: string[];
          weather_code: number[];
          temperature_2m_max: number[];
          temperature_2m_min: number[];
          sunrise: string[];
          sunset: string[];
          precipitation_probability_max: number[];
        };
      };

      const forecast: WeatherForecastDay[] = json.daily.time.map((dateKey, idx) => ({
        dateKey,
        tempMax: Math.round(json.daily.temperature_2m_max[idx]),
        tempMin: Math.round(json.daily.temperature_2m_min[idx]),
        conditionCode: json.daily.weather_code[idx],
        conditionLabel: wmoCodeToLabel(json.daily.weather_code[idx]),
        precipChance: json.daily.precipitation_probability_max?.[idx] ?? 0,
      }));

      const payload: WeatherData = {
        locationName: city,
        temperature: Math.round(json.current.temperature_2m),
        feelsLike: Math.round(json.current.apparent_temperature),
        humidity: Math.round(json.current.relative_humidity_2m),
        windSpeedKmh: Math.round(json.current.wind_speed_10m),
        conditionCode: json.current.weather_code,
        conditionLabel: wmoCodeToLabel(json.current.weather_code),
        sunriseIso: json.daily.sunrise?.[0] ?? null,
        sunsetIso: json.daily.sunset?.[0] ?? null,
        forecast,
        fetchedAt: Date.now(),
        isCached: false,
        unit,
      };

      this.weatherRepo.saveCache(payload, lat, lon);
      return payload;
    } catch {
      return cached ? { ...cached, isCached: true } : null;
    }
  }

  async searchCityCoordinates(query: string): Promise<Array<{ name: string; country: string; lat: number; lon: number }>> {
    if (!query.trim()) return [];
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query.trim())}&count=5&language=en&format=json`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return [];
    const j = (await res.json()) as {
      results?: Array<{ name: string; country?: string; latitude: number; longitude: number }>;
    };
    return (j.results ?? []).map((r) => ({
      name: r.name,
      country: r.country ?? '',
      lat: r.latitude,
      lon: r.longitude,
    }));
  }

  async syncGitHub(): Promise<{ syncedDays: number; message: string }> {
    const { githubUsername, githubToken } = this.settingsRepo.get().integrations;
    const username = githubUsername.trim();
    if (!username) {
      throw new Error('Configure your GitHub username in Control Centre > Settings first.');
    }

    if (githubToken.trim()) {
      const gql = {
        query: `query($login:String!) { user(login:$login) { contributionsCollection { contributionCalendar { weeks { contributionDays { date contributionCount } } } } } }`,
        variables: { login: username },
      };
      const res = await fetch('https://api.github.com/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${githubToken.trim()}`,
          'User-Agent': 'DESKSPACE-Desktop',
        },
        body: JSON.stringify(gql),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        throw new Error(`GitHub GraphQL returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        data?: {
          user?: {
            contributionsCollection?: {
              contributionCalendar?: {
                weeks: Array<{
                  contributionDays: Array<{ date: string; contributionCount: number }>;
                }>;
              };
            };
          };
        };
      };
      const weeks = data.data?.user?.contributionsCollection?.contributionCalendar?.weeks ?? [];
      let syncedDays = 0;
      for (const w of weeks) {
        for (const d of w.contributionDays) {
          if (d.contributionCount > 0) {
            this.codingRepo.upsertLog({
              dateKey: d.date,
              source: 'github',
              commits: d.contributionCount,
            });
            syncedDays++;
          }
        }
      }
      return { syncedDays, message: `Synced ${syncedDays} active GitHub days via GraphQL.` };
    }

    // Fallback: public GitHub events API (no token required, up to recent 90 days)
    const res = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=100`,
      {
        headers: { 'User-Agent': 'DESKSPACE-Desktop' },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!res.ok) {
      throw new Error(`GitHub API returned HTTP ${res.status}`);
    }
    const events = (await res.json()) as Array<{
      type: string;
      created_at: string;
      payload?: { size?: number; commits?: unknown[] };
    }>;

    const countsByDay = new Map<string, number>();
    for (const ev of events) {
      const dateKey = toLocalDateKey(new Date(ev.created_at));
      const delta =
        ev.type === 'PushEvent'
          ? Math.max(1, ev.payload?.size ?? ev.payload?.commits?.length ?? 1)
          : 1;
      countsByDay.set(dateKey, (countsByDay.get(dateKey) ?? 0) + delta);
    }

    for (const [dateKey, commits] of countsByDay.entries()) {
      this.codingRepo.upsertLog({
        dateKey,
        source: 'github',
        commits,
      });
    }

    return {
      syncedDays: countsByDay.size,
      message: `Synced ${countsByDay.size} recent GitHub activity days (public API). Add a GitHub token for full 365-day graph.`,
    };
  }

  async syncLeetCode(): Promise<{ syncedDays: number; username: string; message: string }> {
    const username = HARDCODED_LEETCODE_USERNAME;
    const httpFetch = getHttpFetch();

    // Try reading csrf cookie if user verified in Electron session
    let csrfToken = '';
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const electron = require('electron') as {
        session?: { defaultSession?: { cookies: { get: (f: { url: string; name: string }) => Promise<Array<{ value: string }>> } } };
      };
      const cookies = await electron?.session?.defaultSession?.cookies.get({
        url: 'https://leetcode.com',
        name: 'csrftoken',
      });
      csrfToken = cookies?.[0]?.value ?? '';
    } catch {
      // ignore outside Electron
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Origin: 'https://leetcode.com',
      Referer: `https://leetcode.com/u/${username}/`,
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    };
    if (csrfToken) {
      headers['x-csrftoken'] = csrfToken;
    }

    const res = await httpFetch('https://leetcode.com/graphql', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        query: `query userProfile($username: String!) {
          matchedUser(username: $username) {
            username
            profile {
              ranking
            }
            submitStatsGlobal {
              acSubmissionNum {
                difficulty
                count
                submissions
              }
            }
            userCalendar {
              streak
              totalActiveDays
              submissionCalendar
            }
          }
        }`,
        variables: { username },
      }),
      signal: AbortSignal.timeout(10000),
    });

    const contentType = res.headers.get('content-type') ?? '';
    if (res.status === 403 || res.status === 499 || res.headers.get('cf-mitigated')) {
      throw new Error('LEETCODE_CHALLENGE_REQUIRED');
    }
    if (!res.ok || !contentType.includes('application/json')) {
      throw new Error(`LeetCode returned HTTP ${res.status}.`);
    }

    const json = (await res.json()) as {
      data?: {
        matchedUser?: {
          username?: string;
          profile?: {
            ranking?: number;
          };
          submitStatsGlobal?: {
            acSubmissionNum?: Array<{
              difficulty: string;
              count: number;
              submissions: number;
            }>;
          };
          userCalendar?: {
            streak?: number;
            totalActiveDays?: number;
            submissionCalendar?: string;
          };
        } | null;
      };
    };
    const matched = json.data?.matchedUser;
    const rawCal = matched?.userCalendar?.submissionCalendar;
    if (!matched || !rawCal) {
      throw new Error(`LeetCode user "${username}" not found or calendar unavailable.`);
    }

    const cal = JSON.parse(rawCal) as Record<string, number>;
    let syncedDays = 0;
    for (const [epochSecStr, count] of Object.entries(cal)) {
      const epochMs = Number(epochSecStr) * 1000;
      if (!Number.isFinite(epochMs) || count <= 0) continue;
      const dateKey = new Date(epochMs).toISOString().slice(0, 10);
      this.codingRepo.upsertLog({
        dateKey,
        source: 'leetcode',
        problemsSolved: count,
      });
      syncedDays++;
    }

    const acNums = matched.submitStatsGlobal?.acSubmissionNum ?? [];
    const byDiff = new Map(acNums.map((row) => [row.difficulty, row]));
    const allStats = byDiff.get('All');
    const easyStats = byDiff.get('Easy');
    const mediumStats = byDiff.get('Medium');
    const hardStats = byDiff.get('Hard');

    this.codingRepo.saveLeetCodeProfile({
      username: matched.username ?? username,
      profileUrl: `https://leetcode.com/u/${matched.username ?? username}/`,
      ranking: typeof matched.profile?.ranking === 'number' ? matched.profile.ranking : null,
      totalSolved: allStats?.count ?? 0,
      easySolved: easyStats?.count ?? 0,
      mediumSolved: mediumStats?.count ?? 0,
      hardSolved: hardStats?.count ?? 0,
      totalSubmissions: allStats?.submissions ?? 0,
      streak: matched.userCalendar?.streak ?? 0,
      totalActiveDays: matched.userCalendar?.totalActiveDays ?? syncedDays,
      syncedAt: Date.now(),
    });

    return {
      syncedDays,
      username,
      message: `Synced ${syncedDays} LeetCode days for @${username}.`,
    };
  }
}
