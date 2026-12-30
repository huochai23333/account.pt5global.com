// Browser-only substitute. Playwright intercepts every request, including
// this one. It forwards the small list of RPCs only to the synthetic DB.
async function call(method: string, params: unknown) {
  const response = await fetch("/transport", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ method, params }),
  });
  return response.json();
}

const api = {
  auth: { getUser: () => call("getUser", {}) },
  rpc: call,
  storage: {
    from(bucket: string) {
      return {
        async upload(path: string, file: Blob) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          let data = "";
          for (const byte of bytes) data += String.fromCharCode(byte);
          return call("upload", {
            bucket,
            path,
            type: file.type,
            size: file.size,
            data: btoa(data),
          });
        },
        async download(path: string) {
          const { data, error } = await call("download", { bucket, path });
          if (error) return { data: null, error };
          return {
            data: new Blob(
              [Uint8Array.from(atob(data.data), (c) => c.charCodeAt(0))],
              { type: data.type },
            ),
            error: null,
          };
        },
        remove(paths: string[]) {
          return call("remove", { bucket, paths });
        },
      };
    },
  },
};
export const getSupabaseClient = () => api;
