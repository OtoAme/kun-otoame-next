/**
 * Queues can shrink between the count and row queries. An empty later page
 * steps backwards even when a stale count still includes it, preventing a
 * redirect loop. Page one remains valid when the queue is empty.
 */
export const resolveQueuePage = (
  page: number,
  total: number,
  limit: number,
  rowsOnPage: number
) => {
  const lastPage = Math.max(1, Math.ceil(total / limit))
  return rowsOnPage === 0 && page > 1
    ? Math.min(lastPage, page - 1)
    : Math.min(page, lastPage)
}
