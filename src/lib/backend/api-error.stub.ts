/** A refusal as `unwrap` throws it: gdgoc-api's `{ code, message, fields? }` in `data` (tests only). */
export const apiError = (data: { code: string; message: string; fields?: Record<string, string> }) => Object.assign(new Error(data.message), { data });
