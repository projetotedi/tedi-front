/**
 * `?new=1` on the list of lesson plans asks the page to open the "Novo plano de aula" form, for who
 * manages lesson plans. The picker of the sequence of a course sends there whoever finds the catalog
 * with no active plan to add. The page reads it once and takes it off the URL, so reloading or going
 * back never reopens the form.
 */
export const NEW_PARAM = "new";
export const NEW_PARAM_VALUE = "1";

export const NEW_LESSON_PLAN_PATH = `/lesson-plans?${NEW_PARAM}=${NEW_PARAM_VALUE}`;

export function wantsNewLessonPlan(params: URLSearchParams): boolean {
  return params.get(NEW_PARAM) === NEW_PARAM_VALUE;
}

/** A copy of `params` without `new`; the other parameters stay and `params` is not changed. */
export function withoutNewLessonPlan(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(NEW_PARAM);
  return next;
}
