const MAX_PAGE = 1_000_000; // keeps skip well inside Postgres' integer range
const MAX_LIMIT = 100;

export const getPagination = (query: { page?: unknown; limit?: unknown }) => {
  const page = Math.min(Math.max(Math.trunc(Number(query.page)) || 1, 1), MAX_PAGE);
  const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || 20, 1), MAX_LIMIT);
  return { page, limit, skip: (page - 1) * limit };
};
