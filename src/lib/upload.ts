/**
 * Uploads a file to a signed bucket address with `PUT` and progress events, for Tech League's submission files (#180).
 * The address is signed for one content type, so `type` must be the one it was asked for.
 */
export function putFile(url: string, file: Blob, type: string, onProgress: (fraction: number) => void, signal?: AbortSignal, createOnly = false) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const request = new XMLHttpRequest();
    const failed = () => reject(Object.assign(new Error("Unggahan gagal. Periksa koneksi, lalu coba lagi."), { status: request.status }));
    request.open("PUT", url);
    request.setRequestHeader("Content-Type", type);
    if (createOnly) request.setRequestHeader("If-None-Match", "*");
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    request.onload = () => request.status >= 200 && request.status < 300 ? resolve() : failed();
    request.onerror = request.ontimeout = failed;
    request.onabort = () => reject(new DOMException("Unggahan dibatalkan.", "AbortError"));
    const cancel = () => request.abort();
    signal?.addEventListener("abort", cancel, { once: true });
    request.onloadend = () => signal?.removeEventListener("abort", cancel);
    request.send(file);
  });
}
