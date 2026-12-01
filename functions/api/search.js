import { json, errorResponse } from '../../shared/http.js';

const VIDEO_COLUMNS =
  'id, youtube_video_id, title, thumbnail_url, channel_name, published_at, category, location, duration_seconds, view_count, trending, status_badge';
const CREATOR_COLUMNS = 'id, youtube_channel_id, channel_name, channel_handle, thumbnail_url, location, category, verified, tier, slug';
const VIDEO_SEARCH_FIELDS = ['title', 'description', 'channel_name', 'category', 'location', 'tags'];
const CREATOR_SEARCH_FIELDS = ['channel_name', 'description', 'category', 'location'];

function escapeLike(value) {
  return value.replace(/[!%_]/g, '!$&');
}

function searchClause(fields, terms) {
  const fieldClause = fields.map((field) => `${field} LIKE ? ESCAPE '!'`).join(' OR ');
  return terms.map(() => `(${fieldClause})`).join(' AND ');
}

function searchPatterns(fields, terms) {
  return terms.flatMap((term) => fields.map(() => `%${escapeLike(term)}%`));
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().replace(/\s+/g, ' ').slice(0, 120).trim();

  if (!q) return json({ videos: [], creators: [], query: '' });

  const terms = [...new Set(q.toLowerCase().split(' '))];
  const phraseLike = `%${escapeLike(q)}%`;
  const videoWhere = searchClause(VIDEO_SEARCH_FIELDS, terms);
  const creatorWhere = searchClause(CREATOR_SEARCH_FIELDS, terms);

  try {
    const [videosRes, creatorsRes] = await Promise.all([
      env.DB
        .prepare(
          `SELECT ${VIDEO_COLUMNS} FROM videos
           WHERE status = 'published' AND (content_type IS NULL OR content_type != 'short') AND ${videoWhere}
           ORDER BY CASE
             WHEN title LIKE ? ESCAPE '!' THEN 0
             WHEN channel_name LIKE ? ESCAPE '!' THEN 1
             WHEN category LIKE ? ESCAPE '!' OR location LIKE ? ESCAPE '!' THEN 2
             ELSE 3
           END, published_at DESC LIMIT 30`
        )
        .bind(...searchPatterns(VIDEO_SEARCH_FIELDS, terms), phraseLike, phraseLike, phraseLike, phraseLike)
        .all(),
      env.DB
        .prepare(
          `SELECT ${CREATOR_COLUMNS} FROM channels
           WHERE status = 'approved' AND ${creatorWhere}
           ORDER BY CASE WHEN channel_name LIKE ? ESCAPE '!' THEN 0 ELSE 1 END, channel_name LIMIT 20`
        )
        .bind(...searchPatterns(CREATOR_SEARCH_FIELDS, terms), phraseLike)
        .all(),
    ]);

    return json({ videos: videosRes.results, creators: creatorsRes.results, query: q });
  } catch (err) {
    return errorResponse('Search is temporarily unavailable.', 503);
  }
}
