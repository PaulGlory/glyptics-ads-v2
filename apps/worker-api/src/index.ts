/** Cloudflare Worker API. Foundation only: health check. Authentication, tenant guard and the /api/v1 routes come next (Stage 2). */
export default {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/v1/health") return Response.json({ ok: true, service: "glyptics-ads-v2", time: new Date().toISOString() });
    return Response.json({ error: { code: "not_implemented" } }, { status: 501 });
  },
};
